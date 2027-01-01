// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Check } from '../src/client';
import { heard, ignoredIn, startAsking } from '../src/desk';
import { desk, holdTheClock, pass, see, settle, suggestionOf, until } from './desk';

holdTheClock();

describe('signing', () => {
  it('goes through at once when both checks have nothing to say', async () => {
    const d = await desk('noor-s');
    d.system.sign();
    expect(d.now().is).toBe('asking');
    await d.is('signed');
    expect(d.cards()).toEqual([]);
    expect(d.system.state().news.text).toBe('The order is signed.');
    expect(d.system.chart().medicines).toEqual([
      expect.objectContaining({ product: 'amoxicillin-500', ordered: '2026-12-31' }),
    ]);
  });

  it('stops for a card, and goes on when it’s kept with a reason', async () => {
    const d = await desk('adaeze-n');
    d.system.sign();
    await d.is('open');
    see();
    const [shown] = d.cards();
    expect(shown?.card.summary).toContain('Metformin is already on the active list');
    expect(d.system.state().news.text).toMatch(/^Warning: Metformin .+ The order can be signed\.$/);
    const reason = shown?.card.overrideReasons?.[0] ?? null;
    d.system.keep(shown?.card.uuid ?? '', reason);
    expect(d.now().is).toBe('signed');
    expect(d.system.state().told).toBe('sending');
    await until(() => d.system.state().told === 'sent', 'the service has heard');
    expect(d.tab.service.counts()['same-medicine-twice']).toMatchObject({
      overridden: 1,
      reasons: { 'changing-dose': 1 },
    });
  });

  it('R16 is possible with a critical card that nobody answered, and the simulator counts it', async () => {
    const d = await desk('tomas-r');
    d.system.sign();
    await d.is('open');
    see();
    expect(d.cards()[0]?.card.indicator).toBe('critical');
    d.system.sign();
    expect(d.now().is).toBe('signed');
    expect(ignoredIn(d.now())).toBe(1);
    // The standard sends nothing for a card that was ignored.
    expect(d.system.state().told).toBe('nothing');
    expect(d.tab.service.counts()['recorded-allergy']).toMatchObject({ overridden: 0 });
  });

  it('counts what was signed as an active medicine the next time', async () => {
    const d = await desk('noor-s');
    d.system.sign();
    await d.is('signed');
    d.system.writeAnother();
    d.system.sign();
    await d.is('open');
    see();
    expect(d.cards()[0]?.card.summary).toBe(
      'Amoxicillin is already on the active list, ordered December 31, 2026',
    );
  });
});

describe('R15 a suggestion', () => {
  it('changes nothing until it’s accepted, and can be undone', async () => {
    const d = await desk('adaeze-n');
    const before = d.system.chart().medicines;
    d.system.sign();
    await d.is('open');
    see();
    const card = d.cards()[0]?.card;
    d.system.takeBack(card?.uuid ?? '', suggestionOf(card));
    expect(d.now().is).toBe('takenBack');
    expect(d.system.chart().medicines).toEqual(before);
    d.system.undo();
    expect(d.now().is).toBe('open');
    expect(d.system.state().news.text).toContain('It isn’t signed yet');
    d.system.undo();
    expect(d.now().is).toBe('open');
    expect(d.tab.service.counts()['same-medicine-twice']?.accepted).toBe(0);
  });

  it('is reported once the clinician goes on, and can’t be undone from there', async () => {
    const d = await desk('adaeze-n');
    d.system.sign();
    await d.is('open');
    see();
    const card = d.cards()[0]?.card;
    d.system.takeBack(card?.uuid ?? '', suggestionOf(card));
    d.system.open('noor-s');
    d.system.undo();
    expect(d.now().is).toBe('writing');
    const heard = () => d.tab.service.counts()['same-medicine-twice']?.accepted === 1;
    await until(heard, 'the service has heard');
  });

  it('that doesn’t exist, or on a card that isn’t there, does nothing', async () => {
    const d = await desk('adaeze-n');
    d.system.sign();
    await d.is('open');
    see();
    const same = d.now();
    d.system.takeBack(d.cards()[0]?.card.uuid ?? '', 'another');
    d.system.takeBack('constructor', 'another');
    d.system.keep('constructor', null);
    d.system.answerAgain('constructor');
    expect(d.now()).toBe(same);
  });
});

