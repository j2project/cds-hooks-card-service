import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { advice, button, order, ready, see, sign, stopClock } from './views';

const signed = (page: Page) => order(page).getByText('Signed', { exact: true });
const cards = (page: Page) => advice(page).getByRole('article');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await ready(page);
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

/** Everything a person can press with. Each one presses “Sign” or “Sign now”, whichever is there. */
const WAYS: readonly [string, (page: Page) => Promise<void>][] = [
  ['the Enter key', (page) => page.keyboard.press('Enter')],
  ['the space bar', (page) => page.keyboard.press('Space')],
  ['the mouse', (page) => button(page, 'Sign now').or(button(page, 'Sign')).click()],
  ['a finger', (page) => button(page, 'Sign now').or(button(page, 'Sign')).tap()],
];

test.describe('R16 A press before the card could be seen', () => {
  test.use({ hasTouch: true });

  for (const [way, press] of WAYS)
    test(`with ${way} doesn’t sign, and after half a second it does`, async ({ page }) => {
      await stopClock(page);
      await button(page, 'Sign').focus();
      await press(page);
      const now = button(page, 'Sign now');
      await expect(now).toBeVisible();
      await press(page);
      await page.clock.runFor(499);
      await press(page);
      // It looks and behaves like a button that works: no gray, no message, and the focus stays.
      await expect(signed(page)).toHaveCount(0);
      await expect(now).toBeFocused();
      await expect(now).not.toHaveAttribute('aria-disabled');
      await page.clock.runFor(1);
      await press(page);
      await expect(signed(page)).toBeVisible();
    });

  test('doesn’t sign when it ends later, and the next one does', async ({ page }) => {
    await stopClock(page);
    await button(page, 'Sign').click();
    const now = button(page, 'Sign now');
    await now.focus();
    await page.keyboard.down('Space');
    await page.clock.runFor(2_000);
    await page.keyboard.up('Space');
    await expect(signed(page)).toHaveCount(0);
    await now.hover();
    await page.mouse.down();
    await page.clock.runFor(100);
    await page.mouse.up();
    await expect(signed(page)).toBeVisible();
  });

  test('never holds up quick clicks for longer than that', async ({ page }) => {
    await stopClock(page);
    await button(page, 'Sign').hover();
    for (const clickCount of [1, 2, 3]) {
      await page.mouse.down({ clickCount });
      await page.mouse.up({ clickCount });
      if (clickCount === 1) await expect(button(page, 'Sign now')).toBeVisible();
      else await page.clock.runFor(250);
      await expect(signed(page)).toHaveCount(0);
    }
    await page.mouse.down({ clickCount: 4 });
    await page.mouse.up({ clickCount: 4 });
    await expect(signed(page)).toBeVisible();
  });

  test('doesn’t hold up a click without a press, such as one from a screen reader', async ({
    page,
  }) => {
    await stopClock(page);
    await button(page, 'Sign').click();
    await expect(button(page, 'Sign now')).toBeVisible();
    // A press that went nowhere: down on the button, and up somewhere else.
    await button(page, 'Sign now').hover();
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await see(page);
    await button(page, 'Sign now').evaluate((b) => b instanceof HTMLElement && b.click());
    await expect(signed(page)).toBeVisible();
  });
});
