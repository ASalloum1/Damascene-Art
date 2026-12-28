// The owner's rules of 2026-12-13 (#252, #255): a toast only informs, with no action button, and the X that closes a toast,
// a dialog or a large photo is a plain thin X: no grey native box, no border and no background, also on hover and in
// dark mode. The assistant's button has the word «إغلاق» beside its X, as in its approved picture (#402).
import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Locator } from 'e2e';
import { saveLook } from './support/looks.ts';
import { showVisitorWishlistToast } from './support/toast.ts';

const MATCHING_PHOTO = 'tests/fixtures/reference.png';

/** The look of the close button the selector finds, as the page computes it now. With neither border nor background the browser draws no box of its own. */
function closeLook(selector: string) {
  const button = document.querySelector(selector)!, icon = button.querySelector('svg')!, style = getComputedStyle(button);
  return {
    background: style.backgroundColor, border: style.borderTopWidth, ring: style.boxShadow,
    thin: Number.parseFloat(getComputedStyle(icon).strokeWidth) <= 1.5, words: button.textContent,
  };
}

async function expectPlainX(browser: Browser, button: Locator, selector: string) {
  const plain = { background: 'rgba(0, 0, 0, 0)', border: '0px', ring: 'none', thin: true, words: '' };
  expect(await browser.evaluate(closeLook, selector)).toEqual(plain);
  await button.hover();
  expect(await browser.evaluate(closeLook, selector)).toEqual(plain);
}

test('a toast only informs: its one button is the close X', async ({ app, screen }) => {
  const toast = await showVisitorWishlistToast(app, screen);
  await expect(toast).toBeVisible();
  await expect(toast.getByRole('link')).toHaveCount(0);
  await expect(toast.getByRole('button')).toHaveCount(1);
  await expect(toast.getByRole('button', 'إغلاق الإشعار')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`in ${theme} mode a large photo and a toast close with a plain thin X, and the assistant has a focus ring`, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1440, height: 900 });
    await browser.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await app.open('/faq');
    await saveLook(browser, 'ar', theme);

    await app.open('/visual-search');
    const main = screen.getByRole('main');
    await browser.locator('.ph input[type="file"]').first().setInputFiles(MATCHING_PHOTO);
    await expect(main.getByText('Copper Tray').first()).toBeVisible({ timeout: 20_000 });
    await main.getByRole('button', /^تكبير صورة /).first().tap();
    const large = screen.getByRole('dialog'), largeClose = large.getByRole('button', 'إغلاق');
    await expectPlainX(browser, largeClose, 'dialog.pictures[open] button[aria-label="إغلاق"]');
    await largeClose.tap();
    await expect(large).toHaveCount(0);

    const notice = (await showVisitorWishlistToast(app, screen)).getByRole('button', 'إغلاق الإشعار');
    await expect(notice).toBeVisible();
    await expectPlainX(browser, notice, '.toast button');
    await notice.tap();
    await expect(notice).toHaveCount(0);

    await screen.getByRole('button', 'المساعد الذكي، Damascene Art').tap();
    const chatClose = screen.getByRole('dialog', 'نافذة المساعد الذكي').getByRole('button', 'إغلاق');
    await expect(chatClose).toBeVisible();
    // The keyboard leaves the button and comes back to it: the site's focus ring is drawn around it.
    await chatClose.focus();
    await browser.keyboard.press('Shift+Tab');
    await expect(chatClose).not.toBeFocused();
    await browser.keyboard.press('Tab');
    await expect(chatClose).toBeFocused();
    expect(await browser.evaluate(() => {
      const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement!);
      return `${outlineStyle} ${outlineWidth}`;
    })).toBe('solid 3px');
    await chatClose.tap();
    await expect(chatClose).toHaveCount(0);
  });
}

test('a dialog closes with a plain thin X in both themes', { session: 'customer' }, async ({ app, browser, screen }) => {
  const question = screen.getByRole('dialog', 'حذف العنوان'), close = question.getByRole('button', 'إغلاق');
  await app.open('/faq');
  for (const theme of ['light', 'dark'] as const) {
    await saveLook(browser, 'ar', theme);
    await app.open('/addresses');
    await screen.getByRole('main').getByRole('button', /^حذف العنوان: /).first().tap();
    await expectPlainX(browser, close, 'dialog.dialog button[aria-label="إغلاق"]');
    await close.tap();
    await expect(question).toHaveCount(0);
  }

  // A press beside it closes it too, and the keyboard stays where the dialog was opened.
  const opener = screen.getByRole('main').getByRole('button', /^حذف العنوان: /).first();
  await opener.tap();
  await expect(close).toBeVisible();
  await browser.mouse.move(6, 300);
  await browser.mouse.down();
  await browser.mouse.up();
  await expect(question).toHaveCount(0);
  await expect(opener).toBeFocused();
});
