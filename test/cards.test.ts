// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readAnswer, safeLink } from '../src/answers';
import { BEHAVIORS, withBehavior } from '../src/behavior';
import type { Check, Send } from '../src/client';
import { desk, holdTheClock, see, suggestionOf, until } from './desk';

holdTheClock();

describe('R25 a card in the wrong form', () => {
  it('is left out and counted, and the others are shown', async () => {
    const d = await desk('adaeze-n', 'wrong');
    d.system.sign();
    await d.is('open');
    see();
    expect(d.cards()).toHaveLength(1);
    expect(d.unreadable()).toBe(1);
    expect(d.system.state().news.text).toContain('One piece of advice couldn’t be shown.');
  });

  it('is never silence: the order isn’t signed by itself', async () => {
    const d = await desk('noor-s', 'wrong');
    d.system.sign();
    await d.is('open');
    see();
    expect(d.unreadable()).toBe(1);
    expect(d.cards()).toEqual([]);
  });

  const right = {
    uuid: crypto.randomUUID(),
    summary: 'Something',
    indicator: 'warning',
    source: { label: 'A source' },
    selectionBehavior: 'at-most-one',
    suggestions: [
      {
        label: 'Take it back',
        uuid: crypto.randomUUID(),
        actions: [{ type: 'delete', description: 'd', resourceId: 'MedicationRequest/o' }],
      },
    ],
  };
  const read = (card: object) => readAnswer({ cards: [card] }, 'o');
  it.each<[string, object]>([
    ['no summary', { summary: undefined }],
    ['a summary of 140 characters', { summary: 'x'.repeat(140) }],
    ['a summary of invisible characters', { summary: '\u200B\u202E ' }],
    ['an indicator that doesn’t exist', { indicator: 'urgent' }],
    ['no source', { source: undefined }],
    ['no word on how many may be chosen', { selectionBehavior: undefined }],
    ['a word for it that nobody knows', { selectionBehavior: 'all' }],
    ['no number', { uuid: undefined }],
    [
      'a suggestion about another order',
      {
        suggestions: [
          {
            ...right.suggestions[0],
            actions: [{ type: 'delete', description: 'd', resourceId: 'MedicationRequest/other' }],
          },
        ],
      },
    ],
    [
      'a suggestion that would create something',
      {
        suggestions: [
          {
            ...right.suggestions[0],
            actions: [{ type: 'create', description: 'd', resource: {} }],
          },
        ],
      },
    ],
    [
      'an action without a description',
      {
        suggestions: [
          {
            ...right.suggestions[0],
            actions: [{ type: 'delete', resourceId: 'MedicationRequest/o' }],
          },
        ],
      },
    ],
  ])('means: %s', (_, change) => {
    expect(read(right)).toMatchObject({ unreadable: 0 });
    expect(read({ ...right, ...change })).toEqual({ cards: [], unreadable: 1 });
  });

  it('isn’t the same as an answer in the wrong form', () => {
    for (const body of [null, 'x', [], {}, { cards: {} }]) expect(readAnswer(body, 'o')).toBeNull();
    expect(readAnswer({ cards: [] }, 'o')).toEqual({ cards: [], unreadable: 0 });
  });
});

describe('R18 what a card may show', () => {
  it('is text, without characters that nobody can see', () => {
    const card = {
      uuid: crypto.randomUUID(),
      summary: '<b>Now</b>\u202E',
      indicator: 'info',
      source: { label: 'A' },
    };
    expect(readAnswer({ cards: [card] }, null)?.cards[0]?.summary).toBe('<b>Now</b>');
  });

  it('opens listed addresses only', () => {
    expect(safeLink('https://github.com/j2project/cds-hooks-card-service')).toMatch(/^https/);
    expect(safeLink('https://j2project.github.io/x')).toMatch(/^https/);
    for (const bad of [
      undefined,
      '',
      'x',
      'javascript:alert(1)',
      'http://github.com/j2project/x',
      'https://github.com/elsewhere/x',
      'https://github.com/j2project/../elsewhere/x',
      'https://github.com.elsewhere.example/j2project/',
      'https://elsewhere.example/?https://github.com/j2project/',
    ])
      expect(safeLink(bad), bad).toBeNull();
  });
});

describe('two cards for one order', () => {
  const twoCards: Send = async (r) => {
    if (r.url.endsWith('/feedback')) return Response.json({});
    const body = (await r.json()) as { hook: string; context: { draftOrders?: Orders } };
    const id = body.context.draftOrders?.entry[0]?.resource.id;
    if (id === undefined) return Response.json({ cards: [] });
    const actions = [{ type: 'delete', description: 'd', resourceId: `MedicationRequest/${id}` }];
    return Response.json({
      cards: [
        {
          uuid: crypto.randomUUID(),
          summary: r.url.endsWith('recorded-allergy') ? 'Second' : 'First',
          indicator: r.url.endsWith('recorded-allergy') ? 'critical' : 'warning',
          source: { label: 'A test' },
          selectionBehavior: 'at-most-one',
          suggestions: [{ label: 'Take it back', uuid: crypto.randomUUID(), actions }],
        },
      ],
    });
  };
  interface Orders {
    entry: { resource: { id: string } }[];
  }

  it('show the most urgent first, and wait until both have an answer', async () => {
    const d = await desk('noor-s', 'normal', () => twoCards);
    d.system.sign();
    await d.is('open');
    see();
    expect(d.cards().map((s) => s.card.summary)).toEqual(['Second', 'First']);
    const [first, second] = d.cards().map((s) => s.card.uuid);
    d.system.keep(first ?? '', null);
    expect(d.now().is).toBe('open');
    // A second press on the same card changes nothing.
    const same = d.now();
    d.system.keep(first ?? '', null);
    expect(d.now()).toBe(same);
    d.system.answerAgain(first ?? '');
    d.system.keep(second ?? '', null);
    expect(d.now().is).toBe('open');
    d.system.keep(first ?? '', null);
    expect(d.now().is).toBe('signed');
  });

  it('both go when one of them takes the order back', async () => {
    const d = await desk('noor-s', 'normal', () => twoCards);
    d.system.sign();
    await d.is('open');
    see();
    const [first, second] = d.cards().map((s) => s.card);
    d.system.takeBack(first?.uuid ?? '', suggestionOf(first));
    d.system.keep(second?.uuid ?? '', null);
    expect(d.now().is).toBe('takenBack');
  });
});

describe('the demo control', () => {
  it('changes nothing in the service, and never the feedback', async () => {
    const send: Send = () => Promise.resolve(Response.json({ cards: [] }));
    const wrong = withBehavior('wrong', send);
    const at = (path: string) => new Request(`https://card-service.example/${path}`);
    expect(await (await wrong(at('cds-services/recorded-allergy'))).json()).toHaveProperty(
      'cards.length',
      1,
    );
    expect(await (await wrong(at('cds-services/recorded-allergy/feedback'))).json()).toEqual({
      cards: [],
    });
    expect(withBehavior('normal', send)).toBe(send);
    expect(Object.keys(BEHAVIORS)).toHaveLength(5);
  });

  it('starts the chart again, so an old order can’t stay under a new rule', async () => {
    const d = await desk('adaeze-n');
    d.system.sign();
    await d.is('open');
    see();
    d.system.setBehavior('gone');
    expect(d.now().is).toBe('writing');
    const gone = (): Check | undefined => d.system.state().chart['newer-result-not-final'];
    await until(() => gone()?.is === 'missing', 'the chart is checked again');
  });
});
