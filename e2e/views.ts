import type { Page } from '@playwright/test';

/** Every screen and state a person can meet. The accessibility, layout and picture scripts all use this list. */
export interface View {
  name: string;
  path: string;
  go?: (page: Page) => Promise<void>;
}

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const order = (page: Page) => page.getByRole('region', { name: 'Order', exact: true });
export const advice = (page: Page) => page.getByRole('region', { name: 'Advice for this order' });
export const openChart = (page: Page, name: string) => page.getByRole('tab', { name }).click();
export const behave = (page: Page, name: string) => page.getByRole('radio', { name }).check();

/** The page is ready when the service runs and the first chart is open. */
export const ready = (page: Page) => button(page, 'Sign').waitFor();

/**
 * Stops the clock of the page. The half second then passes only when a test says so, and not because this
 * computer is busy. Signatures and answers need no clock, so they still come.
 */
export async function stopClock(page: Page) {
  await ready(page);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 5_000);
}

/** Half a second on the stopped clock. Before that, a press doesn’t count, because nobody could have seen the card. */
export const see = (page: Page) => page.clock.runFor(500);

/** Presses Sign and waits for what comes of it: something beside the order, or a signed one. Then it takes a look. */
export async function sign(page: Page, chart?: string, medicine?: string) {
  await stopClock(page);
  if (chart) await openChart(page, chart);
  if (medicine) await page.getByRole('radio', { name: medicine }).check();
  await button(page, 'Sign').click();
  await order(page)
    .getByText(/^Not signed yet|^Signed$/)
    .waitFor();
  await see(page);
  await page.clock.resume();
}

/** Tomas R. gets amoxicillin, and then a second medicine with it. An allergy record names it too. Two cards. */
export async function twoCards(page: Page) {
  await sign(page, 'Tomas R.');
  await button(page, 'Sign now').click();
  await button(page, 'Write another order').click();
  await page.getByRole('radio', { name: 'Amoxicillin 875' }).check();
  await button(page, 'Sign').click();
  await advice(page).getByRole('article').nth(1).waitFor();
  await see(page);
}

/** The same with a service that takes three seconds. After 500 ms the order goes on alone. */
export async function signSlowly(page: Page) {
  await behave(page, 'Slow');
  await stopClock(page);
  await button(page, 'Sign').click();
  await page.clock.runFor(500);
  await button(page, 'Sign now').waitFor();
  await see(page);
}

export const VIEWS: readonly View[] = [
  { name: 'Start', path: '/', go: ready },
  { name: 'Card beside the order', path: '/', go: (p) => sign(p) },
  {
    name: 'Choosing a reason',
    path: '/',
    go: async (p) => {
      await sign(p);
      await button(p, 'Keep my order').click();
    },
  },
  {
    name: 'Kept with a reason',
    path: '/',
    go: async (p) => {
      await sign(p);
      await button(p, 'Keep my order').click();
      await button(p, 'I’m changing the dose').click();
      await order(p).getByText('Your answer went back to the service.').waitFor();
    },
  },
  {
    name: 'Order taken back',
    path: '/',
    go: async (p) => {
      await sign(p);
      await button(p, 'Take it back').click();
    },
  },
  { name: 'Critical card', path: '/', go: (p) => sign(p, 'Tomas R.') },
  {
    name: 'Two cards, one kept, order taken back',
    path: '/',
    go: async (p) => {
      await twoCards(p);
      await button(p, 'Keep my order').first().click();
      await button(p, 'I know about it, and the benefit is greater').click();
      await button(p, 'Take it back').click();
    },
  },
  { name: 'Not checked', path: '/', go: (p) => sign(p, 'Walter B.', 'Metformin ER') },
  { name: 'Signed with nothing to say', path: '/', go: (p) => sign(p, 'Noor S.') },
  {
    name: 'Newest test not final',
    path: '/',
    go: async (p) => {
      await ready(p);
      await openChart(p, 'Hana K.');
      await p.getByRole('article', { name: /^Info: The newest kidney test/ }).waitFor();
    },
  },
  {
    name: 'No advice for the chart',
    path: '/',
    go: async (p) => {
      await behave(p, 'Gone');
      await p.getByText('The service can’t be reached.').waitFor();
    },
  },
  {
    name: 'No advice in time',
    path: '/',
    go: async (p) => {
      await signSlowly(p);
      await p.clock.resume();
    },
  },
  {
    name: 'Late card',
    path: '/',
    go: async (p) => {
      await signSlowly(p);
      await p.clock.resume();
      await advice(p).getByText('Late', { exact: true }).waitFor();
    },
  },
  {
    name: 'A check refuses',
    path: '/',
    go: async (p) => {
      await behave(p, 'Refuses');
      await sign(p);
    },
  },
  {
    name: 'Wrong card',
    path: '/',
    go: async (p) => {
      await behave(p, 'Card in the wrong form');
      await sign(p);
    },
  },
  {
    name: 'Strip open',
    path: '/',
    go: async (p) => {
      await sign(p);
      await p.getByText('What was sent, and what came back').click();
    },
  },
];
