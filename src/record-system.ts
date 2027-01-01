import { leftOut, withBehavior } from './behavior';
import type { Behavior } from './behavior';
import type { Card, Reason } from './answers';
import type { Client, Exchange, Hook, Send } from './client';
import type { Chart, Medicine } from './data/types';
import * as desk from './desk';
import type { Beside, Checks, Desk } from './desk';
import type { Order } from './records';

/** The made-up day in this record system. The charts and their dates belong to it. */
export const TODAY = '2026-12-31';

export interface State {
  readonly patient: string;
  readonly behavior: Behavior;
  readonly product: string;
  /** Orders that were signed in this tab, for each patient. They’re on the active list from then on. */
  readonly signed: Readonly<Record<string, readonly Medicine[]>>;
  /** What was heard when the chart was opened. */
  readonly chart: Checks;
  readonly desk: Desk;
  /** Whether the answers to the cards reached the service. Nothing is claimed before it says so. */
  readonly told: 'nothing' | 'sending' | 'sent' | 'lost';
  readonly traffic: { readonly hook: Hook; readonly exchanges: readonly Exchange[] };
  /** The newest thing worth saying out loud, for people who don’t see the screen. */
  readonly news: { readonly text: string };
}

/** About half a second goes by before a person can have seen that something new is there. */
const TIME_TO_SEE = 500;

export const LOST = 'Your answer didn’t reach the service. The order is signed all the same.';

const WORD = { critical: 'Critical', warning: 'Warning', info: 'Info' } as const;
export const wordFor = (card: Card): string => WORD[card.indicator];

/** What came in since then: cards, checks that didn’t answer, and cards that couldn’t be read. */
function newSince(before: Checks, next: Checks) {
  const old = desk.cardsIn(before).map((s) => s.card.uuid);
  const missed = desk.missingIn(before);
  const cards = desk.cardsIn(next).filter((s) => !old.includes(s.card.uuid));
  const missing = desk.missingIn(next).filter((m) => !missed.includes(m));
  const unreadable = desk.unreadableIn(next) - desk.unreadableIn(before);
  return { cards, missing, unreadable };
}
type News = ReturnType<typeof newSince>;
const isAny = (n: News) => n.cards.length > 0 || n.missing.length > 0 || n.unreadable > 0;

/** Plays the record system. The screens show its state and call its functions, and decide nothing. */
export class RecordSystem {
  readonly #client: Client;
  readonly #send: Send;
  readonly #charts: readonly Chart[];
  readonly #listeners = new Set<() => void>();
  #state: State;
  /** Answers that belong to an older chart or an older order are dropped. */
  #chartTurn = 0;
  #deskTurn = 0;
  #trafficTurn = 0;
  #order: Order | null = null;
  /** When the newest thing appeared beside the order. */
  #newAt = -Infinity;

