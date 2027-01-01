import * as z from 'zod';
import type { Rule } from './rules';

/** Zod can write its checks as code for speed. Here nothing from outside gets near running code. */
z.config({ jitless: true });

/** FHIR allows a year, a month, a day or a moment. */
const FhirDate = z
  .string()
  .regex(
    /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,9})?)?(Z|[+-]\d\d:\d\d)?)?)?)?$/,
  );
const FhirId = z.string().regex(/^[A-Za-z0-9.-]{1,64}$/);
const Person = z.object({ reference: z.string() });
const Coding = z.object({
  system: z.string().optional(),
  code: z.string().optional(),
  display: z.string().optional(),
});
const Concept = z.object({ coding: z.array(Coding).optional(), text: z.string().optional() });

const MedicationRequest = z.object({
  resourceType: z.literal('MedicationRequest'),
  id: FhirId.optional(),
  status: z.string(),
  intent: z.string().optional(),
  doNotPerform: z.boolean().optional(),
  subject: Person,
  medicationCodeableConcept: Concept.optional(),
  medicationReference: z.object({ display: z.string().optional() }).optional(),
  authoredOn: FhirDate.optional(),
});
const AllergyIntolerance = z.object({
  resourceType: z.literal('AllergyIntolerance'),
  type: z.string().optional(),
  clinicalStatus: Concept.optional(),
  verificationStatus: Concept.optional(),
  code: Concept.optional(),
  patient: Person,
});
const Observation = z.object({
  resourceType: z.literal('Observation'),
  status: z.string(),
  code: Concept,
  subject: Person,
  effectiveDateTime: FhirDate.optional(),
  effectiveInstant: FhirDate.optional(),
  effectivePeriod: z.object({ start: FhirDate.optional() }).optional(),
});
const READ: readonly string[] = ['MedicationRequest', 'AllergyIntolerance', 'Observation'];

/**
 * Anything else a record system may put in a list, such as an order for a test. The rules skip it.
 * A damaged medicine must never pass as “anything else”, or it would disappear without a word.
 */
const Other = z
  .object({
    resourceType: z.string().refine((t) => !READ.includes(t)),
    subject: Person.optional(),
    patient: Person.optional(),
  })
  .transform((r) => ({ ...r, resourceType: 'Other' as const, kind: r.resourceType }));

const AnyRecord = z.union([
  z.discriminatedUnion('resourceType', [MedicationRequest, AllergyIntolerance, Observation]),
  Other,
]);
const List = z.object({
  resourceType: z.literal('Bundle'),
  link: z.array(z.object({ relation: z.string() })).optional(),
  entry: z.array(z.object({ resource: AnyRecord })).optional(),
});
const Failure = z.object({ resourceType: z.literal('OperationOutcome') });

export type Medicine = z.infer<typeof MedicationRequest>;
export type Allergy = z.infer<typeof AllergyIntolerance>;
export type Result = z.infer<typeof Observation>;
export type FhirRecord = z.infer<typeof AnyRecord>;
export type Concept = z.infer<typeof Concept>;

const shared = { hookInstance: z.guid(), prefetch: z.record(z.string(), z.unknown()).optional() };
const who = { userId: z.string().min(1), patientId: FhirId };
const REQUEST = z.discriminatedUnion('hook', [
  z.object({ ...shared, hook: z.literal('patient-view'), context: z.object(who) }),
  z.object({
    ...shared,
    hook: z.literal('order-sign'),
    context: z.object({ ...who, draftOrders: List }),
  }),
]);

export type Read<T> =
  | { readonly is: 'ready'; readonly value: T }
  /** 400: the request is wrong. 412: it’s right, but records are missing. */
  | { readonly is: 'refused'; readonly status: 400 | 412; readonly why: string };

const wrong = (why: string) => ({ is: 'refused', status: 400, why }) as const;
const missing = (why: string) => ({ is: 'refused', status: 412, why }) as const;

/** Names the place, never what stood there. That could be about a person. */
function firstProblem(error: z.ZodError, start: readonly string[] = []) {
  const place = [...start, ...(error.issues[0]?.path ?? [])].join('.');
  return wrong(
    place === ''
      ? 'The request has the wrong form.'
      : `“${place}” is missing or has the wrong form.`,
  );
}

