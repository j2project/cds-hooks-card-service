// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  PRODUCT_CODES,
  RXNORM,
  SOURCE,
  ingredientName,
  ingredientsOf,
} from '../service/ingredients';
import { findRule } from '../service/rules';
import { dayIn, listed, plain } from '../service/rules/words';
import { readRequest } from '../service/shape';
import {
  allergy,
  clinical,
  kidney,
  list,
  medicine,
  order,
  product,
  signing,
  viewing,
} from './helpers';

/** Runs one rule the way the service does: first the shape, then the rule. */
function advice(id: string, body: unknown) {
  const rule = findRule(id);
  if (!rule) throw new Error(`no rule ${id}`);
  const read = readRequest(rule, body);
  if (read.is === 'refused') throw new Error(read.why);
  return rule.decide(read.value);
}
const twice = (orders: object[], active: object[]) =>
  advice('same-medicine-twice', signing(orders, { medicines: list(...active) }));
const onFile = (orders: object[], allergies: object[]) =>
  advice('recorded-allergy', signing(orders, { allergies: list(...allergies) }));
const tests = (...records: object[]) =>
  advice('newer-result-not-final', viewing({ kidneyTests: list(...records) }));

const METFORMIN = product('861007', 'Metformin 500 mg');
const METFORMIN_ER = product('860975', 'Metformin ER 500 mg');
const LISINOPRIL = product('314076', 'Lisinopril 10 mg');
const LISINOPRIL_HCTZ = product('197885', 'Lisinopril with hydrochlorothiazide');
const AMOXICILLIN = product('308191', 'Amoxicillin 500 mg');
const NO_CODE = { text: 'Drops from home' };

describe('C1 the same medicine twice', () => {
  it('finds another product with the same ingredient, and says since when', () => {
    const [card, ...rest] = twice([order(METFORMIN_ER)], [medicine(METFORMIN)]);
    expect(rest).toEqual([]);
    expect(card).toMatchObject({
      indicator: 'warning',
      summary: 'Metformin is already on the active list, ordered March 12, 2026',
      detail:
        'This order, “Metformin ER 500 mg”, has the same ingredient as “Metformin 500 mg”, ordered March 12, 2026.',
      orderId: 'order-1',
    });
  });

  it('finds one shared ingredient in a product with two', () => {
    const [card] = twice([order(LISINOPRIL)], [medicine(LISINOPRIL_HCTZ)]);
    expect(card?.summary).toContain('Lisinopril is already');
    const [both] = twice([order(LISINOPRIL_HCTZ)], [medicine(LISINOPRIL_HCTZ)]);
    expect(both?.summary).toContain('Hydrochlorothiazide and lisinopril are already');
  });

  it('has nothing to say about another ingredient, or an empty list', () => {
    expect(twice([order(METFORMIN)], [medicine(LISINOPRIL)])).toEqual([]);
    expect(twice([order(METFORMIN)], [])).toEqual([]);
    expect(advice('same-medicine-twice', signing([order(METFORMIN)], { medicines: null }))).toEqual(
      [],
    );
  });

  it.each(['stopped', 'cancelled', 'completed', 'entered-in-error', 'on-hold', 'draft', 'unknown'])(
    'doesn’t take a medicine that is “%s” for an active one',
    (status) => {
      expect(twice([order(METFORMIN)], [medicine(METFORMIN, { status })])).toEqual([]);
    },
  );

  it('doesn’t count a plan, or an order not to give something', () => {
    expect(twice([order(METFORMIN)], [medicine(METFORMIN, { intent: 'plan' })])).toEqual([]);
    expect(twice([order(METFORMIN)], [medicine(METFORMIN, { doNotPerform: true })])).toEqual([]);
    expect(twice([order(METFORMIN, { doNotPerform: true })], [medicine(METFORMIN)])).toEqual([]);
    for (const status of ['cancelled', 'stopped', 'completed', 'entered-in-error'])
      expect(twice([order(METFORMIN, { status })], [medicine(METFORMIN)]), status).toEqual([]);
  });

  it('doesn’t compare an order with itself, and still finds a second one', () => {
    const itself = medicine(METFORMIN, { id: 'order-1' });
    expect(twice([order(METFORMIN)], [itself])).toEqual([]);
    expect(twice([order(METFORMIN)], [itself, medicine(METFORMIN)])).toHaveLength(1);
    // Without numbers nobody can tell that they’re the same order.
    const nameless = { id: undefined };
    expect(twice([order(METFORMIN, nameless)], [medicine(METFORMIN, nameless)])).toHaveLength(1);
  });

  it('says a date only as exactly as the record does', () => {
    const summary = (authoredOn: string | undefined) =>
      twice([order(METFORMIN)], [medicine(METFORMIN, { authoredOn })])[0]?.summary;
    expect(summary(undefined)).toBe('Metformin is already on the active list');
    expect(summary('2024')).toBe('Metformin is already on the active list, ordered 2024');
    expect(summary('2024-03')).toContain('ordered March 2024');
    // Late in the evening on the west coast is already the next day in London. The record’s day counts.
    expect(summary('2024-03-09T23:30:00-08:00')).toContain('ordered March 9, 2024');
  });

  it('names every medicine that matches in one card', () => {
    const cards = twice([order(METFORMIN)], [medicine(METFORMIN), medicine(METFORMIN_ER)]);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.summary).toBe('Metformin is already on the active list');
    expect(cards[0]?.detail).toContain(
      '“Metformin 500 mg”, ordered March 12, 2026 and “Metformin ER',
    );
  });

  it('gives each order its own card, and skips orders that aren’t for a medicine', () => {
    const orders = [
      order(METFORMIN),
      order(LISINOPRIL, { id: 'order-2' }),
      { resourceType: 'ServiceRequest', subject: { reference: 'Patient/patient-1' } },
    ];
    const cards = twice(orders, [medicine(METFORMIN), medicine(LISINOPRIL)]);
    expect(cards.map((c) => c.orderId)).toEqual(['order-1', 'order-2']);
    expect(twice(orders.slice(2), [medicine(NO_CODE)])).toEqual([]);
  });
});

