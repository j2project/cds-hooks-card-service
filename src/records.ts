import { PRODUCTS } from './data/products';
import type { Allergy, Chart, Medicine, Test } from './data/types';

/** The record system’s side: its charts as FHIR R4, and its answers to the questions a service asks. */

const TERMS = 'http://terminology.hl7.org/CodeSystem';
const LOINC = 'http://loinc.org';
const person = (chart: Chart) => ({ reference: `Patient/${chart.id}` });

export const nameOf = (product: string): string => PRODUCTS[product]?.name ?? product;

export interface Order {
  readonly id: string;
  readonly product: string;
}

/** An order that isn’t signed yet, or a medicine on the active list. */
export function medicineRecord(chart: Chart, m: Order | Medicine, status: 'draft' | 'active') {
  const product = PRODUCTS[m.product];
  return {
    resourceType: 'MedicationRequest',
    id: m.id,
    status,
    intent: 'order',
    subject: person(chart),
    ...('ordered' in m ? { authoredOn: m.ordered } : {}),
    medicationCodeableConcept: {
      ...(product?.code ? { coding: [product.code] } : {}),
      text: nameOf(m.product),
    },
  };
}

const allergyRecord = (chart: Chart, a: Allergy) => ({
  resourceType: 'AllergyIntolerance',
  id: a.id,
  type: 'allergy',
  clinicalStatus: {
    coding: [{ system: `${TERMS}/allergyintolerance-clinical`, code: 'active' }],
  },
  verificationStatus: {
    coding: [{ system: `${TERMS}/allergyintolerance-verification`, code: a.verification }],
  },
  code: { coding: [a.code], text: a.name },
  patient: person(chart),
});

const testRecord = (chart: Chart, t: Test) => ({
  resourceType: 'Observation',
  id: t.id,
  status: t.status,
  code: { coding: [{ system: LOINC, code: '2160-0' }], text: 'Creatinine in blood' },
  subject: person(chart),
  effectiveDateTime: t.on,
  valueQuantity: { value: t.value, unit: 'mg/dL' },
});

const bundle = (records: readonly object[]) => ({
  resourceType: 'Bundle',
  type: 'collection',
  entry: records.map((resource) => ({ resource })),
});
export type Bundle = ReturnType<typeof bundle>;

export const draft = (chart: Chart, order: Order): Bundle =>
  bundle([medicineRecord(chart, order, 'draft')]);

/**
 * Looks up what a service asked for, such as “MedicationRequest?patient={{context.patientId}}&status=active”.
 * Null means “looked, nothing there”. Undefined means that this record system can’t answer the question.
 */
export function look(chart: Chart, question: string): Bundle | null | undefined {
  const [kind = '', rest = ''] = question.split('?');
  const asked = new URLSearchParams(rest.replace('{{context.patientId}}', chart.id));
  if (asked.get('patient') !== chart.id) return undefined;
  const found = {
    MedicationRequest: () =>
      asked.get('status') === 'active'
        ? chart.medicines.map((m) => medicineRecord(chart, m, 'active'))
        : undefined,
    AllergyIntolerance: () => chart.allergies.map((a) => allergyRecord(chart, a)),
    Observation: () =>
      asked.get('code') === `${LOINC}|2160-0`
        ? chart.tests.map((t) => testRecord(chart, t))
        : undefined,
  };
  if (kind !== 'MedicationRequest' && kind !== 'AllergyIntolerance' && kind !== 'Observation')
    return undefined;
  const records = found[kind]();
  if (records === undefined) return undefined;
  return records.length === 0 ? null : bundle(records);
}
