import type { Send } from './client';

/** A control for the demo: what the service, or the way to it, does wrong. In real life nobody chooses this. */
export type Behavior = 'normal' | 'slow' | 'refuses' | 'gone' | 'wrong';

export const BEHAVIORS: Readonly<Record<Behavior, { label: string; hint: string }>> = {
  normal: { label: 'Normal', hint: 'Both checks answer within a few milliseconds.' },
  slow: {
    label: 'Slow',
    hint: 'Each answer takes three seconds. The order waits half a second, and a late card is marked “late”.',
  },
  refuses: {
    label: 'Refuses (412)',
    hint: 'The record system leaves out the allergies. The allergy check can’t answer. The other one can.',
  },
  gone: { label: 'Gone', hint: 'Nobody answers. The order can be signed all the same.' },
  wrong: {
    label: 'Card in the wrong form',
    hint: 'The allergy check sends one more card, without a source. It’s left out, and the screen says so.',
  },
};
export const ALL_BEHAVIORS: readonly Behavior[] = ['normal', 'slow', 'refuses', 'gone', 'wrong'];

const SLOW = 3_000;
/** No source, so nobody could tell where it comes from. */
const BROKEN = { summary: 'Call the ward first', indicator: 'warning' };

/** Which entry the record system leaves out. The service then refuses all by itself. */
export const leftOut = (b: Behavior): { leaveOut?: string } =>
  b === 'refuses' ? { leaveOut: 'allergies' } : {};

/** Stands between the record system and the service. The service itself never knows. */
export function withBehavior(behavior: Behavior, send: Send): Send {
  if (behavior === 'slow')
    return async (request) => {
      const answer = await send(request);
      await new Promise((ok) => setTimeout(ok, SLOW));
      return answer;
    };
  if (behavior === 'gone') return () => Promise.reject(new Error('Nobody answers.'));
  if (behavior === 'wrong')
    return async (request) => {
      const answer = await send(request);
      if (answer.status !== 200 || !request.url.endsWith('/recorded-allergy')) return answer;
      const body: unknown = await answer.json();
      const cards =
        typeof body === 'object' && body !== null && 'cards' in body && Array.isArray(body.cards)
          ? (body.cards as unknown[])
          : [];
      return Response.json({ cards: [...cards, BROKEN] });
    };
  return send;
}
