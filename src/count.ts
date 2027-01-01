import type { Card } from './answers';
import type { Client, Report, Send } from './client';
import { ORDERS } from './data/orders';
import { PATIENTS } from './data/patients';
import type { Chart, CountedOrder } from './data/types';
import { canAnswer } from './desk';
import { openTab } from './tab';
import type { Counts } from '../service/tally';

/** How many cards 200 made-up orders bring, and how the made-up clinicians answer them. */
export interface RuleFigures {
  readonly id: string;
  readonly title: string;
  /** Cards with something to press, and cards that only say “not checked”. */
  readonly advice: number;
  readonly notChecked: number;
  readonly takenBack: number;
  readonly kept: number;
  readonly ignored: number;
  /** The reason that was chosen most often, and how often. */
  readonly reason: { readonly text: string; readonly times: number } | null;
}
export interface Figures {
  readonly orders: number;
  readonly cards: number;
  readonly for100: number;
  readonly rules: readonly RuleFigures[];
}

/** Of 100 made-up answers, 34 take the order back, 50 keep it with a reason, and 16 sign without a word. */
export function madeUpAnswer(card: Card, dice: number): Report | null {
  const suggestion = card.suggestions?.[0]?.uuid;
  if (!canAnswer(card) || suggestion === undefined || dice >= 84) return null;
  const at = new Date().toISOString();
  if (dice < 34) return { card: card.uuid, at, outcome: 'accepted', suggestion };
  const reasons = card.overrideReasons ?? [];
  // The first reasons come up more often than the last, the way they do in a list.
  const reason = reasons[Math.floor(((dice - 34) / 50) ** 2 * reasons.length)] ?? null;
  return { card: card.uuid, at, outcome: 'overridden', reason };
}

const AT_ONCE = 10;

/** Sends each order through the same service that the screen uses, and reads the numbers from its tally. */
export async function countOrders(
  orders: readonly CountedOrder[],
  charts: readonly Chart[],
  { client, send, counts }: { client: Client; send: Send; counts: () => Counts },
): Promise<Figures> {
  const services = client.for('order-sign');
  const reasonText = new Map<string, string>();

  async function one([id, patient, product, dice]: CountedOrder): Promise<void> {
    const chart = charts.find((c) => c.id === patient);
    if (!chart) throw new Error(`No chart for ${id}`);
    const hookInstance = crypto.randomUUID();
    const moment = { hook: 'order-sign', chart, order: { id, product } } as const;
    for (const service of services) {
      const check = await client.askOne(service, moment, hookInstance, send);
      // An order that wasn’t checked can’t be counted, and a wrong number is worse than none.
      if (check.is !== 'answered') throw new Error(`No answer for ${id}`);
      for (const card of check.cards)
        for (const r of card.overrideReasons ?? [])
          reasonText.set(`${service.id} ${r.code}`, r.display);
      const reports = check.cards.flatMap((c) => madeUpAnswer(c, dice) ?? []);
      if (reports.length > 0) await client.report(service.id, reports, send);
    }
  }
  for (let i = 0; i < orders.length; i += AT_ONCE)
    await Promise.all(orders.slice(i, i + AT_ONCE).map(one));

  const all = counts();
  const rules = services.flatMap((s): readonly RuleFigures[] => {
    const c = all[s.id];
    if (!c) return [];
    const advice = c.cards.warning + c.cards.critical;
    const [top] = Object.entries(c.reasons).sort((a, b) => b[1] - a[1]);
    return [
      {
        id: s.id,
        title: s.title,
        advice,
        notChecked: c.cards.info,
        takenBack: c.accepted,
        kept: c.overridden,
        ignored: advice - c.accepted - c.overridden,
        reason: top ? { text: reasonText.get(`${s.id} ${top[0]}`) ?? top[0], times: top[1] } : null,
      },
    ];
  });
  const cards = rules.reduce((n, r) => n + r.advice + r.notChecked, 0);
  return {
    orders: orders.length,
    cards,
    for100: Math.round((cards / orders.length) * 100),
    rules,
  };
}

/** The numbers on the page. They get a service of their own, so nothing else is in its tally. */
export async function countMadeUpOrders(): Promise<Figures> {
  const { client, send, service } = await openTab();
  return countOrders(ORDERS, PATIENTS, { client, send, counts: service.counts });
}
