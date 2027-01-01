import { ingredientName } from '../ingredients';
import type { Allergy, Asked, Concept, Medicine } from '../shape';
import { notChecked } from './card';
import type { Advice, Rule } from './card';
import {
  asItStands,
  capital,
  ingredientsIn,
  isOrder,
  listed,
  nameIn,
  nameOfMedicine,
  plain,
} from './words';

const CLINICAL = 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical';
const VERIFICATION = 'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification';
const SNOMED = 'http://snomed.info/sct';

/** A code counts only together with its system. */
const has = (concept: Concept | undefined, system: string, codes: readonly string[]) =>
  (concept?.coding ?? []).some((c) => c.system === system && codes.includes(c.code ?? ''));

/** “No known allergy”, and the same for drugs, food and surroundings. */
const NONE_KNOWN = ['716186003', '409137002', '429625007', '428607008'];
const NONE_IN_WORDS = /^no known (drug |medication |food )?allerg(y|ies)\.?$/i;
/** Some systems write “none known” as an entry of its own. That is an answer, and not an allergy. */
const saysNone = (a: Allergy) =>
  has(a.code, SNOMED, NONE_KNOWN) ||
  ((a.code?.coding ?? []).length === 0 && NONE_IN_WORDS.test((a.code?.text ?? '').trim()));

/** Refuted, over or a mistake. A status that is missing or strange doesn’t rule anything out. */
const ruledOut = (a: Allergy) =>
  has(a.verificationStatus, VERIFICATION, ['refuted', 'entered-in-error']) ||
  has(a.clinicalStatus, CLINICAL, ['inactive', 'resolved']);

/** What stands there in words or as a code. Null: nothing does. */
const statusIn = (concept: Concept | undefined): string | null =>
  [concept?.text, ...(concept?.coding ?? []).flatMap((c) => [c.display, c.code])].find(
    (s) => plain(s ?? '') !== '',
  ) ?? null;

function howSure(a: Allergy): string {
  if (has(a.verificationStatus, VERIFICATION, ['confirmed'])) return 'marked as confirmed';
  if (has(a.verificationStatus, VERIFICATION, ['unconfirmed'])) return 'marked as not confirmed';
  const status = statusIn(a.verificationStatus);
  return status === null
    ? 'and doesn’t say whether it was confirmed'
    : `marked as ${asItStands(status)}`;
}
/** Only a code can say that it’s over. In words alone, the person has to read it. */
function stillThere(a: Allergy): string {
  const status = statusIn(a.clinicalStatus);
  return status === null || has(a.clinicalStatus, CLINICAL, ['active', 'recurrence', 'relapse'])
    ? ''
    : `, and its clinical status is ${asItStands(status)}`;
}

/** The record may hold either, and it doesn’t have to say which. */
const kindOf = (a: Allergy) =>
  a.type === 'allergy' || a.type === 'intolerance' ? a.type : 'allergy or intolerance';

function compare(order: Medicine, allergies: readonly Allergy[]): Advice | null {
  const mine = ingredientsIn(order.medicationCodeableConcept) ?? [];
  const hits = allergies.filter((a) => ingredientsIn(a.code)?.some((i) => mine.includes(i)));
  const [first] = hits;
  if (!first) return null;
  const named = [...new Set(hits.flatMap((a) => ingredientsIn(a.code) ?? []))];
  const inOrder = named.filter((i) => mine.includes(i)).map(ingredientName);
  // A record of a combination doesn’t say which part of it was the trouble.
  const others = named.filter((i) => !mine.includes(i)).map(ingredientName);
  const kinds = new Set(hits.map(kindOf));
  const kind = kinds.size === 1 ? kindOf(first) : 'allergy or intolerance';
  const one = hits.length === 1;
  return {
    indicator: 'critical',
    summary: `${one ? `An ${kind} record names` : `${capital(kind)} records name`} ${listed(inOrder)}`,
    detail: [
      `This order, ${nameOfMedicine(order)}, contains ${inOrder.length === 1 ? 'it' : 'them'}.`,
      `The record says ${listed(hits.map((a) => `${nameIn(a.code)}, ${howSure(a)}${stillThere(a)}`))}.`,
      ...(others.length > 0
        ? [`${one ? 'It also names' : 'They also name'} ${listed(others)}, not in this order.`]
        : []),
    ].join(' '),
    orderId: order.id,
  };
}

function decide({ orders, records }: Asked): readonly Advice[] {
  const wanted = orders.filter((r) => r.resourceType === 'MedicationRequest').filter(isOrder);
  const allergies = records
    .filter((r) => r.resourceType === 'AllergyIntolerance')
    .filter((a) => !ruledOut(a) && !saysNone(a));
  // Without anything to compare, the answer is certain, and nothing needs to be said.
  if (wanted.length === 0 || allergies.length === 0) return [];

  const advice = wanted.flatMap((order) => compare(order, allergies) ?? []);
  const unknown = [
    ...wanted
      .filter((m) => !ingredientsIn(m.medicationCodeableConcept))
      .map((m) => `the order ${nameOfMedicine(m)}`),
    ...allergies
      .filter((a) => !ingredientsIn(a.code))
      .map((a) => `the ${kindOf(a)} ${nameIn(a.code)}`),
  ];
  if (unknown.length === 0) return advice;
  return [...advice, notChecked(capital(listed(unknown)), 'they go together')];
}

export const recordedAllergy: Rule = {
  id: 'recorded-allergy',
  hook: 'order-sign',
  title: 'Recorded allergy',
  description:
    'Says so when an allergy or intolerance record names an ingredient of the order and isn’t ruled out. An example, not medical guidance.',
  needs: {
    key: 'allergies',
    query: 'AllergyIntolerance?patient={{context.patientId}}',
    called: 'allergies',
    kind: 'AllergyIntolerance',
  },
  reasons: {
    'took-it-since': 'The patient has had it since, without trouble',
    'record-wrong': 'The record is wrong or out of date',
    'benefit-greater': 'I know about it, and the benefit is greater',
    other: 'Something else',
  },
  decide,
};
