// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Card } from '../service/rules';
import {
  ADDRESS,
  EXAMPLES,
  allergy,
  kidney,
  list,
  medicine,
  order,
  post,
  product,
  service,
  signing,
  viewing,
} from './helpers';

const cardsOf = async (r: Response) => ((await r.json()) as { cards: Card[] }).cards;
const messageOf = async (r: Response) => ((await r.json()) as { message: string }).message;
const get = (path: string, init?: RequestInit) => new Request(`${ADDRESS}${path}`, init);

describe('the list of services', () => {
  it('R1 names each service with id, hook, title, description and prefetch', async () => {
    const response = await service().answer(get('/cds-services'));
    expect(response.status).toBe(200);
    const { services } = (await response.json()) as { services: Record<string, unknown>[] };
    expect(services.map((s) => [s.id, s.hook])).toEqual([
      ['same-medicine-twice', 'order-sign'],
      ['recorded-allergy', 'order-sign'],
      ['newer-result-not-final', 'patient-view'],
    ]);
    for (const s of services) {
      expect(s.title).toEqual(expect.any(String));
      expect(s.description).toEqual(expect.any(String));
      expect(Object.values(s.prefetch as object).join()).toContain('patient={{context.patientId}}');
      expect(Object.keys(s)).toHaveLength(5);
    }
  });

  it('answers 404 and 405 where there is nothing to ask', async () => {
    const { answer } = service();
    const status = async (path: string, init?: RequestInit) =>
      (await answer(get(path, init))).status;
    expect(await status('/cds-services/constructor')).toBe(404);
    expect(await status('/cds-services/recorded-allergy/feedback/more')).toBe(404);
    expect(await status('/cds-services/recorded-allergy/more')).toBe(404);
    expect(await status('/elsewhere')).toBe(404);
    expect(await status('/cds-services', { method: 'POST', body: '{}' })).toBe(405);
    expect(await status('/cds-services/recorded-allergy')).toBe(405);
  });
});