describe('R14 when advice doesn’t come', () => {
  it('waits 500 ms and not a moment longer, then shows a late card as late', async () => {
    const d = await desk('adaeze-n', 'slow');
    d.system.sign();
    pass(499);
    expect(d.now().is).toBe('asking');
    pass(1);
    expect(d.now().is).toBe('open');
    expect(d.missing()).toEqual(['same-medicine-twice', 'recorded-allergy']);
    expect(d.system.state().news.text).toBe(
      'Advice wasn’t available: Same medicine twice, Recorded allergy. The order can be signed.',
    );
    await until(() => d.missing().length === 0, 'both late answers', 100);
    expect(d.cards()).toHaveLength(1);
    expect(d.cards()[0]?.late).toBe(true);
    expect(d.system.state().news.text).toMatch(/^Late\. Warning: /);
    expect(d.now().is).toBe('open');
  });

  it('throws a card away that comes after the signature', async () => {
    const d = await desk('adaeze-n', 'slow');
    d.system.sign();
    pass(500);
    see();
    d.system.sign();
    const signed = d.now();
    expect(signed.is).toBe('signed');
    const came = () => d.system.state().traffic.exchanges.every((e) => e.came.is === 'answer');
    await until(came, 'both answers', 100);
    await settle();
    expect(d.now()).toBe(signed);
    expect(d.cards()).toEqual([]);
  });

  it('drops an answer that belongs to an order that was left', async () => {
    let answers = 0;
    const d = await desk('adaeze-n', 'slow', (t) => async (request) => {
      const answer = await t.send(request);
      answers += 1;
      return answer;
    });
    const asked = async (n: number) => {
      await until(() => answers === n, 'the service has answered');
      await settle();
    };
    await asked(2);
    d.system.sign();
    await asked(4);
    pass(500);
    d.system.writeAnother();
    d.system.choose('acetaminophen-325');
    d.system.sign();
    await asked(6);
    pass(500);
    // Three seconds after the first order, its card comes. The second order has none yet.
    pass(2_000);
    await settle();
    expect(d.now().is).toBe('open');
    expect(d.cards()).toEqual([]);
    expect(d.missing()).toHaveLength(2);
  });

  it('keeps the medicine that is being asked about', async () => {
    const d = await desk('adaeze-n', 'slow');
    d.system.sign();
    const before = d.system.state();
    d.system.choose('acetaminophen-325');
    expect(d.system.state()).toBe(before);
  });

  it('takes news only from a check it has asked, and none after the signature', () => {
    const news: Check = { is: 'missing', why: 'slow' };
    const asking = startAsking(['one']);
    expect(heard(asking, 'two', news)).toBe(asking);
    const signed = { is: 'signed', checks: { one: news }, answers: {} } as const;
    expect(heard(signed, 'one', { is: 'answered', late: true, cards: [], unreadable: 0 })).toBe(
      signed,
    );
  });

  it('shows what became of a reason only beside the order it belongs to', async () => {
    let arrive: () => void = () => undefined;
    const d = await desk('adaeze-n', 'normal', (t) => async (request) => {
      if (request.url.endsWith('/feedback')) await new Promise<void>((ok) => (arrive = ok));
      return t.send(request);
    });
    d.system.sign();
    await d.is('open');
    see();
    d.system.keep(d.cards()[0]?.card.uuid ?? '', null);
    await until(() => d.system.state().traffic.exchanges.length === 3, 'the reason is on its way');
    expect(d.system.state().told).toBe('sending');
    d.system.writeAnother();
    arrive();
    const all = () => d.system.state().traffic.exchanges.every((e) => e.came.is === 'answer');
    await until(all, 'the service has it');
    await settle();
    expect(d.system.state().told).toBe('nothing');
  });

  it('says at once which check refused, and shows the other one', async () => {
    const d = await desk('adaeze-n', 'refuses');
    d.system.sign();
    await d.is('open');
    see();
    expect(d.missing()).toEqual(['recorded-allergy']);
    expect(d.cards()).toHaveLength(1);
    const statuses = d.system
      .state()
      .traffic.exchanges.map((e) => [e.service, e.came.is === 'answer' ? e.came.status : null]);
    expect(Object.fromEntries(statuses)).toEqual({
      'same-medicine-twice': 200,
      'recorded-allergy': 412,
    });
  });

  it.each<[string, () => Response]>([
    ['400', () => new Response('{}', { status: 400 })],
    ['401', () => new Response('{}', { status: 401 })],
    ['500', () => new Response('no JSON', { status: 500 })],
    ['500, whatever stands in it', () => Response.json({ cards: [] }, { status: 500 })],
    ['an answer that isn’t JSON', () => new Response('<html>')],
    ['an answer without cards', () => Response.json({ advice: [] })],
  ])('says at once that advice is missing after %s', async (_, answer) => {
    let broken = false;
    const d = await desk(
      'noor-s',
      'normal',
      (t) => (r) => (broken ? Promise.resolve(answer()) : t.send(r)),
    );
    broken = true;
    d.system.sign();
    await d.is('open');
    see();
    expect(d.missing()).toHaveLength(2);
    d.system.sign();
    expect(d.now().is).toBe('signed');
  });

  it('lets the order be signed when nobody answers, and doesn’t claim that the reason arrived', async () => {
    const d = await desk('adaeze-n', 'gone');
    d.system.sign();
    await d.is('open');
    see();
    expect(d.missing()).toHaveLength(2);
    d.system.sign();
    expect(d.now().is).toBe('signed');

    let broken = false;
    const e = await desk(
      'adaeze-n',
      'normal',
      (t) => (r) => (broken ? Promise.reject(new Error('gone')) : t.send(r)),
    );
    e.system.sign();
    await e.is('open');
    see();
    broken = true;
    e.system.keep(e.cards()[0]?.card.uuid ?? '', null);
    await until(() => e.system.state().told === 'lost', 'the reason is lost');
    expect(e.system.state().news.text).toMatch(/^Your answer didn’t reach the service\./);
    expect(e.now().is).toBe('signed');
  });
});