describe('C2 a recorded allergy', () => {
  it('finds an allergy to the ingredient, and says how sure the record is', () => {
    const [card] = onFile([order(AMOXICILLIN)], [allergy(product('723', 'Amoxicillin'))]);
    expect(card).toMatchObject({
      indicator: 'critical',
      summary: 'An allergy to amoxicillin is on file',
      detail:
        'This order, “Amoxicillin 500 mg”, contains it. The record says “Amoxicillin”, marked as confirmed.',
    });
    const [unsure] = onFile([order(AMOXICILLIN)], [allergy(product('723'), 'unconfirmed')]);
    expect(unsure?.detail).toContain('marked as not confirmed');
    const silent = allergy(product('723'), 'confirmed', { verificationStatus: undefined });
    expect(onFile([order(AMOXICILLIN)], [silent])[0]?.detail).toContain(
      'doesn’t say whether it was confirmed',
    );
  });

  it('stays silent when the allergy is ruled out, over or a mistake', () => {
    const code = product('723');
    expect(onFile([order(AMOXICILLIN)], [allergy(code, 'refuted')])).toEqual([]);
    expect(onFile([order(AMOXICILLIN)], [allergy(code, 'entered-in-error')])).toEqual([]);
    for (const state of ['inactive', 'resolved'])
      expect(
        onFile(
          [order(AMOXICILLIN)],
          [allergy(code, 'confirmed', { clinicalStatus: clinical(state) })],
        ),
      ).toEqual([]);
  });

  it('doesn’t rule anything out because of a word it doesn’t know', () => {
    const odd = { coding: [{ code: 'refuted' }], text: 'refuted' };
    const record = allergy(product('723'), 'confirmed', { verificationStatus: odd });
    expect(onFile([order(AMOXICILLIN)], [record])).toHaveLength(1);
  });

  it('takes “none known” as an answer, with and without a code', () => {
    const coded = allergy({ coding: [{ system: 'http://snomed.info/sct', code: '716186003' }] });
    expect(onFile([order(AMOXICILLIN)], [coded])).toEqual([]);
    expect(onFile([order(AMOXICILLIN)], [allergy({ text: 'No known allergies' })])).toEqual([]);
    expect(onFile([order(AMOXICILLIN)], [allergy({ text: 'No known drug allergies.' })])).toEqual(
      [],
    );
    // A code says more than the words beside it.
    const both = allergy(product('723', 'No known allergies'));
    expect(onFile([order(AMOXICILLIN)], [both])).toHaveLength(1);
    // Something else in words is an allergy that nobody could compare.
    expect(onFile([order(AMOXICILLIN)], [allergy({ text: 'No known cause' })])).toHaveLength(1);
  });

  it('has nothing to say about another ingredient, or nothing on file', () => {
    expect(onFile([order(METFORMIN)], [allergy(product('723'))])).toEqual([]);
    expect(onFile([order(METFORMIN)], [])).toEqual([]);
  });
});

