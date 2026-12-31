import { ingredientName } from '../ingredients';
import type { Asked, FhirRecord, Medicine } from '../shape';
import { notChecked } from './card';
import type { Advice, Rule } from './card';
import { capital, dayIn, ingredientsIn, isOrder, listed, nameOfMedicine } from './words';

const medicines = (list: readonly FhirRecord[]) =>
  list.filter((r) => r.resourceType === 'MedicationRequest').filter(isOrder);

const onFile = (m: Medicine) =>
  `${nameOfMedicine(m)}${m.authoredOn ? `, ordered ${dayIn(m.authoredOn)}` : ''}`;

function compare(order: Medicine, active: readonly Medicine[]): Advice | null {
  const mine = ingredientsIn(order.medicationCodeableConcept) ?? [];
  const others = active
    .map((record) => ({
      record,
      shared: (ingredientsIn(record.medicationCodeableConcept) ?? []).filter((i) =>
        mine.includes(i),
      ),
    }))
    .filter((a) => a.shared.length > 0);
  const [first] = others;
  if (!first) return null;
  const names = [...new Set(others.flatMap((o) => o.shared))].map(ingredientName);
  const day = others.length === 1 ? first.record.authoredOn : undefined;
  return {
    indicator: 'warning',
    summary: `${capital(listed(names))} ${names.length > 1 ? 'are' : 'is'} already on the active list${day ? `, ordered ${dayIn(day)}` : ''}`,
    detail: `This order, ${nameOfMedicine(order)}, has the same ingredient as ${listed(others.map((o) => onFile(o.record)))}.`,
    orderId: order.id,
  };
}

function decide({ orders, records }: Asked): readonly Advice[] {
  const wanted = medicines(orders);
  // An order that is signed again isn’t a second one.
  const again = new Set(wanted.flatMap((m) => m.id ?? []));
  const active = medicines(records)
    .filter((m) => m.status === 'active')
    .filter((m) => m.id === undefined || !again.has(m.id));
  // Without anything to compare, the answer is certain, and nothing needs to be said.
  if (wanted.length === 0 || active.length === 0) return [];

  const advice = wanted.flatMap((order) => compare(order, active) ?? []);
  const noCode = (m: Medicine) => !ingredientsIn(m.medicationCodeableConcept);
  const unknown = [
    ...wanted.filter(noCode).map((m) => `the order ${nameOfMedicine(m)}`),
    ...active.filter(noCode).map((m) => `the active medicine ${nameOfMedicine(m)}`),
  ];
  if (unknown.length === 0) return advice;
  return [
    ...advice,
    notChecked(capital(listed(unknown)), 'Please look yourself whether something is there twice.'),
  ];
}

export const sameMedicineTwice: Rule = {
  id: 'same-medicine-twice',
  hook: 'order-sign',
  title: 'Same medicine twice',
  description:
    'Says so when an order has the same ingredient as a medicine on the active list. An example, not medical guidance.',
  needs: {
    key: 'medicines',
    query: 'MedicationRequest?patient={{context.patientId}}&status=active',
    called: 'active medicines',
    kind: 'MedicationRequest',
  },
  reasons: {
    'changing-dose': 'I’m changing the dose',
    'replaces-it': 'It replaces the one on file',
    'both-meant': 'Both are meant',
    other: 'Something else',
  },
  decide,
};
