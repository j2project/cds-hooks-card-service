import * as z from 'zod';

/** The record system’s own look at what comes back. It believes nothing, also not this service. */
z.config({ jitless: true });

/** Shown as text and nothing else. Characters nobody can see could change how the words around them read. */
const Words = z
  .string()
  .transform((t) => t.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim())
  .pipe(z.string().min(1).max(2_000));

const Reason = z.object({ code: z.string(), system: z.string(), display: Words });
export type Reason = z.infer<typeof Reason>;

/** Only one kind of action has a place on this screen: taking the draft order back. */
const Suggestion = z.object({
  label: Words,
  uuid: z.guid(),
  actions: z.tuple([
    z.object({ type: z.literal('delete'), description: Words, resourceId: z.string() }),
  ]),
});

const CardShape = z
  .object({
    uuid: z.guid(),
    // The standard says fewer than 140 characters.
    summary: Words.pipe(z.string().max(139)),
    detail: Words.optional(),
    indicator: z.enum(['info', 'warning', 'critical']),
    source: z.object({ label: Words, url: z.string().optional() }),
    suggestions: z.array(Suggestion).optional(),
    selectionBehavior: z.enum(['at-most-one', 'any']).optional(),
    overrideReasons: z.array(Reason).optional(),
  })
  // The standard: a card with suggestions that doesn’t say how many may be chosen is an error.
  .refine((c) => !c.suggestions?.length || c.selectionBehavior !== undefined);
export type Card = z.infer<typeof CardShape>;

const Answer = z.object({ cards: z.array(z.unknown()) });

export interface Readable {
  readonly cards: readonly Card[];
  /** Cards that came in the wrong form. The screen says how many, and shows the others. */
  readonly unreadable: number;
}

/** Null when it isn’t an answer at all. A suggestion about something else than this order is unreadable too. */
export function readAnswer(body: unknown, orderId: string | null): Readable | null {
  const answer = Answer.safeParse(body);
  if (!answer.success) return null;
  const cards = answer.data.cards
    .map((c) => CardShape.safeParse(c))
    .flatMap((c) => (c.success ? [c.data] : []))
    .filter((c) =>
      (c.suggestions ?? []).every((s) =>
        s.actions.every((a) => a.resourceId === `MedicationRequest/${orderId ?? ''}`),
      ),
    );
  return { cards, unreadable: answer.data.cards.length - cards.length };
}

/** A card can carry any address. Only these may be opened from it. */
const MAY_OPEN = ['https://github.com/j2project/', 'https://j2project.github.io/'].map(
  (a) => new URL(a),
);
export function safeLink(address: string | undefined): string | null {
  if (address === undefined || !URL.canParse(address)) return null;
  const url = new URL(address);
  return MAY_OPEN.some((a) => a.origin === url.origin && url.pathname.startsWith(a.pathname))
    ? url.href
    : null;
}

const Services = z.object({
  services: z.array(
    z.object({
      id: z.string(),
      hook: z.enum(['patient-view', 'order-sign']),
      title: Words,
      prefetch: z.record(z.string(), z.string()),
    }),
  ),
});
export type Service = z.infer<typeof Services>['services'][number];
export const readServices = (body: unknown): readonly Service[] => Services.parse(body).services;