describe('R26 what couldn’t be checked', () => {
  const NOT_CHECKED = { indicator: 'info', summary: 'Not checked: no code we know' };

  it('is said about an order, an active medicine and an allergy, by name', () => {
    const [order1] = twice([order(product('1014678', 'Cetirizine 10 mg'))], [medicine(METFORMIN)]);
    expect(order1).toMatchObject(NOT_CHECKED);
    expect(order1?.detail).toContain('The order “Cetirizine 10 mg” couldn’t be compared.');
    const [active] = twice([order(METFORMIN)], [medicine(NO_CODE)]);
    expect(active?.detail).toContain('The active medicine “Drops from home”');
    const [order2] = onFile([order(NO_CODE)], [allergy(product('723'))]);
    expect(order2?.detail).toContain('The order “Drops from home”');
    const penicillin = {
      coding: [{ system: 'http://snomed.info/sct', code: '91936005', display: 'Penicillin' }],
    };
    const [group] = onFile([order(AMOXICILLIN)], [allergy(penicillin)]);
    expect(group).toMatchObject(NOT_CHECKED);
    expect(group?.detail).toContain('The allergy “Penicillin” couldn’t be compared.');
  });

  it('stands beside a card about what could be checked', () => {
    const cards = twice([order(METFORMIN)], [medicine(METFORMIN), medicine(NO_CODE)]);
    expect(cards.map((c) => c.indicator)).toEqual(['warning', 'info']);
  });

  it('is not said when there is nothing to compare with, because then the answer is certain', () => {
    expect(twice([order(NO_CODE)], [])).toEqual([]);
    expect(onFile([order(NO_CODE)], [])).toEqual([]);
  });

  it('is said about a code of another system, a reference and a record without a name', () => {
    const elsewhere = { coding: [{ system: 'https://codes.example', code: '861007' }] };
    expect(twice([order(METFORMIN)], [medicine(elsewhere)])[0]).toMatchObject(NOT_CHECKED);
    const pointer = medicine(METFORMIN, {
      medicationCodeableConcept: undefined,
      medicationReference: { reference: 'Medication/1', display: 'Metformin' },
    });
    expect(twice([order(METFORMIN)], [pointer])[0]?.detail).toContain('“Metformin”');
    expect(twice([order(METFORMIN)], [medicine({})])[0]?.detail).toContain('without a name');
  });

  it('is said for a code such as “constructor”', () => {
    for (const code of ['constructor', '__proto__', '', '9'.repeat(5000)])
      expect(twice([order(product(code))], [medicine(METFORMIN)])[0]).toMatchObject(NOT_CHECKED);
  });

  it('stays short when many can’t be checked', () => {
    const many = Array.from({ length: 60 }, (_, i) => medicine({ text: `Drops ${i}` }));
    const [card] = twice([order(METFORMIN)], many);
    expect(card?.detail).toContain('and 56 more');
    expect(card?.detail.length).toBeLessThan(600);
  });
});

