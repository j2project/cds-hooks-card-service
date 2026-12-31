import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  advice,
  behave,
  button,
  openChart,
  order,
  ready,
  sign,
  signSlowly,
  stopClock,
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
      await button(page, 'Sign now').click();
      await expect(signed(page)).toBeVisible();
    });

  test('R25 a card in the wrong form is left out, and the other one is shown', async ({ page }) => {
    await behave(page, 'Card in the wrong form');
    await sign(page);
    await expect(cards(page)).toHaveCount(1);
  });
});

test.describe('Hands that are quicker than the screen', () => {
  test('R16 a double-click on Sign doesn’t sign past a card', async ({ page }) => {
    await button(page, 'Sign').dblclick();
    await expect(cards(page)).toHaveCount(1);
    await expect(button(page, 'Sign now')).toBeVisible();
    await expect(signed(page)).toHaveCount(0);
  });

  test('R16 a held Enter key doesn’t sign past a card', async ({ page }) => {
    await button(page, 'Sign').focus();
    await page.keyboard.down('Enter');
    await expect(button(page, 'Sign now')).toBeVisible();
    for (let i = 0; i < 5; i += 1) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(signed(page)).toHaveCount(0);
  });

  test('R12 a double-click on “Keep my order” chooses no reason', async ({ page }) => {
    await sign(page);
    await button(page, 'Keep my order').dblclick();
    await expect(button(page, 'Both are meant')).toBeVisible();
    await expect(signed(page)).toHaveCount(0);
  });

  test('R15 a double-click on “Take it back” doesn’t undo it again', async ({ page }) => {
    await sign(page);
    await button(page, 'Take it back').dblclick();
    await expect(order(page)).toContainText('It wasn’t signed');
    await button(page, 'Undo').dblclick();
    await expect(button(page, 'Sign now')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Metformin ER' })).toBeChecked();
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

  test('R23 the whole task works with keys, and the focus is never lost', async ({ page }) => {
    await button(page, 'Sign').focus();
    await page.keyboard.press('Enter');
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
  });
});
