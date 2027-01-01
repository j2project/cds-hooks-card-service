import type { Card, Reason } from './answers';
import type { Check, Report } from './client';

/**
 * One order, from “being written” to “signed”. Plain functions, no React, no clock.
 * A step that isn’t allowed gives back the same desk, so a screen can never claim something that didn’t happen.
 */
export type Checks = Readonly<Record<string, Check>>;
/** Each one has its own time. The service hears about it later, and wants to know when it was given. */
export type Answer = { readonly at: string } & (
  | { readonly is: 'kept'; readonly reason: Reason | null }
  | { readonly is: 'accepted'; readonly suggestion: string }
);
type Answers = Readonly<Record<string, Answer>>;

export type Desk =
  | { readonly is: 'writing' }
  | { readonly is: 'asking'; readonly checks: Checks }
  /** Something stands beside the order. It can be signed at any time. */
  | { readonly is: 'open'; readonly checks: Checks; readonly answers: Answers }
  | { readonly is: 'takenBack'; readonly checks: Checks; readonly answers: Answers }
  | { readonly is: 'signed'; readonly checks: Checks; readonly answers: Answers };

/** The states in which something stands beside the order. */
export type Beside = Extract<Desk, { readonly answers: Answers }>;

export interface Shown {
  readonly service: string;
  readonly card: Card;
  readonly late: boolean;
}

const list = (checks: Checks) => Object.entries(checks);
const waiting = (checks: Checks) => list(checks).some(([, c]) => c.is === 'waiting');

const URGENT = { critical: 0, warning: 1, info: 2 } as const;
/** The most urgent first. Late ones come last, so nothing moves under somebody’s finger. */
export const cardsIn = (checks: Checks): readonly Shown[] =>
  list(checks)
    .flatMap(([service, c]) =>
      c.is === 'answered' ? c.cards.map((card) => ({ service, card, late: c.late })) : [],
    )
    .sort(
      (a, b) =>
        Number(a.late) - Number(b.late) || URGENT[a.card.indicator] - URGENT[b.card.indicator],
    );

export const missingIn = (checks: Checks): readonly string[] =>
  list(checks).flatMap(([service, c]) => (c.is === 'missing' ? [service] : []));

export const unreadableIn = (checks: Checks): number =>
  list(checks).reduce((n, [, c]) => n + (c.is === 'answered' ? c.unreadable : 0), 0);

/** Both checks looked and have nothing to say. Only then is silence right. */
const silent = (checks: Checks) =>
  cardsIn(checks).length === 0 && missingIn(checks).length === 0 && unreadableIn(checks) === 0;

/** A card with something to press. The others only tell. */
export const canAnswer = (card: Card): boolean => (card.suggestions ?? []).length > 0;

export const startAsking = (services: readonly string[]): Desk => ({
  is: 'asking',
  checks: Object.fromEntries(services.map((s) => [s, { is: 'waiting' }])),
});

/** News from one check. After the signature it’s thrown away. */
export function heard(desk: Desk, service: string, check: Check): Desk {
  if (desk.is === 'writing' || desk.is === 'signed') return desk;
  if (!Object.hasOwn(desk.checks, service)) return desk;
  const checks = { ...desk.checks, [service]: check };
  if (desk.is !== 'asking') return { ...desk, checks };
  if (waiting(checks)) return { is: 'asking', checks };
  return { is: silent(checks) ? 'signed' : 'open', checks, answers: {} };
}

const unanswered = (checks: Checks, answers: Answers) =>
  cardsIn(checks).filter((s) => canAnswer(s.card) && !Object.hasOwn(answers, s.card.uuid));

/** What the last line of a card may say. It follows the order: nothing here can call a taken back order signed. */
export type Standing =
  | { readonly is: 'open'; readonly last: boolean }
  | { readonly is: 'kept'; readonly reason: Reason | null; readonly order: Beside['is'] }
  | { readonly is: 'accepted' }
  | { readonly is: 'unanswered'; readonly order: Exclude<Beside['is'], 'open'> };