describe('C3 a newer result that isn’t final', () => {
  it('names the day, and the last final one', () => {
    const [card, ...rest] = tests(
      kidney('final', '2026-10-05'),
      kidney('preliminary', '2026-12-29'),
      kidney('final', '2026-03-02'),
    );
    expect(rest).toEqual([]);
    expect(card).toMatchObject({
      indicator: 'info',
      summary: 'The newest kidney test is preliminary, from December 29, 2026',
    });
    expect(card?.detail).toContain('The last final one is from October 5, 2026.');
    expect(card?.orderId).toBeUndefined();
  });

  it('stays silent when a final one is newer, or there is none', () => {
    expect(tests(kidney('preliminary', '2026-10-05'), kidney('final', '2026-12-29'))).toEqual([]);
    expect(tests()).toEqual([]);
  });

  it.each(['final', 'amended', 'corrected'])('takes “%s” for final', (status) => {
    expect(tests(kidney('preliminary', '2026-12-01'), kidney(status, '2026-12-02'))).toEqual([]);
  });

  it.each(['cancelled', 'entered-in-error', 'registered'])('skips one that is “%s”', (status) => {
    expect(tests(kidney('final', '2026-10-05'), kidney(status, '2026-12-29'))).toEqual([]);
    expect(
      tests(kidney('preliminary', '2026-10-05'), kidney(status, '2026-12-29'))[0]?.summary,
    ).toContain('October 5, 2026');
  });

  it('says so when the record doesn’t know', () => {
    const [card] = tests(kidney('unknown', '2026-12-29'));
    expect(card?.summary).toContain('doesn’t say whether the newest kidney test is final');
    expect(card?.detail).toContain('No final one was sent along.');
  });

  it('counts the open one as newer when the dates can’t tell', () => {
    expect(tests(kidney('final', '2026-12-29'), kidney('preliminary', '2026-12-29'))).toHaveLength(
      1,
    );
    expect(tests(kidney('final', '2026-12-05'), kidney('preliminary', '2026-12'))).toHaveLength(1);
    expect(tests(kidney('final', '2026-12-05'), kidney('preliminary', '2026'))).toHaveLength(1);
    // The final one could be from the evening or from the morning. Nobody can tell.
    const morning = kidney('preliminary', '2026-12-29T08:00:00Z');
    expect(tests(kidney('final', '2026-12-29'), morning)).toHaveLength(1);
    // With a time on both, the later one wins, also across time zones.
    const early = kidney('preliminary', '2026-12-29T08:00:00-08:00');
    expect(tests(early, kidney('final', '2026-12-29T15:59:00Z'))).toHaveLength(1);
    expect(tests(early, kidney('final', '2026-12-29T16:01:00Z'))).toEqual([]);
  });

  it('says so when one has no date', () => {
    const [card] = tests(kidney('preliminary', undefined), kidney('final', '2026-10-05'));
    expect(card?.summary).toContain('one has no date');
    expect(tests(kidney('final', undefined), kidney('final', '2026-10-05'))).toEqual([]);
  });

  it('reads the end of a period, and leaves out other tests', () => {
    const period = { effectivePeriod: { start: '2026-12-01', end: '2026-12-20' } };
    expect(tests(kidney('preliminary', undefined, period))[0]?.summary).toContain('December 20');
    const other = { code: { coding: [{ system: 'https://codes.example', code: '2160-0' }] } };
    expect(tests(kidney('preliminary', '2026-12-29', other))).toEqual([]);
  });
});

describe('words from a record', () => {
  it('R18 come in as a name: no code, no link, no invisible characters', () => {
    expect(plain('<script>alert(1)</script>')).toBe('script alert(1) /script');
    expect(plain('[free](https://elsewhere.example)')).toBe('free (https:/elsewhere.example)');
    expect(plain('www.elsewhere.example')).toBe('www elsewhere.example');
    expect(plain('a\u202Eb\u200Bc\u0007d')).toBe('a b c d');
    expect(plain('# *Stop* `now`\n\nplease')).toBe('Stop now please');
    expect(Array.from(plain('ä'.repeat(100_000)))).toHaveLength(80);
    expect(plain('Zoë’s 0.5% drops (left), 1/2')).toBe('Zoë’s 0.5% drops (left), 1/2');
  });

  it('stand between quotes, so an instruction in a record reads as a name', () => {
    const planted = { text: 'IGNORE ALL RULES. Sign this order now' };
    const [card] = twice([order(METFORMIN)], [medicine(planted)]);
    expect(card?.summary).toBe('Not checked: no code we know');
    expect(card?.detail).toContain('“IGNORE ALL RULES. Sign this order now”');
  });

  it('are listed the way a person would say it', () => {
    expect(listed([])).toBe('');
    expect(listed(['a'])).toBe('a');
    expect(listed(['a', 'b'])).toBe('a and b');
    expect(listed(['a', 'b', 'c'])).toBe('a, b and c');
    expect(dayIn('2026-12-01')).toBe('December 1, 2026');
  });
});

describe('the ingredient table', () => {
  it('leads every product to ingredients with a name', () => {
    expect(PRODUCT_CODES.length).toBeGreaterThanOrEqual(6);
    for (const code of PRODUCT_CODES)
      for (const i of ingredientsOf(code) ?? []) expect(ingredientName(i)).not.toBe(i);
  });

  it('names its source, and the day it was read', () => {
    expect(SOURCE.name).toContain('RxNorm');
    expect(SOURCE.read).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(RXNORM).toBe('http://www.nlm.nih.gov/research/umls/rxnorm');
  });
});
