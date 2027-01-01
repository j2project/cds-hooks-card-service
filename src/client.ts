import { SignJWT } from 'jose';
import { readAnswer, readServices } from './answers';
import type { Card, Reason, Service } from './answers';
import type { Chart } from './data/types';
import { draft, look } from './records';
import type { Order } from './records';

/** The order waits this long, and not a moment more. */
export const PATIENCE = 500;

export type Hook = Service['hook'];
/** The way to the service: a function call in the tab, HTTP in the checks. */
export type Send = (request: Request) => Promise<Response>;

export type Missing = 'slow' | 'refused' | 'gone' | 'unreadable';
/** What the record system knows about one check. */
export type Check =
  | { readonly is: 'waiting' }
  | { readonly is: 'missing'; readonly why: Missing }
  | {
      readonly is: 'answered';
      readonly late: boolean;
      readonly cards: readonly Card[];
      readonly unreadable: number;
    };

/** One request and what came of it, for the strip that shows the traffic. */
export interface Exchange {
  readonly id: string;
  readonly service: string;
  readonly title: string;
  readonly sent: unknown;
  readonly signature: string;
  readonly came:
    | { readonly is: 'nothing' }
    | {
        readonly is: 'answer';
        readonly status: number;
        readonly body: unknown;
        readonly ms: number;
        readonly line: string | undefined;
      }
    | { readonly is: 'gone' };
}

export interface Moment {
  readonly hook: Hook;
  readonly chart: Chart;
  readonly order: Order | null;
  /** An entry the record system can’t send this time. */
  readonly leaveOut?: string;
}

/** `at` is the moment of the answer. The report may go out much later. */
export type Report = { readonly card: string; readonly at: string } & (
  | { readonly outcome: 'accepted'; readonly suggestion: string }
  | { readonly outcome: 'overridden'; readonly reason: Reason | null }
);

export interface ClientSettings {
  /** The address of the service, without a slash at the end. */
  readonly address: string;
  /** What the service knows this record system as, and the key that proves it. */
  readonly name: string;
  readonly key: CryptoKey;
  readonly keyId: string;
  /** The newest log line about one service, where the log can be seen. */
  readonly lineFor?: (service: string) => string | undefined;
}

const shorten = (signature: string) =>
  `Bearer ${signature.slice(0, 18)}… (${signature.length} characters)`;

async function jsonOf(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export class Client {
  readonly services: readonly Service[];
  readonly #settings: ClientSettings;

  private constructor(settings: ClientSettings, services: readonly Service[]) {
    this.#settings = settings;
    this.services = services;
  }

  /** Reads the list of services once, the way a hospital does when it adds one. */
  static async open(settings: ClientSettings, send: Send): Promise<Client> {
    const response = await send(new Request(`${settings.address}/cds-services`));
    return new Client(settings, readServices(await response.json()));
  }

  for(hook: Hook): readonly Service[] {
    return this.services.filter((s) => s.hook === hook);
  }

  /** One request, signed for its receiver, and what came back. Null when nobody answered. */
  async #exchange(
    id: string,
    path: string,
    title: string,
    sent: unknown,
    send: Send,
    seen: (e: Exchange) => void,
  ): Promise<{ status: number; body: unknown } | null> {
    const { address, name, key, keyId, lineFor } = this.#settings;
    const to = `${address}/cds-services/${path}`;
    const start = performance.now();
    // Each signature names one receiver, works once and ends after a minute.
    const signature = await new SignJWT()
      .setProtectedHeader({ alg: 'ES384', typ: 'JWT', kid: keyId })
      .setIssuer(name)
      .setAudience(to)
      .setIssuedAt()
      .setExpirationTime('1 minute')
      .setJti(crypto.randomUUID())
      .sign(key);
    const exchange = { id, service: path, title, sent, signature: shorten(signature) };
    seen({ ...exchange, came: { is: 'nothing' } });
    try {
      const response = await send(
        new Request(to, {
          method: 'POST',
          headers: { authorization: `Bearer ${signature}`, 'content-type': 'application/json' },
          body: JSON.stringify(sent),
        }),
      );
      const body = await jsonOf(response);
      const { status } = response;
      const ms = performance.now() - start;
      seen({ ...exchange, came: { is: 'answer', status, body, ms, line: lineFor?.(path) } });
      return { status, body };
    } catch {
      seen({ ...exchange, came: { is: 'gone' } });
      return null;
    }
  }
  /** Asks one service, without a time limit. `seen` gets the request at once and the answer when it’s there. */
  async askOne(
    service: Service,
    moment: Moment,
    hookInstance: string,
    send: Send,
    seen: (e: Exchange) => void = () => undefined,
  ): Promise<Check> {
    const { hook, chart, order, leaveOut } = moment;
    const entries = Object.entries(service.prefetch).flatMap(([key, question]) => {
      const found = key === leaveOut ? undefined : look(chart, question);
      return found === undefined ? [] : [[key, found] as const];
    });
    const sent = {
      hook,
      hookInstance,
      context: {
        userId: 'Practitioner/demo-clinician',
        patientId: chart.id,
        ...(order ? { draftOrders: draft(chart, order) } : {}),
      },
      prefetch: Object.fromEntries(entries),
    };
    const answer = await this.#exchange(
      `${hookInstance} ${service.id}`,
      service.id,
      service.title,
      sent,
      send,
      seen,
    );
    if (!answer) return { is: 'missing', why: 'gone' };
    if (answer.status !== 200) return { is: 'missing', why: 'refused' };
    const read = readAnswer(answer.body, order?.id ?? null);
    return read ? { is: 'answered', late: false, ...read } : { is: 'missing', why: 'unreadable' };
  }
  /**
   * Asks every service for this moment at once. Each has the same half second.
   * `heard` can be called twice for one service: when the time is up, and again when a late answer comes.
   */
  ask(
    moment: Moment,
    send: Send,
    heard: (service: string, check: Check) => void,
    seen: (e: Exchange) => void,
  ): void {
    const hookInstance = crypto.randomUUID();
    const one = async (service: Service) => {
      let late = false;
      const timer = setTimeout(() => {
        late = true;
        heard(service.id, { is: 'missing', why: 'slow' });
      }, PATIENCE);
      const check = await this.askOne(service, moment, hookInstance, send, seen).catch(
        (): Check => ({ is: 'missing', why: 'gone' }),
      );
      clearTimeout(timer);
      heard(service.id, check.is === 'answered' ? { ...check, late } : check);
    };
    for (const service of this.for(moment.hook)) void one(service);
  }
  /** Tells one service what became of its cards. False when it didn’t take it. */
  async report(
    service: string,
    reports: readonly Report[],
    send: Send,
    seen: (e: Exchange) => void = () => undefined,
  ): Promise<boolean> {
    const feedback = reports.map((r) =>
      r.outcome === 'accepted'
        ? {
            card: r.card,
            outcome: r.outcome,
            acceptedSuggestions: [{ id: r.suggestion }],
            outcomeTimestamp: r.at,
          }
        : {
            card: r.card,
            outcome: r.outcome,
            ...(r.reason ? { overrideReason: { reason: r.reason } } : {}),
            outcomeTimestamp: r.at,
          },
    );
    const title = this.services.find((s) => s.id === service)?.title ?? service;
    const answer = await this.#exchange(
      crypto.randomUUID(),
      `${service}/feedback`,
      `${title}, feedback`,
      { feedback },
      send,
      seen,
    );
    return answer?.status === 200;
  }
}
