import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  advice,
  behave,
  button,
  openChart,
  order,
  ready,
  see,
  sign,
  signSlowly,
  stopClock,
  twoCards,
} from './views';

const status = (page: Page) => page.getByRole('status');
const signed = (page: Page) => order(page).getByText('Signed', { exact: true });
const cards = (page: Page) => advice(page).getByRole('article');
/** The focus moves after the screen was drawn, so this looks more than once. */
const focusIsKept = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await button(page, 'Sign').waitFor();
});

test.describe('Signing an order', () => {
  test('R11 shows one card with a source and both answers beside the order', async ({ page }) => {
    await sign(page);
    await expect(cards(page)).toHaveCount(1);
    const card = cards(page).first();
    await expect(card).toContainText('Metformin is already on the active list');
    await expect(card.getByRole('link', { name: /Example rule/ })).toHaveAttribute(
      'href',
      /^https:\/\/github\.com\/j2project\/cds-hooks-card-service/,
    );
    const [keep, back] = await Promise.all(
      ['Keep my order', 'Take it back'].map((name) =>
        button(page, name).evaluate((b) => {
          const { backgroundColor, borderColor, color, fontWeight, height, width } =
            getComputedStyle(b);
          const size = [height, width].map((s) => Math.round(parseFloat(s)));
          return { backgroundColor, borderColor, color, fontWeight, size };
        }),
      ),
    );
    expect(keep).toEqual(back);
  });

  test('R16 a critical card doesn’t stop the order', async ({ page }) => {
    await sign(page, 'Tomas R.');
    await expect(cards(page)).toContainText('Critical');
    await button(page, 'Sign now').click();
    await expect(signed(page)).toBeVisible();
    await expect(cards(page)).toContainText('You signed without an answer to this card');
  });

  test('a card on an order that was taken back never says that it was signed', async ({ page }) => {
    await twoCards(page);
    await button(page, 'Take it back').first().click();
    await expect(order(page)).toContainText('Taken back. It wasn’t signed.');
    await expect(cards(page).nth(0)).toContainText('You took the order back');
    await expect(cards(page).nth(1)).toContainText('No answer. The order was taken back');
    await expect(advice(page)).not.toContainText('You signed');
  });

  test('R12 a card says before the tap whether it signs the order', async ({ page }) => {
    await twoCards(page);
    const reasons = page.getByRole('group', { name: /^Why keep it/ });
    await button(page, 'Keep my order').first().click();
    await expect(reasons).toContainText('One tap.');
    await button(page, 'Something else').click();
    await expect(cards(page).nth(0)).toContainText('Kept: Something else');
    await expect(signed(page)).toHaveCount(0);
    await button(page, 'Take it back').click();
    await expect(cards(page).nth(0)).toContainText('Then the order was taken back.');
    await button(page, 'Undo').click();
    await expect(cards(page).nth(0)).not.toContainText('taken back');
    await button(page, 'Answer again').click();
    await expect(button(page, 'Keep my order')).toHaveCount(2);
    await button(page, 'Keep my order').first().click();
    await button(page, 'Something else').click();
    await button(page, 'Keep my order').click();
    await expect(reasons).toContainText('One tap, and the order is signed.');
    await button(page, 'Both are meant').click();
    await expect(signed(page)).toBeVisible();
  });

  test('R15 pressing the tab of the open chart keeps the order and its Undo', async ({ page }) => {
    await sign(page);
    await button(page, 'Take it back').click();
    await openChart(page, 'Adaeze N.');
    await button(page, 'Undo').click();
    await expect(button(page, 'Sign now')).toBeVisible();
  });

  test('R12 one tap on a reason keeps the order, signs it and tells the service', async ({
    page,
  }) => {
    await sign(page);
    await button(page, 'Keep my order').click();
    await button(page, 'Both are meant').click();
    await expect(signed(page)).toBeVisible();
    await expect(order(page)).toContainText('Your answer went back to the service.');
    await page.getByText('What was sent, and what came back').click();
    await expect(page.locator('.strip')).toContainText('"outcome": "overridden"');
  });

  test('R15 taking it back can be undone, until another chart is opened', async ({ page }) => {
    await sign(page);
    await button(page, 'Take it back').click();
    await expect(order(page)).toContainText('It wasn’t signed');
    await button(page, 'Undo').click();
    await expect(button(page, 'Sign now')).toBeVisible();
    await button(page, 'Take it back').click();
    await openChart(page, 'Noor S.');
    await openChart(page, 'Adaeze N.');
    await expect(button(page, 'Undo')).toHaveCount(0);
    await expect(page.getByText('Signed today, in this tab')).toHaveCount(0);
  });

  test('a signed order is on the active list, and the next one is compared with it', async ({
    page,
  }) => {
    await sign(page, 'Noor S.');
    await expect(signed(page)).toBeVisible();
    await expect(page.getByText('Signed today, in this tab')).toBeVisible();
    await button(page, 'Write another order').click();
    await button(page, 'Sign').click();
    await expect(cards(page)).toContainText('already on the active list');
  });
});

test.describe('On a phone, where the card stands below the order', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('R11 the card comes into sight, and so does what became of the order', async ({ page }) => {
    await sign(page);
    await expect(button(page, 'Take it back')).toBeInViewport({ ratio: 1 });
    await button(page, 'Take it back').click();
    await expect(button(page, 'Undo')).toBeInViewport({ ratio: 1 });
    await expect(order(page).getByText('It wasn’t signed')).toBeInViewport({ ratio: 1 });
    await button(page, 'Undo').click();
    await expect(button(page, 'Keep my order')).toBeInViewport({ ratio: 1 });
    await button(page, 'Keep my order').click();
    await button(page, 'Something else').click();
    await expect(signed(page)).toBeInViewport({ ratio: 1 });
  });
});