  constructor(client: Client, send: Send, charts: readonly Chart[], first: string) {
    this.#client = client;
    this.#send = send;
    this.#charts = charts;
    this.#state = {
      patient: first,
      behavior: 'normal',
      product: '',
      signed: {},
      chart: {},
      desk: { is: 'writing' },
      told: 'nothing',
      traffic: { hook: 'patient-view', exchanges: [] },
      news: { text: '' },
    };
    this.#openChart(first);
  }

  readonly state = (): State => this.#state;
  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
  #set(change: Partial<State>) {
    this.#state = { ...this.#state, ...change };
    this.#listeners.forEach((l) => l());
  }

  titleOf(service: string): string {
    return this.#client.services.find((s) => s.id === service)?.title ?? service;
  }

  /** The chart with what was signed in this tab. */
  chart(): Chart {
    const chart = this.#charts.find((c) => c.id === this.#state.patient) ?? this.#charts[0];
    if (!chart) throw new Error('There are no charts.');
    const signed = this.#state.signed[chart.id] ?? [];
    return { ...chart, medicines: [...chart.medicines, ...signed] };
  }

  /** The chart that is already open stays as it is, with its order. */
  open(patient: string) {
    if (patient !== this.#state.patient) this.#openChart(patient);
  }

  /** Opening a chart is the first of the two moments when the services are asked. */
  #openChart(patient: string) {
    this.#leaveOrder();
    this.#set({ patient });
    const chart = this.chart();
    this.#set({ product: chart.offers[0] ?? '', chart: {} });
    this.#chartTurn += 1;
    const turn = this.#chartTurn;
    this.#client.ask(
      { hook: 'patient-view', chart, order: null, ...leftOut(this.#state.behavior) },
      withBehavior(this.#state.behavior, this.#send),
      (service, check) => {
        if (turn !== this.#chartTurn) return;
        const before = this.#state.chart;
        const next = { ...before, [service]: check };
        this.#set({ chart: next });
        const news = newSince(before, next);
        if (isAny(news)) this.#say(this.#inWords(news));
      },
      this.#watch('patient-view'),
    );
  }

  setBehavior(behavior: Behavior) {
    if (behavior === this.#state.behavior) return;
    // First, so that an answer to a card still goes the way the card came.
    this.#leaveOrder();
    this.#set({ behavior });
    this.#openChart(this.#state.patient);
  }

  choose(product: string) {
    if (this.#state.desk.is === 'asking' || product === this.#state.product) return;
    this.#leaveOrder();
    this.#set({ product });
  }

  /**
   * A press that began before a person could have seen what is new. It was meant for something else.
   * This is the only thing that ever keeps a press from signing, and half a second later it’s over.
   */
  #tooSoon(pressed: number): boolean {
    return pressed < this.#newAt + TIME_TO_SEE;
  }

  /**
   * The second moment. The first press asks, and when something stands beside the order, the next one signs.
   * `pressed` is when the press began.
   */
  sign(pressed = performance.now()) {
    const { desk: now, product, behavior } = this.#state;
    if (now.is === 'open') {
      if (!this.#tooSoon(pressed)) this.#change(desk.sign(now));
      return;
    }
    if (now.is !== 'writing') return;
    this.#order = { id: crypto.randomUUID(), product };
    this.#deskTurn += 1;
    const turn = this.#deskTurn;
    this.#set({ desk: desk.startAsking(this.#client.for('order-sign').map((s) => s.id)) });
    this.#client.ask(
      { hook: 'order-sign', chart: this.chart(), order: this.#order, ...leftOut(behavior) },
      withBehavior(behavior, this.#send),
      (service, check) => {
        if (turn === this.#deskTurn) this.#change(desk.heard(this.#state.desk, service, check));
      },
      this.#watch('order-sign'),
    );
  }

  keep(card: string, reason: Reason | null, pressed = performance.now()) {
    const next = desk.keep(this.#state.desk, card, reason, new Date().toISOString());
    if (next.is !== 'signed' || !this.#tooSoon(pressed)) this.#change(next);
  }
  takeBack(card: string, suggestion: string, pressed = performance.now()) {
    if (this.#tooSoon(pressed)) return;
    this.#change(desk.takeBack(this.#state.desk, card, suggestion, new Date().toISOString()));
  }
  undo() {
    this.#change(desk.undo(this.#state.desk));
  }
  answerAgain(card: string) {
    this.#change(desk.answerAgain(this.#state.desk, card));
  }
  /** Closes this order and starts another one for the same patient. */
  writeAnother() {
    this.#leaveOrder();
  }

  /** One place for every change of the desk: what it causes, and what is said about it. */
  #change(next: Desk) {
    const before = this.#state.desk;
    if (next === before) return;
    this.#set({ desk: next });
    // While both checks are asked, nothing is shown yet. What came by then is new when the order opens.
    if (next.is !== 'writing' && next.is !== 'asking') {
      const old = before.is === 'writing' || before.is === 'asking' ? {} : before.checks;
      const news = newSince(old, next.checks);
      if (isAny(news)) this.#newAt = performance.now();
      this.#announce(before, next, news);
    }
    if (next.is === 'signed' && this.#order) {
      const { patient, signed } = this.#state;
      const medicine: Medicine = { ...this.#order, ordered: TODAY };
      this.#set({ signed: { ...signed, [patient]: [...(signed[patient] ?? []), medicine] } });
      this.#tell(next);
    }
  }

  /** Going on to something else. From here an accepted card can’t be undone, so the service hears about it. */
  #leaveOrder() {
    const before = this.#state.desk;
    if (before.is === 'open' || before.is === 'takenBack') this.#tell(before);
    this.#deskTurn += 1;
    this.#order = null;
    this.#set({ desk: { is: 'writing' }, told: 'nothing' });
  }

  #tell(from: Desk) {
    const reports = desk.reportsFrom(from);
    if (reports.length === 0) return;
    const turn = this.#deskTurn;
    const send = withBehavior(this.#state.behavior, this.#send);
    const seen = this.#watch('order-sign', false);
    this.#set({ told: 'sending' });
    const all = async () => {
      const sent = await Promise.all(
        reports.map((r) => this.#client.report(r.service, r.reports, send, seen)),
      );
      if (turn !== this.#deskTurn) return;
      const arrived = sent.every(Boolean);
      this.#set({ told: arrived ? 'sent' : 'lost' });
      if (!arrived) this.#say(LOST);
    };
    void all();
  }
  /** For the strip. A new moment clears it, and feedback is added to the moment it belongs to. */
  #watch(hook: Hook, isNew = true): (e: Exchange) => void {
    if (isNew) {
      this.#trafficTurn += 1;
      this.#set({ traffic: { hook, exchanges: [] } });
    }
    const turn = this.#trafficTurn;
    return (e) => {
      if (turn !== this.#trafficTurn) return;
      const { traffic } = this.#state;
      const known = traffic.exchanges.some((x) => x.id === e.id);
      const exchanges = known
        ? traffic.exchanges.map((x) => (x.id === e.id ? e : x))
        : [...traffic.exchanges, e];
      this.#set({ traffic: { ...traffic, exchanges } });
    };
  }

  #say(text: string) {
    this.#set({ news: { text } });
  }

  /** Everything that is new, in one go. Whoever listens hears the same as the others see. */
  #inWords({ cards, missing, unreadable }: News): string {
    return [
      ...cards.map((s) => `${s.late ? 'Late. ' : ''}${wordFor(s.card)}: ${s.card.summary}.`),
      ...(missing.length > 0
        ? [`Advice wasn’t available: ${missing.map((m) => this.titleOf(m)).join(', ')}.`]
        : []),
      ...(unreadable > 0 ? [unreadableWords(unreadable)] : []),
    ].join(' ');
  }

  #announce(before: Desk, next: Beside, news: News) {
    if (next.is === 'signed') this.#say('The order is signed.');
    else if (next.is === 'takenBack' && before.is === 'open')
      this.#say('The order is taken back. It wasn’t signed.');
    else if (next.is === 'open' && before.is === 'takenBack')
      this.#say('The order is back. It isn’t signed yet.');
    else if (isAny(news))
      this.#say(`${this.#inWords(news)}${next.is === 'open' ? ' The order can be signed.' : ''}`);
  }
}

export const unreadableWords = (n: number): string =>
  n === 1 ? 'One piece of advice couldn’t be shown.' : `${n} pieces of advice couldn’t be shown.`;
