// @vitest-environment node
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRODUCT_CODES } from '../service/ingredients';
import { countMadeUpOrders, countOrders } from '../src/count';
import { FIGURES } from '../src/data/figures';
import { ORDERS } from '../src/data/orders';
import { PATIENTS } from '../src/data/patients';
import { PRODUCTS } from '../src/data/products';
import { look } from '../src/records';
import { openTab } from '../src/tab';
import { ADDRESS, EXAMPLES, post, service, signature } from './helpers';

const figures = await countMadeUpOrders();

describe('the made-up data', () => {
  it('is six patients and 200 orders, and still what the script makes', () => {
    expect(PATIENTS).toHaveLength(6);
    expect(ORDERS).toHaveLength(200);
    expect(new Set(ORDERS.map(([id]) => id)).size).toBe(200);
    const script = path.join(import.meta.dirname, '../scripts/make-data.mjs');
    expect(execFileSync(process.execPath, [script, '--check'], { encoding: 'utf8' })).not.toContain(
      'CHANGED',
    );
  });

  it('has a code outside the ingredient table, and two products of one ingredient', () => {
    const codes = Object.values(PRODUCTS).flatMap((p) => p.code?.code ?? []);
    expect(codes.filter((c) => !PRODUCT_CODES.includes(c))).toEqual(['1014678']);
    expect(codes).toEqual(expect.arrayContaining(['860975', '861007']));
  });

  it('is sent as null when nothing is on file, and not at all when the question isn’t known', () => {
    const nothing = PATIENTS.find((p) => p.id === 'noor-s');
    if (!nothing) throw new Error('no chart');
    const ask = (q: string) => look(nothing, q);
    expect(ask('AllergyIntolerance?patient={{context.patientId}}')).toBeNull();
    expect(ask('MedicationRequest?patient={{context.patientId}}&status=active')).toBeNull();
    expect(ask('MedicationRequest?patient={{context.patientId}}')).toBeUndefined();
    expect(ask('Observation?patient={{context.patientId}}&code=1')).toBeUndefined();
    expect(ask('Condition?patient={{context.patientId}}')).toBeUndefined();
    expect(ask('AllergyIntolerance?patient=somebody-else')).toBeUndefined();
  });
});

describe('the count', () => {
  /**
   * By hand, and without the service: this reads the names of the products, where the service reads codes.
   * “Lisinopril 10 mg with hydrochlorothiazide 12.5 mg” holds lisinopril and hydrochlorothiazide.
   */
  const words = (product: string) =>
    (PRODUCTS[product]?.name ?? '')
      .toLowerCase()
      .split(' with ')
      .map((part) => part.split(' ')[0] ?? '');
  const share = (a: readonly string[], b: readonly string[]) => a.some((w) => b.includes(w));
  const known = (product: string) => product !== 'cetirizine-10' && product !== 'sleep-drops';

  const byHand = { twice: 0, twiceUnknown: 0, allergy: 0, allergyUnknown: 0, back: 0, kept: 0 };
  for (const [, patient, product, dice] of ORDERS) {
    const chart = PATIENTS.find((p) => p.id === patient);
    if (!chart) throw new Error('no chart');
    const active = chart.medicines.map((m) => m.product);
    const allergies = chart.allergies.filter(
      (a) => a.verification !== 'refuted' && a.name !== 'No known allergies',
    );
    const twice = active.some((m) => share(words(m), words(product)));
    const allergy = allergies.some((a) => share([a.name.toLowerCase()], words(product)));
    if (twice) byHand.twice += 1;
    if (allergy) byHand.allergy += 1;
    if (active.length > 0 && ![product, ...active].every(known)) byHand.twiceUnknown += 1;
    if (allergies.length > 0 && (!known(product) || allergies.some((a) => a.name === 'Penicillin')))
      byHand.allergyUnknown += 1;
    const answered = Number(twice) + Number(allergy);
    if (dice < 34) byHand.back += answered;
    else if (dice < 84) byHand.kept += answered;
  }

  it('R20 is the same as a count by hand, rule by rule', () => {
    const [twice, allergy] = figures.rules;
    expect(twice).toMatchObject({ advice: byHand.twice, notChecked: byHand.twiceUnknown });
    expect(allergy).toMatchObject({ advice: byHand.allergy, notChecked: byHand.allergyUnknown });
    const all = byHand.twice + byHand.twiceUnknown + byHand.allergy + byHand.allergyUnknown;
    expect(figures.cards).toBe(all);
    expect(figures.for100).toBe(Math.round(all / 2));
    // Each rule has something to count, or this test would say little.
    expect(Math.min(byHand.twice, byHand.allergy, byHand.twiceUnknown)).toBeGreaterThan(4);
  });

  it('R20 is on the page exactly as the service gives it today', () => {
    expect(FIGURES).toEqual(figures);
  });

  it('R20 says how often each rule was turned down, taken up and left without an answer', () => {
    const sum = (key: 'kept' | 'takenBack' | 'ignored') =>
      figures.rules.reduce((n, r) => n + r[key], 0);
    expect(sum('kept')).toBe(byHand.kept);
    expect(sum('takenBack')).toBe(byHand.back);
    for (const r of figures.rules) {
      expect(r.kept + r.takenBack + r.ignored).toBe(r.advice);
      expect(r.reason?.text).toMatch(/^[A-Z].+ .+/);
      expect(r.reason?.times).toBeLessThanOrEqual(r.kept);
    }
  });

  it('R20 stops with an error instead of a wrong number when a check doesn’t answer', async () => {
    const tab = await openTab();
    const broken = { ...tab, counts: tab.service.counts, send: () => Promise.reject(new Error()) };
    await expect(countOrders(ORDERS, PATIENTS, broken)).rejects.toThrow('No answer for order-');
  });
});