export function standingOf(desk: Beside, card: Card): Standing {
  const answer = Object.hasOwn(desk.answers, card.uuid) ? desk.answers[card.uuid] : undefined;
  if (answer?.is === 'accepted') return { is: 'accepted' };
  if (answer) return { is: 'kept', reason: answer.reason, order: desk.is };
  return desk.is === 'open'
    ? { is: 'open', last: unanswered(desk.checks, desk.answers).length === 1 }
    : { is: 'unanswered', order: desk.is };
}

/** Keeps the order against one card. With the last open card, the order is signed. */
export function keep(desk: Desk, card: string, reason: Reason | null, at: string): Desk {
  if (desk.is !== 'open') return desk;
  if (!unanswered(desk.checks, desk.answers).some((s) => s.card.uuid === card)) return desk;
  const answers: Answers = { ...desk.answers, [card]: { is: 'kept', reason, at } };
  const done = unanswered(desk.checks, answers).length === 0;
  return { is: done ? 'signed' : 'open', checks: desk.checks, answers };
}

/** Accepts the suggestion of one card. The order goes, and can come back. */
export function takeBack(desk: Desk, card: string, suggestion: string, at: string): Desk {
  if (desk.is !== 'open') return desk;
  const offer = unanswered(desk.checks, desk.answers).find((s) => s.card.uuid === card);
  if (!offer?.card.suggestions?.some((s) => s.uuid === suggestion)) return desk;
  const answers: Answers = { ...desk.answers, [card]: { is: 'accepted', suggestion, at } };
  return { is: 'takenBack', checks: desk.checks, answers };
}

const without = (answers: Answers, drop: (a: Answer, card: string) => boolean): Answers =>
  Object.fromEntries(Object.entries(answers).filter(([card, a]) => !drop(a, card)));

/** Puts the order back, and opens the card that was accepted. */
export const undo = (desk: Desk): Desk =>
  desk.is === 'takenBack'
    ? { ...desk, is: 'open', answers: without(desk.answers, (a) => a.is === 'accepted') }
    : desk;

/** Opens a card that was kept, as long as another one holds the order. */
export const answerAgain = (desk: Desk, card: string): Desk =>
  desk.is === 'open' && Object.hasOwn(desk.answers, card)
    ? { ...desk, answers: without(desk.answers, (_, c) => c === card) }
    : desk;

/** Always possible, whatever the cards say. Only the half second before it has to be over. */
export const sign = (desk: Desk): Desk =>
  desk.is === 'open' ? { is: 'signed', checks: desk.checks, answers: desk.answers } : desk;

/** Cards that nobody answered. The standard sends nothing for them, so only the record system knows. */
export const ignoredIn = (desk: Desk): number =>
  desk.is === 'signed' ? unanswered(desk.checks, desk.answers).length : 0;

/**
 * What each service is told. Each rule hears only about its own cards. “overridden” says that the person turned
 * the card down. The order may still have changed or gone after that.
 */
export function reportsFrom(
  desk: Desk,
): readonly { service: string; reports: readonly Report[] }[] {
  if (desk.is === 'writing' || desk.is === 'asking') return [];
  const told = cardsIn(desk.checks).flatMap(({ service, card }) => {
    const answer = Object.hasOwn(desk.answers, card.uuid) ? desk.answers[card.uuid] : undefined;
    if (!answer) return [];
    const { at } = answer;
    const report: Report =
      answer.is === 'accepted'
        ? { card: card.uuid, at, outcome: 'accepted', suggestion: answer.suggestion }
        : { card: card.uuid, at, outcome: 'overridden', reason: answer.reason };
    return [{ service, report }];
  });
  return [...new Set(told.map((t) => t.service))].map((service) => ({
    service,
    reports: told.filter((t) => t.service === service).map((t) => t.report),
  }));
}
