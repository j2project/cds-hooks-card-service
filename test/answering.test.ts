// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Send } from '../src/client';
import type { Tab } from '../src/tab';
import { desk, holdTheClock, pass, see, settle, suggestionOf, until } from './desk';

holdTheClock();

interface Told {
  readonly to: string;
  readonly card: string;
  readonly outcome: string;
  readonly outcomeTimestamp: string;
  readonly acceptedSuggestions?: readonly { readonly id: string }[];
}
/** What went to the addresses for feedback, word for word. */
function listening() {
  const told: Told[] = [];
  const send =
    (t: Tab): Send =>
    async (request) => {
      if (request.url.endsWith('/feedback')) {
        const { feedback } = (await request.clone().json()) as { feedback: Omit<Told, 'to'>[] };
        told.push(...feedback.map((f) => ({ ...f, to: request.url })));
      }
      return t.send(request);
    };
  return { told, send };
}
/** One check answers after three seconds, and the other one at once. */
const slowly =
  (id: string, change: (r: Response) => Promise<Response> = (r) => Promise.resolve(r)) =>
  (t: Tab): Send =>
  async (request) => {
    const answer = await t.send(request);
    if (!request.url.endsWith(id)) return answer;
    await new Promise((ok) => setTimeout(ok, 3_000));
    return change(answer);
  };

/** Tomas R. already has amoxicillin from today, and an allergy record names it. That makes two cards. */
async function twoCards(send?: (t: Tab) => Send) {
  const d = await desk('tomas-r', 'normal', send);
  d.system.sign();
  await d.is('open');
  see();
  d.system.sign();
  d.system.writeAnother();
  d.system.choose('amoxicillin-clavulanate');
  d.system.sign();
  await d.is('open');
  const [allergy, twice] = d.cards().map((s) => s.card);
  if (!allergy || !twice) throw new Error('not two cards');
  return { ...d, allergy, twice };
}
/** One check has answered and the other one hasn’t, so half a second later the order opens. */
async function halfAnswered(d: Awaited<ReturnType<typeof desk>>) {
  const answers = () =>
    d.system.state().traffic.exchanges.filter((e) => e.came.is === 'answer').length;
  await until(() => answers() === 1, 'one answer');
  await settle();
  pass(500);
  await d.is('open');
}
const news = (d: { system: { state: () => { news: { text: string } } } }) =>
  d.system.state().news.text;

describe('R16 a press before the card could be seen', () => {
  it('doesn’t sign, and half a second later it does', async () => {
    const d = await desk('tomas-r');
    d.system.sign();
    await d.is('open');
    d.system.sign();
    pass(499);
    d.system.sign();
    expect(d.now().is).toBe('open');
    pass(1);
    d.system.sign();
    expect(d.now().is).toBe('signed');
  });

  it('counts from its beginning, so a long one doesn’t sign either', async () => {
    const d = await desk('tomas-r');
    d.system.sign();
    await d.is('open');
    const began = performance.now();
    pass(2_000);
    d.system.sign(began);
    expect(d.now().is).toBe('open');
    d.system.sign(performance.now());
    expect(d.now().is).toBe('signed');
  });

  it('is the same for a line that says what is missing, and for a late card', async () => {
    const d = await desk('adaeze-n', 'slow');
    d.system.sign();
    pass(500);
    d.system.sign();
    expect(d.now().is).toBe('open');
    see();
    await until(() => d.cards().length > 0, 'a late card', 100);
    d.system.sign();
    expect(d.now().is).toBe('open');
    see();
    d.system.sign();
    expect(d.now().is).toBe('signed');
  });

  it('isn’t held up by a late answer that has nothing to show', async () => {
    const d = await desk('noor-s', 'slow');
    d.system.sign();
    pass(500);
    see();
    await until(() => d.missing().length === 0, 'both late answers', 100);
    d.system.sign();
    expect(d.now().is).toBe('signed');
  });

  it('doesn’t sign through a reason, and doesn’t take the order back', async () => {
    const d = await desk('tomas-r');
    d.system.sign();
    await d.is('open');
    const card = d.cards()[0]?.card;
    d.system.keep(card?.uuid ?? '', null);
    d.system.takeBack(card?.uuid ?? '', suggestionOf(card));
    expect(d.now().is).toBe('open');
    see();
    d.system.keep(card?.uuid ?? '', null);
    expect(d.now().is).toBe('signed');
  });
});

