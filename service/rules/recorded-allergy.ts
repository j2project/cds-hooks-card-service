import { ingredientName } from '../ingredients';
import type { Allergy, Asked, Concept, Medicine } from '../shape';
import { notChecked } from './card';
import type { Advice, Rule } from './card';
import { capital, ingredientsIn, isOrder, listed, nameIn, nameOfMedicine } from './words';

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

function howSure(a: Allergy): string {
  if (has(a.verificationStatus, VERIFICATION, ['confirmed'])) return 'marked as confirmed';
  if (has(a.verificationStatus, VERIFICATION, ['unconfirmed'])) return 'marked as not confirmed';
  return 'and doesn’t say whether it was confirmed';
}

function compare(order: Medicine, allergies: readonly Allergy[]): Advice | null {
  const mine = ingredientsIn(order.medicationCodeableConcept) ?? [];
  const hits = allergies
    .map((record) => ({
      record,
      shared: (ingredientsIn(record.code) ?? []).filter((i) => mine.includes(i)),
    }))
    .filter((a) => a.shared.length > 0);
  if (hits.length === 0) return null;
  const names = [...new Set(hits.flatMap((h) => h.shared))].map(ingredientName);
  return {
    indicator: 'critical',
    summary: `An allergy to ${listed(names)} is on file`,
    detail: `This order, ${nameOfMedicine(order)}, contains it. The record says ${listed(hits.map((h) => `${nameIn(h.record.code)}, ${howSure(h.record)}`))}.`,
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
    ...allergies.filter((a) => !ingredientsIn(a.code)).map((a) => `the allergy ${nameIn(a.code)}`),
  ];
  if (unknown.length === 0) return advice;
  return [
    ...advice,
    notChecked(capital(listed(unknown)), 'Please look yourself whether they go together.'),
  ];
}

export const recordedAllergy: Rule = {
  id: 'recorded-allergy',
  hook: 'order-sign',
  title: 'Recorded allergy',
  description:
    'Says so when an allergy to an ingredient of the order is on file and not ruled out. An example, not medical guidance.',
  needs: {
    key: 'allergies',
    query: 'AllergyIntolerance?patient={{context.patientId}}',
    called: 'allergies',
    kind: 'AllergyIntolerance',
  },
  reasons: {
    'took-it-since': 'The patient has had it since, without trouble',
    'record-wrong': 'The allergy record is wrong or out of date',
    'benefit-greater': 'I know about it, and the benefit is greater',
    other: 'Something else',
  },
  decide,
};