describe('the log', () => {
  it('R19 has five fixed fields and nothing from a record, whatever was asked', async () => {
    const s = service();
    for (const x of EXAMPLES)
      for (const body of [x.full(), x.empty(), x.bare(), '{', { hook: 'Secret Person' }])
        await post(s, x.id, body);
    await post(s, 'recorded-allergy/feedback', { feedback: [{ card: 'Secret Person' }] });
    // Somebody’s name in an address must not reach the log either.
    await post(s, 'Secret-Person', {});
    expect(s.lines).toHaveLength(EXAMPLES.length * 5 + 2);
    const fields = /^time=\d{4}-\d\d-\d\dT[\d:.]+Z service=[a-z/-]+ cards=\d+ ms=\d+ status=\d{3}$/;
    for (const line of s.lines) expect(line).toMatch(fields);
    expect(s.lines.join('\n')).not.toMatch(/secret|patient-1|order-1/i);
    expect(s.lines[0]).toContain('service=same-medicine-twice cards=1 ');
    expect(s.lines.at(-1)).toContain('service=unknown cards=0 ');
  });

  it('R19 holds no piece of patient data after 200 orders and six charts', async () => {
    const lines: string[] = [];
    const log = (line: string) => lines.push(line);
    const tab = await openTab(log);
    await countOrders(ORDERS, PATIENTS, { ...tab, counts: tab.service.counts });
    for (const chart of PATIENTS)
      for (const x of tab.client.for('patient-view'))
        await tab.client.askOne(
          x,
          { hook: 'patient-view', chart, order: null },
          crypto.randomUUID(),
          tab.send,
        );
    expect(lines.length).toBeGreaterThan(400);
    // Every text and number of six letters or more that stands in a chart, an order or the list of products.
    const texts = (x: unknown): string[] =>
      typeof x === 'object' && x !== null ? Object.values(x).flatMap(texts) : [String(x)];
    const pieces = new Set(
      texts([PATIENTS, ORDERS, PRODUCTS])
        .flatMap((t) => [t, ...t.split(/[ ,]+/)])
        .filter((t) => t.length >= 6 || /^[A-Z][a-z]{3,}$/.test(t))
        // The name of the service “recorded-allergy” is in the log, and that is right.
        .filter((t) => t !== 'allergy' && t !== 'allergies'),
    );
    expect(pieces.size).toBeGreaterThan(250);
    const log1 = lines.join('\n');
    for (const piece of pieces) expect(log1.includes(piece), piece).toBe(false);
  });
});

describe('the time', () => {
  // The time of the service only. A busy neighbor on the same computer isn’t our slowness, so it may try three times.
  it.each(EXAMPLES)(
    'R13 $id answers 95 of 100 requests within 100 ms',
    { timeout: 60_000, retry: 2 },
    async (x) => {
      const s = service();
      const times: number[] = [];
      for (let i = 0; i < 500; i++) {
        const request = new Request(`${ADDRESS}/cds-services/${x.id}`, {
          method: 'POST',
          headers: { authorization: `Bearer ${await signature(x.id)}` },
          body: JSON.stringify(x.full()),
        });
        const start = performance.now();
        const response = await s.answer(request);
        times.push(performance.now() - start);
        expect(response.status).toBe(200);
      }
      times.sort((a, b) => a - b);
      const p95 = times[474] ?? Infinity;
      console.info(
        `${x.id}: 95 of 100 within ${p95.toFixed(1)} ms, half within ${(times[249] ?? 0).toFixed(1)} ms`,
      );
      expect(p95).toBeLessThan(100);
    },
  );
});