describe('R17 what the service hears', () => {
  it('is the moment of the answer, and not the moment of going on', async () => {
    const { told, send } = listening();
    const d = await desk('adaeze-n', 'normal', send);
    d.system.sign();
    await d.is('open');
    see();
    const card = d.cards()[0]?.card;
    const at = new Date().toISOString();
    d.system.takeBack(card?.uuid ?? '', suggestionOf(card));
    pass(6_000);
    d.system.open('noor-s');
    await until(() => told.length === 1, 'the service has heard');
    expect(told[0]).toMatchObject({
      card: card?.uuid,
      outcome: 'accepted',
      outcomeTimestamp: at,
      acceptedSuggestions: [{ id: suggestionOf(card) }],
    });
  });

  it('has a time for each answer, and only the last one counts', async () => {
    const { told, send } = listening();
    const d = await twoCards(send);
    see();
    d.system.keep(d.allergy.uuid, null);
    pass(1_000);
    d.system.answerAgain(d.allergy.uuid);
    pass(1_000);
    const first = new Date().toISOString();
    d.system.keep(d.allergy.uuid, null);
    pass(4_000);
    const second = new Date().toISOString();
    d.system.keep(d.twice.uuid, null);
    await until(() => told.length === 2, 'both have heard');
    expect(Object.fromEntries(told.map((t) => [t.card, t.outcomeTimestamp]))).toEqual({
      [d.allergy.uuid]: first,
      [d.twice.uuid]: second,
    });
  });

  it('says that a card was turned down, also when the order was never signed', async () => {
    const { told, send } = listening();
    const d = await twoCards(send);
    see();
    d.system.keep(d.allergy.uuid, null);
    d.system.choose('ibuprofen-600');
    await until(() => told.length === 1, 'the service has heard');
    expect(told[0]).toMatchObject({ card: d.allergy.uuid, outcome: 'overridden' });
    expect(d.system.chart().medicines).toHaveLength(2);
  });

  it('goes the old way when the demo control breaks the service', async () => {
    const d = await desk('adaeze-n');
    d.system.sign();
    await d.is('open');
    see();
    const card = d.cards()[0]?.card;
    d.system.takeBack(card?.uuid ?? '', suggestionOf(card));
    d.system.setBehavior('gone');
    await settle();
    const heard = () => d.tab.service.counts()['same-medicine-twice']?.accepted === 1;
    await until(heard, 'the service has heard');
  });
});

describe('the chart', () => {
  it('stays as it is when its own tab is pressed again', async () => {
    const d = await desk('adaeze-n');
    d.system.sign();
    await d.is('open');
    see();
    const card = d.cards()[0]?.card;
    d.system.takeBack(card?.uuid ?? '', suggestionOf(card));
    const same = d.system.state();
    d.system.open('adaeze-n');
    expect(d.system.state()).toBe(same);
    d.system.undo();
    expect(d.now().is).toBe('open');
  });

  it('never shows an answer about the chart before it', async () => {
    let answers = 0;
    const d = await desk('hana-k', 'slow', (t) => async (request) => {
      const answer = await t.send(request);
      answers += 1;
      return answer;
    });
    const asked = async (n: number) => {
      await until(() => answers === n, 'the service has answered');
      await settle();
    };
    await asked(2);
    pass(1_000);
    d.system.open('noor-s');
    await asked(3);
    pass(500);
    const missing = d.system.state().chart;
    // Now the answer about Hana K. comes, and the one about Noor S. isn’t there yet.
    pass(1_500);
    await settle();
    expect(d.system.state().chart).toBe(missing);
    expect(news(d)).toBe('Advice wasn’t available: Newer result not final.');
  });

  it('R23 says its card out loud', async () => {
    const d = await desk('hana-k');
    expect(news(d)).toBe('Info: The newest kidney test is preliminary, from December 29, 2026.');
  });

  it('R14 R23 says out loud that advice is missing, and that a card is late', async () => {
    const d = await desk('hana-k', 'slow');
    pass(500);
    expect(news(d)).toBe('Advice wasn’t available: Newer result not final.');
    await until(() => news(d).startsWith('Late. Info: The newest'), 'the late card', 100);
    d.system.setBehavior('gone');
    const gone = 'Advice wasn’t available: Newer result not final.';
    await until(() => news(d) === gone, 'nobody answers');
  });
});

describe('R23 what is new beside the order', () => {
  it('is said out loud when a late card can’t be shown', async () => {
    const broken = () => Promise.resolve(Response.json({ cards: [{ summary: 'No source' }] }));
    const d = await desk('adaeze-n', 'normal', slowly('/recorded-allergy', broken));
    d.system.sign();
    await halfAnswered(d);
    await until(() => d.unreadable() === 1, 'the broken card', 100);
    expect(news(d)).toBe('One piece of advice couldn’t be shown. The order can be signed.');
  });

  it('is said out loud when the order is already taken back', async () => {
    const d = await desk('tomas-r', 'normal', slowly('/recorded-allergy'));
    // The first order brings only the late card. It’s signed before that.
    d.system.sign();
    await halfAnswered(d);
    see();
    d.system.sign();
    d.system.writeAnother();
    d.system.sign();
    await halfAnswered(d);
    see();
    const card = d.cards()[0]?.card;
    d.system.takeBack(card?.uuid ?? '', suggestionOf(card));
    await until(() => d.cards().length === 2, 'the late card', 100);
    expect(news(d)).toBe('Late. Critical: An allergy record names amoxicillin.');
    // It’s more urgent, and still it comes last. Nothing moves under somebody’s finger.
    expect(d.cards().map((s) => s.late)).toEqual([false, true]);
    expect(d.now().is).toBe('takenBack');
  });
});