test.describe('When advice doesn’t come', () => {
  test('R14 the order waits half a second, and then goes on with a line that says what is missing', async ({
    page,
  }) => {
    await behave(page, 'Slow');
    await stopClock(page);
    await button(page, 'Sign').click();
    await page.clock.runFor(499);
    await expect(button(page, 'Sign now')).toHaveCount(0);
    await page.clock.runFor(1);
    await expect(button(page, 'Sign now')).toBeVisible();
    await expect(advice(page)).toContainText(
      'Advice wasn’t available: Same medicine twice, Recorded allergy.',
    );
  });

  test('R14 a card that comes later is marked as late', async ({ page }) => {
    await signSlowly(page);
    await page.clock.runFor(3_000);
    await expect(cards(page).getByText('Late', { exact: true })).toBeVisible();
    await expect(advice(page)).not.toContainText('Advice wasn’t available');
  });

  test('R14 a card that comes after the signature is thrown away', async ({ page }) => {
    await signSlowly(page);
    await button(page, 'Sign now').click();
    await page.clock.runFor(4_000);
    await expect(signed(page)).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
  });

  for (const [behavior, words] of [
    ['Slow', 'No answer came within half a second.'],
    ['Refuses', 'Advice wasn’t available: Recorded allergy. The service couldn’t answer.'],
    ['Gone', 'The service can’t be reached.'],
    ['Card in the wrong form', 'One piece of advice couldn’t be shown.'],
  ] as const)
    test(`R16 the order can be signed when the service is set to “${behavior}”`, async ({
      page,
    }) => {
      await behave(page, behavior);
      await stopClock(page);
      await button(page, 'Sign').click();
      if (behavior === 'Slow') await page.clock.runFor(500);
      await expect(advice(page)).toContainText(words);
      await see(page);
      await button(page, 'Sign now').click();
      await expect(signed(page)).toBeVisible();
    });

  test('R25 a card in the wrong form is left out, and the other one is shown', async ({ page }) => {
    await behave(page, 'Card in the wrong form');
    await sign(page);
    await expect(cards(page)).toHaveCount(1);
  });
});

test.describe('Keyboard and screen reader', () => {
  test('R23 a card is announced, and the focus stays on the button', async ({ page }) => {
    await button(page, 'Sign').focus();
    await page.keyboard.press('Enter');
    await expect(
      status(page).filter({ hasText: 'Warning: Metformin is already on' }),
    ).toContainText('The order can be signed.');
    await expect(button(page, 'Sign now')).toBeFocused();
  });

  test('R23 the card of a chart is announced, and so are a late one and a missing one', async ({
    page,
  }) => {
    await openChart(page, 'Hana K.');
    const news = (text: string | RegExp) =>
      expect(status(page).filter({ hasText: text })).toHaveCount(1);
    await news(/^Info: The newest kidney test is preliminary/);
    await behave(page, 'Slow');
    await news('Advice wasn’t available: Newer result not final.');
    await news(/^Late\. Info: The newest kidney test is preliminary/);
    await behave(page, 'Gone');
    await news('Advice wasn’t available: Newer result not final.');
  });

  test('R23 the whole task works with keys, and the focus is never lost', async ({ page }) => {
    await stopClock(page);
    await button(page, 'Sign').focus();
    await page.keyboard.press('Enter');
    await button(page, 'Keep my order').waitFor();
    await see(page);
    await page.clock.resume();
    await button(page, 'Keep my order').press('Enter');
    await focusIsKept(page);
    await button(page, 'Back').press('Enter');
    await focusIsKept(page);
    await button(page, 'Take it back').press('Enter');
    await expect(button(page, 'Undo')).toBeVisible();
    await focusIsKept(page);
    await button(page, 'Undo').press('Enter');
    await focusIsKept(page);
    await button(page, 'Keep my order').press('Enter');
    await button(page, 'Something else').press('Enter');
    await expect(signed(page)).toBeVisible();
    await focusIsKept(page);
    await button(page, 'Write another order').press('Enter');
    await focusIsKept(page);
  });
});

test.describe('What the page says about itself', () => {
  test('R20 the number of cards for 100 made-up orders is on the first page', async ({ page }) => {
    await ready(page);
    await expect(page.locator('.figure')).toHaveText(/^31\s*cards for 100 made-up orders\./);
    await expect(page.locator('#count')).toContainText('It says nothing about a real clinic.');
  });

  test('R21 the service runs in this tab: nothing is sent, and only the theme is stored', async ({
    page,
  }) => {
    const sent: string[] = [];
    page.on('request', (r) => sent.push(r.url()));
    await ready(page);
    await sign(page, 'Walter B.', 'Metformin ER');
    await button(page, 'Keep my order').click();
    await button(page, 'Both are meant').click();
    await expect(signed(page)).toBeVisible();
    expect(sent).toEqual([]);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(
      expect.not.arrayContaining([expect.not.stringMatching(/^j2pro-theme$/)]),
    );
    await expect(page.getByText('Both run in your own tab, and nothing leaves it.')).toBeVisible();
    await button(page, 'About this prototype').click();
    await expect(page.getByText('Only the light or dark theme is kept.')).toBeVisible();
  });
});
