import { ingredientName } from '../ingredients';
import type { Asked, FhirRecord, Medicine } from '../shape';
import { notChecked } from './card';
import type { Advice, Rule } from './card';
import {
  asItStands,
  capital,
  dayIn,
  ingredientsIn,
  isOrder,
  listed,
  nameOfMedicine,
} from './words';

const medicines = (list: readonly FhirRecord[]) =>
  list.filter((r) => r.resourceType === 'MedicationRequest').filter(isOrder);

/** These say plainly that the medicine isn’t on the active list. Any other word but “active” is unclear. */
const NOT_ACTIVE: readonly string[] = ['on-hold', 'draft'];
const isUnclear = (m: Medicine) => m.status !== 'active' && !NOT_ACTIVE.includes(m.status);

const ingredients = (m: Medicine) => ingredientsIn(m.medicationCodeableConcept) ?? [];
const noCode = (m: Medicine) => ingredients(m).length === 0;
const share = (a: Medicine, b: Medicine) => ingredients(a).some((i) => ingredients(b).includes(i));

const onFile = (m: Medicine) =>
  `${nameOfMedicine(m)}${m.authoredOn ? `, ordered ${dayIn(m.authoredOn)}` : ''}`;

function compare(order: Medicine, active: readonly Medicine[]): Advice | null {
  const mine = ingredients(order);
  const others = active
    .map((record) => ({ record, shared: ingredients(record).filter((i) => mine.includes(i)) }))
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

const unclear = (m: Medicine) =>
  `the medicine ${nameOfMedicine(m)}, with the status ${asItStands(m.status)},`;
/** The same ingredient, but nobody can tell whether it’s still active. */
function unclearStatus(same: readonly Medicine[], orders: number): Advice {
  const one = same.length === 1;
  return {
    indicator: 'info',
    summary: 'Not checked: no clear status',
    detail: `${capital(listed(same.map(unclear)))} ${one ? 'has' : 'have'} the same ingredient as ${orders === 1 ? 'this order' : 'an order here'}. Please look yourself whether ${one ? 'it’s' : 'they’re'} still active.`,
  };
}

function decide({ orders, records }: Asked): readonly Advice[] {
  const wanted = medicines(orders);
  // Signed again, changed or stopped with this same signature: what is on file now isn’t a second one.
  const changed = new Set(
    orders.flatMap((r) => (r.resourceType === 'MedicationRequest' ? (r.id ?? []) : [])),
  );
  const others = medicines(records).filter((m) => m.id === undefined || !changed.has(m.id));
  const active = others.filter((m) => m.status === 'active');
  const strange = others.filter(isUnclear);
  // Without anything to compare, the answer is certain, and nothing needs to be said.
  if (wanted.length === 0 || active.length + strange.length === 0) return [];

  const unknown = [
    ...wanted.filter(noCode).map((m) => `the order ${nameOfMedicine(m)}`),
    ...active.filter(noCode).map((m) => `the active medicine ${nameOfMedicine(m)}`),
    ...strange.filter(noCode).map(unclear),
  ];
  const same = strange.filter((m) => wanted.some((order) => share(order, m)));
  return [
    ...wanted.flatMap((order) => compare(order, active) ?? []),
    ...(unknown.length > 0
      ? [notChecked(capital(listed(unknown)), 'something is there twice')]
      : []),
    ...(same.length > 0 ? [unclearStatus(same, wanted.length)] : []),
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
