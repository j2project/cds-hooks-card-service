import type { Indicator } from './rules';

/** What the service remembers until it stops: numbers, and nothing about anybody. */
export interface Count {
  /** Requests that were answered with 200. */
  readonly asked: number;
  readonly cards: Readonly<Record<Indicator, number>>;
  readonly accepted: number;
  readonly overridden: number;
  readonly reasons: Readonly<Record<string, number>>;
}
export type Counts = Readonly<Record<string, Count>>;

const NOTHING: Count = {
  asked: 0,
  cards: { info: 0, warning: 0, critical: 0 },
  accepted: 0,
  overridden: 0,
  reasons: {},
};

/** The five fixed fields of a log line. There is no field for anything else, so nothing else gets in. */
export interface Line {
  readonly at: Date;
  readonly service: string;
  readonly cards: number;
  readonly ms: number;
  readonly status: number;
}
export const logLine = ({ at, service, cards, ms, status }: Line): string =>
  `time=${at.toISOString()} service=${service} cards=${cards} ms=${Math.round(ms)} status=${status}`;

export interface Tally {
  readonly answered: (rule: string, indicators: readonly Indicator[]) => void;
  readonly accepted: (rule: string) => void;
  readonly overridden: (rule: string, reason: string) => void;
  readonly counts: () => Counts;
}

export function createTally(rules: readonly string[]): Tally {
  const all = new Map<string, Count>(rules.map((r) => [r, NOTHING]));
  const change = (rule: string, next: (c: Count) => Count) => {
    const count = all.get(rule);
    if (count) all.set(rule, next(count));
  };
  return {
    answered: (rule, indicators) =>
      change(rule, (c) => {
        const cards = { ...c.cards };
        for (const i of indicators) cards[i] += 1;
        return { ...c, asked: c.asked + 1, cards };
      }),
    accepted: (rule) => change(rule, (c) => ({ ...c, accepted: c.accepted + 1 })),
    overridden: (rule, reason) =>
      change(rule, (c) => ({
        ...c,
        overridden: c.overridden + 1,
        reasons: { ...c.reasons, [reason]: (c.reasons[reason] ?? 0) + 1 },
      })),
    counts: () => Object.fromEntries(all),
  };
}
