// #252 round 6 (owner, 2026-12-13): a toast only informs, with no action button, and every close X
// the customer sees (toasts, popups, the photo lightbox, the assistant) is a plain thin X: no grey
// native box, no border and no background, also on hover and in dark mode, with a visible focus ring.
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const MATCHING_PHOTO = 'tests/fixtures/reference.png';
const DROP = 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك';
const TRANSPARENT = 'rgba(0, 0, 0, 0)';

/** The look of the close button the selector finds, as the page computes it now. */
function closeLook(selector: string) {
  const button = document.querySelector(selector);
  if (!button) return null;
  const style = getComputedStyle(button);
  const icon = button.querySelector('svg');
  return {
    background: style.backgroundColor,
    border: `${style.borderTopStyle} ${style.borderTopWidth}`,
    appearance: style.appearance,
    stroke: Number(icon?.getAttribute('stroke-width') ?? 2),
  };
}

async function expectPlainX(browser, button, selector: string) {
  const plain = { background: TRANSPARENT, appearance: 'none' };
  const before = await browser.evaluate(closeLook, selector);
  expect(before).toMatchObject(plain);
  expect(['none 0px', 'solid 0px']).toContain(before.border);
  expect(before.stroke).toBeLessThanOrEqual(1.5);
  await button.hover();
  const hovered = await browser.evaluate(closeLook, selector);
  expect(hovered).toMatchObject(plain);
}

test('a toast only informs: its one button is the close X, even when a caller passes an action', async ({ app, browser, screen }) => {
  await app.open('/');
  await browser.evaluate(() => window.__prototypeToast?.({
    message: 'هذا البريد مسجّل مسبقاً',
    type: 'error',
    duration: 0,
    action: { label: 'تسجيل الدخول', onClick: () => {} },
  }));
  const toast = screen.getByRole('alert').filter({ hasText: 'هذا البريد مسجّل مسبقاً' });
  await expect(toast).toBeVisible();
  await expect(toast.getByRole('button')).toHaveCount(1);
  await expect(toast.getByRole('button', 'إغلاق الإشعار')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  test(`in ${theme} mode the toast, lightbox and assistant close buttons are a plain thin X`, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1440, height: 900 });
    await browser.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await app.open('/');
    await browser.evaluate((value) => {
      localStorage.setItem('damascene.auth.customer.language.v1', 'ar');
      localStorage.setItem('damascene.auth.customer.theme.v1', value);
    }, theme);

    await app.open('/visual-search');
    const main = screen.getByRole('main');
    await main.getByRole('button', DROP).setInputFiles(MATCHING_PHOTO);
    await expect(main.getByText('Copper Tray').first()).toBeVisible({ timeout: 20_000 });
    await main.getByRole('button', /^تكبير صورة /).first().tap();
    const lightbox = screen.getByRole('dialog');
    const lightboxClose = lightbox.getByRole('button', 'إغلاق');
    await expect(lightboxClose).toBeVisible();
    await expectPlainX(browser, lightboxClose, '[role="dialog"] button[aria-label="إغلاق"]');
    await lightboxClose.tap();
    await expect(lightbox).toBeHidden();

    await browser.evaluate(() => window.__prototypeToast?.({ message: 'أُضيف المنتج إلى السلة', type: 'success', duration: 0 }));
    const toastClose = screen.getByRole('alert').filter({ hasText: 'أُضيف المنتج إلى السلة' }).getByRole('button', 'إغلاق الإشعار');
    await expect(toastClose).toBeVisible();
    await expectPlainX(browser, toastClose, '[role="alert"] button[aria-label="إغلاق الإشعار"]');
    await toastClose.tap();

    await screen.getByRole('button', 'المساعد الذكي، Damascene Art').tap();
    const drawer = screen.getByRole('dialog', 'نافذة المساعد الذكي');
    const chatClose = drawer.getByRole('button', 'إغلاق');
    await expect(chatClose).toBeVisible();
    await expectPlainX(browser, chatClose, '[role="dialog"] button[aria-label="إغلاق"]');

    // A visible focus ring: a :focus-visible rule for the button draws an outline or a glow.
    const ring = await browser.evaluate(() => {
      const button = document.querySelector('[role="dialog"] button[aria-label="إغلاق"]');
      const rules = [...document.styleSheets].flatMap((sheet) => {
        try {
          return [...sheet.cssRules];
        } catch {
          return [];
        }
      });
      return rules.some((rule) => {
        const selector = (rule as CSSStyleRule).selectorText ?? '';
        if (!selector.includes(':focus-visible')) return false;
        const base = selector.replace(/:focus-visible/g, '').replace(/:not\([^)]*\)/g, '');
        let matches = false;
        try {
          matches = Boolean(button?.matches(base));
        } catch {
          return false;
        }
        const style = (rule as CSSStyleRule).style;
        return matches && (/solid|auto/.test(style.outline || style.outlineStyle) || (style.boxShadow && style.boxShadow !== 'none'));
      });
    });
    expect(ring).toBe(true);
  });
}
