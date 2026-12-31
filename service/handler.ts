import { RULES, findRule, toCard } from './rules';
import type { Card, Rule } from './rules';
import { createSenderCheck } from './sender';
import type { Sender } from './sender';
import { readFeedback, readRequest } from './shape';
import { createTally, logLine } from './tally';
import type { Counts } from './tally';

export interface Settings {
  /** Where the service can be reached, without a slash at the end. Signatures have to name it. */
  readonly address: string;
  readonly senders: readonly Sender[];
  /** Pages whose scripts may read an answer, such as “https://records.example”. */
  readonly pages: readonly string[];
  readonly log: (line: string) => void;
  readonly now?: () => Date;
  readonly newId?: () => string;
}

export interface CardService {
  readonly answer: (request: Request) => Promise<Response>;
  readonly counts: () => Counts;
}

/** What the handler decided, before it becomes a Response. */
interface Outcome {
  /** For the log. Never the address as it came, because anything can stand in there. */
  readonly service: string;
  readonly status: number;
  readonly body?: unknown;
  readonly cards?: number;
  readonly headers?: Readonly<Record<string, string>>;
}

const refuse = (service: string, status: number, message: string): Outcome => ({
  service,
  status,
  body: { message },
});

/** What a browser needs before it lets a page from another address ask. */
const PREFLIGHT = {
  'access-control-allow-methods': 'GET, POST',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-max-age': '600',
};

const discovery = () => ({
  services: RULES.map(({ id, hook, title, description, needs }) => ({
    id,
    hook,
    title,
    description,
    prefetch: { [needs.key]: needs.query },
  })),
});

const NOT_JSON = Symbol('not JSON');
async function bodyOf(request: Request): Promise<unknown> {
  try {
    return JSON.parse(await request.text()) as unknown;
  } catch {
    return NOT_JSON;
  }
}

/** The whole service, from Request to Response. Node and the page run this same function. */
export function createService(settings: Settings): CardService {
  const now = settings.now ?? (() => new Date());
  const newId = settings.newId ?? (() => crypto.randomUUID());
  const mayAsk = createSenderCheck(settings.senders, now);
  const tally = createTally(RULES.map((r) => r.id));

  function advise(rule: Rule, body: unknown): Outcome {
    const read = readRequest(rule, body);
    if (read.is === 'refused') return refuse(rule.id, read.status, read.why);
    const cards: readonly Card[] = rule.decide(read.value).map((a) => toCard(rule, a, newId));
    tally.answered(
      rule.id,
      cards.map((c) => c.indicator),
    );
    return { service: rule.id, status: 200, body: { cards }, cards: cards.length };
  }

  function listen(rule: Rule, service: string, body: unknown): Outcome {
    const read = readFeedback(body);
    if (read.is === 'refused') return refuse(service, read.status, read.why);
    for (const item of read.value) {
      if (item.outcome === 'accepted') tally.accepted(rule.id);
      else {
        const code = item.overrideReason?.reason?.code ?? '';
        // Another system may send words of its own. They’re counted, and not kept.
        tally.overridden(rule.id, Object.hasOwn(rule.reasons, code) ? code : 'other');
      }
    }
    return { service, status: 200, body: {} };
  }

  async function decide(request: Request): Promise<Outcome> {
    const page = request.headers.get('origin');
    const [, home, id = '', feedback, ...rest] = new URL(request.url).pathname.split('/');
    const rule = findRule(id);
    const isList = id === '' && feedback === undefined;
    const isFeedback = feedback === 'feedback';
    const known =
      home === 'cds-services' &&
      rest.length === 0 &&
      (isList || (rule !== undefined && (feedback === undefined || isFeedback)));
    const service = !known ? 'unknown' : isList ? 'list' : isFeedback ? `${id}/feedback` : id;

    if (page !== null && !settings.pages.includes(page))
      return refuse(service, 403, 'This page isn’t on the list of pages that may ask.');
    if (!known) return refuse(service, 404, 'There is no service at this address.');
    if (request.method === 'OPTIONS') return { service, status: 204, headers: PREFLIGHT };
    // The list names services and questions, and nothing about a person. So it needs no signature.
    if (!rule)
      return request.method === 'GET'
        ? { service, status: 200, body: discovery() }
        : refuse(service, 405, 'Ask for the list with GET.');
    if (request.method !== 'POST') return refuse(service, 405, 'Ask this service with POST.');

    const receiver = `${settings.address}/cds-services/${service}`;
    if (!(await mayAsk(request.headers.get('authorization'), receiver)))
      return {
        ...refuse(service, 401, 'The signature is missing, or it isn’t valid here.'),
        headers: { 'www-authenticate': 'Bearer' },
      };
    const body = await bodyOf(request);
    if (body === NOT_JSON) return refuse(service, 400, 'The request isn’t JSON.');
    try {
      return isFeedback ? listen(rule, service, body) : advise(rule, body);
    } catch {
      // A fault of ours is told without details. They could hold a piece of a record.
      return refuse(service, 500, 'Something went wrong in this service.');
    }
  }

  async function answer(request: Request): Promise<Response> {
    const start = performance.now();
    const { service, status, body, cards = 0, headers } = await decide(request);
    settings.log(logLine({ at: now(), service, cards, ms: performance.now() - start, status }));
    const page = request.headers.get('origin');
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        'cache-control': 'no-store',
        vary: 'Origin',
        ...(page !== null && settings.pages.includes(page)
          ? { 'access-control-allow-origin': page }
          : {}),
        ...headers,
      },
    });
  }

  return { answer, counts: tally.counts };
}