/** “Patient/4” and “https://records.example/Patient/4/_history/2” name the same person. */
function patientIn(reference: string): string | null {
  const parts = (reference.split('/_history/')[0] ?? '').split('/');
  return parts.at(-2) === 'Patient' ? (parts.at(-1) ?? null) : null;
}

/** Every record has to name the patient of the request. Only kinds that belong to nobody may leave it out. */
const samePatient = (records: readonly FhirRecord[], patientId: string): boolean =>
  records.every((r) => {
    const people = [
      ...('subject' in r && r.subject ? [r.subject] : []),
      ...('patient' in r && r.patient ? [r.patient] : []),
    ];
    return people.every((p) => patientIn(p.reference) === patientId);
  });

const recordsIn = (list: z.infer<typeof List>) => (list.entry ?? []).map((e) => e.resource);

export interface Asked {
  readonly orders: readonly FhirRecord[];
  readonly records: readonly FhirRecord[];
}

/** Checks one request for one rule, and hands over only what the rule may see. */
export function readRequest(rule: Rule, body: unknown): Read<Asked> {
  const parsed = REQUEST.safeParse(body);
  if (!parsed.success) return firstProblem(parsed.error);
  const request = parsed.data;
  if (request.hook !== rule.hook) return wrong(`This service answers “${rule.hook}” only.`);
  const { patientId } = request.context;
  const { key, called, kind } = rule.needs;

  const orders = request.hook === 'order-sign' ? recordsIn(request.context.draftOrders) : [];
  if (!samePatient(orders, patientId))
    return wrong('An order belongs to another patient than the one in the request.');

  // Left out means “not sent”. Null means “looked, nothing there”. Only the first one stops the rule.
  const { prefetch = {} } = request;
  if (!Object.hasOwn(prefetch, key)) return missing(`The entry for ${called} wasn’t sent.`);
  const sent = prefetch[key];
  if (sent === null) return { is: 'ready', value: { orders, records: [] } };
  if (Failure.safeParse(sent).success) return missing(`The entry for ${called} holds an error.`);

  const list = List.safeParse(sent);
  if (!list.success) return firstProblem(list.error, ['prefetch', key]);
  const records = recordsIn(list.data);
  if (!samePatient(records, patientId))
    return wrong('A record belongs to another patient than the one in the request.');
  // The rest of the list is behind an address, and this service never calls one.
  if (list.data.link?.some((l) => l.relation === 'next'))
    return missing(`The entry for ${called} holds only the first page.`);
  if (records.some((r) => r.resourceType === 'Other' && r.kind === 'OperationOutcome'))
    return missing(`The entry for ${called} holds an error.`);
  // A list of something else would look like “nothing found”.
  if (records.some((r) => r.resourceType !== 'Other' && r.resourceType !== kind))
    return wrong(`The entry for ${called} holds another kind of record.`);
  return { is: 'ready', value: { orders, records } };
}

const answered = { card: z.guid(), outcomeTimestamp: z.iso.datetime({ offset: true }) };
const Feedback = z.object({
  feedback: z
    .array(
      z.discriminatedUnion('outcome', [
        z.object({
          ...answered,
          outcome: z.literal('accepted'),
          acceptedSuggestions: z.array(z.object({ id: z.guid() })).min(1),
        }),
        z.object({
          ...answered,
          outcome: z.literal('overridden'),
          // The standard also has “userComment”, free text. It isn’t named here, so it’s dropped.
          overrideReason: z
            .object({ reason: z.object({ code: z.string() }).optional() })
            .optional(),
        }),
      ]),
    )
    .min(1)
    .max(100),
});
export type FeedbackItem = z.infer<typeof Feedback>['feedback'][number];

export function readFeedback(body: unknown): Read<readonly FeedbackItem[]> {
  const parsed = Feedback.safeParse(body);
  if (!parsed.success) return firstProblem(parsed.error);
  return { is: 'ready', value: parsed.data.feedback };
}
