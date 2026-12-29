import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { openChat, usePreferences } from './support/assistant.ts';
import { still } from './support/still.ts';

async function checkCorner(browser: Browser) {
  const layout = await browser.evaluate(() => {
    const row = document.querySelector<HTMLElement>('#assistant .as-ask')!;
    const field = row.querySelector('textarea')!, button = row.querySelector('button')!;
    const box = field.getBoundingClientRect(), action = button.getBoundingClientRect();
    const rtl = getComputedStyle(row).direction === 'rtl';
    const style = getComputedStyle(field);
    // The text can run in either direction. Check its actual content edge on the button's side.
    const left = box.left + field.clientLeft + parseFloat(style.paddingLeft);
    const right = box.left + field.clientLeft + field.clientWidth - parseFloat(style.paddingRight);
    return {
      corner: { width: action.width, height: action.height, bottom: box.bottom - action.bottom,
        end: rtl ? action.left - box.left : box.right - action.right },
      clearance: rtl ? left - action.right : action.left - right,
      icon: button.querySelector('svg')?.getBoundingClientRect().width,
      words: button.innerText,
      height: box.height,
      scrolls: field.scrollHeight > field.clientHeight,
    };
  });
  expect(layout.corner).toEqual({ width: 44, height: 44, bottom: 6, end: 6 });
  expect(layout.clearance).toBeGreaterThan(0);
  expect(layout.icon).toBe(20);
  expect(layout.words).toBe('');
  return layout;
}

for (const language of ['ar', 'en'] as const) {
  test(`in ${language} the send and stop icons stay inside the lower end of the question field`, async ({ app, browser, screen }) => {
    const ar = language === 'ar';
    const label = ar ? 'اكتب سؤالك' : 'Write your question';
    const held = Promise.withResolvers<void>();
    await browser.route('**/api/chat', async (route) => {
      await held.promise;
      await route.fulfill({ json: { response: 'OK' } });
    });
    await usePreferences(browser, { language, theme: 'light' });
    await app.open('/faq');
    const drawer = await openChat(screen, language);
    const field = drawer.getByRole('textbox', label);
    const send = drawer.getByRole('button', ar ? 'إرسال' : 'Send');
    try {
      for (const width of [360, 1440]) {
        await browser.setViewport({ width, height: 800 });
        await still(browser);
        await expect(send).toBeVisible();
        await expect(field).toBeVisible();
        const empty = await checkCorner(browser);
        await expect(field).toHaveAttribute('placeholder', label);
        await expect(drawer.getByText(label)).toBeHidden();
        for (const line of ['هل يمكنني طلب هدية؟', 'Can I order a gift?']) {
          await field.fill((line + '\n').repeat(12) + line);
          const full = await checkCorner(browser);
          expect(full.height).toBeGreaterThan(empty.height);
          expect(full.scrolls).toBe(true);
        }
        await field.fill('');
      }
      await field.fill(ar ? 'مرحبا' : 'Hello');
      await send.tap();
      await expect(drawer.getByRole('button', ar ? 'أوقف الرد' : 'Stop the answer')).toBeVisible();
      await still(browser);
      await checkCorner(browser);
    } finally { held.resolve(); }
  });
}