describe('a request', () => {
  it.each(EXAMPLES)('R2 $id answers 200 with cards, and with an empty list', async (x) => {
    const s = service();
    const full = await post(s, x.id, x.full());
    expect(full.status).toBe(200);
    expect(await cardsOf(full)).toHaveLength(1);
    const empty = await post(s, x.id, x.empty());
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ cards: [] });
  });

  it.each(EXAMPLES)('R7 $id answers 412 without the entry, and goes on with null', async (x) => {
    const s = service();
    const bare = await post(s, x.id, x.bare());
    expect(bare.status).toBe(412);
    expect(await messageOf(bare)).toMatch(/^The entry for .+ wasn’t sent\.$/);
    // No prefetch at all is the same as an entry that is missing.
    const none: Record<string, unknown> = { ...x.bare() };
    delete none.prefetch;
    expect((await post(s, x.id, none)).status).toBe(412);
    expect((await post(s, x.id, x.empty())).status).toBe(200);
    // The public test page of the standard sends an empty search result, and neither of the two.
    const search = {
      resourceType: 'Bundle',
      type: 'searchset',
      total: 0,
      link: [{ relation: 'self' }],
    };
    const found = await post(s, x.id, { ...x.bare(), prefetch: { [x.key]: search } });
    expect(found.status).toBe(200);
    expect(await found.json()).toEqual({ cards: [] });
  });

  it.each(EXAMPLES)('R7 $id answers 412 for an error or half a list', async ({ id, key, bare }) => {
    const failure = { resourceType: 'OperationOutcome', issue: [] };
    const page = { ...list(), link: [{ relation: 'next', url: 'https://records.example/2' }] };
    for (const [entry, why] of [
      [failure, 'holds an error'],
      [list(failure), 'holds an error'],
      [page, 'only the first page'],
    ] as const) {
      const response = await post(service(), id, { ...bare(), prefetch: { [key]: entry } });
      expect(response.status).toBe(412);
      expect(await messageOf(response)).toContain(why);
    }
  });

  it('R6 answers 400 with one sentence that names the place, and never what stood there', async () => {
    const { full } = EXAMPLES[0];
    const right = full();
    const bad: [unknown, string][] = [
      ['{"hook":', 'isn’t JSON'],
      ['null', 'wrong form'],
      ['[]', 'wrong form'],
      [{ ...right, hook: 'order-select' }, '“hook”'],
      [{ ...right, hookInstance: '1' }, '“hookInstance”'],
      [{ ...right, context: undefined }, '“context”'],
      [{ ...right, context: { ...right.context, userId: '' } }, '“context.userId”'],
      [{ ...right, context: { ...right.context, patientId: 'a/b' } }, '“context.patientId”'],
      [{ ...right, context: { ...right.context, draftOrders: [] } }, '“context.draftOrders”'],
      [{ ...right, prefetch: { medicines: 'Secret Person' } }, '“prefetch.medicines”'],
      [{ ...right, prefetch: { medicines: { resourceType: 'Patient' } } }, '“prefetch.medicines'],
      [viewing({ kidneyTests: null }), 'answers “order-sign” only'],
    ];
    for (const [body, words] of bad) {
      const response = await post(service(), 'same-medicine-twice', body);
      expect(response.status, words).toBe(400);
      const message = await messageOf(response);
      expect(message).toContain(words);
      expect(message).not.toContain('Secret Person');
      expect(message.match(/[.]$/g)).toHaveLength(1);
    }
  });

  it('R6 refuses a damaged record, and never lets it pass as something else', async () => {
    const damaged: [string, object][] = [
      ['a medicine without a status', medicine(product('861007'), { status: undefined })],
      ['a medicine with a list as its code', medicine([product('861007')])],
      ['an odd date', medicine(product('861007'), { authoredOn: '12/03/2026' })],
      ['a month that doesn’t exist', medicine(product('861007'), { authoredOn: '2026-13-01' })],
    ];
    for (const [what, record] of damaged) {
      const body = signing([order(product('860975'))], { medicines: list(record) });
      expect((await post(service(), 'same-medicine-twice', body)).status, what).toBe(400);
    }
    // An entry with an address and no record would be a medicine that nobody looked at.
    const hollow = { resourceType: 'Bundle', entry: [{ fullUrl: 'urn:uuid:1' }] };
    const body = signing([order(product('860975'))], { medicines: hollow });
    expect((await post(service(), 'same-medicine-twice', body)).status).toBe(400);
  });

  it('R6 refuses a list of another kind of record, which would look like “nothing found”', async () => {
    const body = signing([order(product('308191'))], { allergies: list(medicine(product('723'))) });
    const response = await post(service(), 'recorded-allergy', body);
    expect(response.status).toBe(400);
    expect(await messageOf(response)).toContain('another kind of record');
  });

  it('R8 refuses records and orders of another patient', async () => {
    const other = { subject: { reference: 'Patient/patient-2' } };
    const mixed: [string, string, object][] = [
      [
        'an order',
        'same-medicine-twice',
        signing([order(product('860975'), other)], { medicines: null }),
      ],
      [
        'an order of another kind',
        'same-medicine-twice',
        signing([order(product('860975')), { resourceType: 'ServiceRequest', ...other }], {
          medicines: null,
        }),
      ],
      [
        'a medicine',
        'same-medicine-twice',
        signing([order(product('860975'))], {
          medicines: list(medicine(product('861007')), medicine(product('861007'), other)),
        }),
      ],
      [
        'an allergy',
        'recorded-allergy',
        signing([order(product('308191'))], {
          allergies: list(
            allergy(product('723'), 'confirmed', { patient: { reference: 'Patient/patient-12' } }),
          ),
        }),
      ],
      [
        'a test',
        'newer-result-not-final',
        viewing({ kidneyTests: list(kidney('preliminary', '2026-12-29', other)) }),
      ],
      [
        'a record about a group',
        'newer-result-not-final',
        viewing({
          kidneyTests: list(
            kidney('preliminary', '2026-12-29', { subject: { reference: 'Group/patient-1' } }),
          ),
        }),
      ],
    ];
    for (const [what, id, body] of mixed) {
      const response = await post(service(), id, body);
      expect(response.status, what).toBe(400);
      expect(await messageOf(response)).toContain('belongs to another patient');
    }
  });

  it('R8 knows the same patient by a full address too', async () => {
    const far = {
      subject: { reference: 'https://records.example/r4/Patient/patient-1/_history/3' },
    };
    const body = signing([order(product('860975'), far)], {
      medicines: list(medicine(product('861007'), far)),
    });
    expect(await cardsOf(await post(service(), 'same-medicine-twice', body))).toHaveLength(1);
  });

  it('answers 500 without details when a rule breaks', async () => {
    const s = service({
      newId: () => {
        throw new Error('Adaeze N.');
      },
    });
    const response = await post(s, 'same-medicine-twice', EXAMPLES[0].full());
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('Adaeze');
    expect(s.lines.join()).not.toContain('Adaeze');
  });
});

describe('a card', () => {
  const everyCard = async () => {
    const s = service();
    const bodies: [string, object][] = [
      ...EXAMPLES.map((x): [string, object] => [x.id, x.full()]),
      [
        'same-medicine-twice',
        signing([order(product('999', 'A'.repeat(500)))], {
          medicines: list(medicine(product('861007'))),
        }),
      ],
      [
        'recorded-allergy',
        signing([order(product('562508'))], {
          allergies: list(allergy({ text: 'x'.repeat(900) }), allergy(product('723'))),
        }),
      ],
      ['newer-result-not-final', viewing({ kidneyTests: list(kidney('unknown', '2026')) })],
    ];
    return (
      await Promise.all(bodies.map(async ([id, body]) => cardsOf(await post(s, id, body))))
    ).flat();
  };

  it('R10 has a short summary, a number, an indicator and a named source', async () => {
    const cards = await everyCard();
    expect(cards.length).toBeGreaterThanOrEqual(7);
    for (const c of cards) {
      expect(c.summary.length).toBeGreaterThan(5);
      expect(c.summary.length).toBeLessThan(140);
      expect(c.uuid).toMatch(/^[0-9a-f-]{36}$/);
      expect(['info', 'warning', 'critical']).toContain(c.indicator);
      expect(c.source.label).toBe('Example rule for this demonstration');
    }
    expect(new Set(cards.map((c) => c.uuid)).size).toBe(cards.length);
  });

  it('R11 R12 gives each suggestion a number, a description, a choice of one and four reasons', async () => {
    const offers = (await everyCard()).filter((c) => c.indicator !== 'info');
    expect(offers).toHaveLength(3);
    for (const c of offers) {
      expect(c.selectionBehavior).toBe('at-most-one');
      expect(c.suggestions).toHaveLength(1);
      for (const s of c.suggestions ?? []) {
        expect(s.uuid).toMatch(/^[0-9a-f-]{36}$/);
        expect(s.actions).toEqual([
          {
            type: 'delete',
            description: expect.stringMatching(/\w{5}/) as string,
            resourceId: 'MedicationRequest/order-1',
          },
        ]);
      }
      expect(c.overrideReasons).toHaveLength(4);
      expect(c.overrideReasons?.at(-1)?.display).toBe('Something else');
    }
  });

  it('R11 offers nothing to press when the order has no number to point at', async () => {
    const body = signing([order(product('860975'), { id: undefined })], {
      medicines: list(medicine(product('861007'))),
    });
    const [card] = await cardsOf(await post(service(), 'same-medicine-twice', body));
    expect(card?.indicator).toBe('warning');
    expect(card).not.toHaveProperty('suggestions');
    expect(card).not.toHaveProperty('selectionBehavior');
  });
});
