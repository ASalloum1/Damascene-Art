import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const fixtureImagePath = path.join(currentDir, '../../store-manager-dashboard/tests/fixtures/product-request.png');

test('admin uses shared customer support inbox proactively, switches fulfillment tasks sub-section, and verifies AR/EN dark 390x844', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await expect(screen.getByRole('navigation')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('button', /الرسائل/).tap();
  await expect(screen.getByRole('tab', /المحادثات الداخلية/)).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByRole('tab', /دعم الزبائن/)).toBeVisible();
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });

  // Switch to Fulfillment tasks sub-section inside Internal conversations.
  await screen.getByRole('button', 'رسائل مهام التجهيز').tap();
  await expect(screen.getByLabel('بحث في مهام التجهيز')).toBeVisible({ timeout: 10_000 });

  // Verify Spec #62 tab URL/replaceState persistence across reload (Support -> reload -> Internal -> reload -> Support).
  const historyBeforeTab = await browser.evaluate(() => window.history.length);
  await screen.getByRole('tab', /دعم الزبائن/).tap();
  await expect(browser).toHaveURL(/\/messages\?.*tab=support/, { timeout: 5_000 });
  expect(await browser.evaluate(() => window.history.length)).toBe(historyBeforeTab);
  await browser.reload();
  await expect(screen.getByRole('tab', /دعم الزبائن/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });

  await screen.getByRole('tab', /المحادثات الداخلية/).tap();
  await expect(browser).toHaveURL(/\/messages\?.*tab=internal/, { timeout: 5_000 });
  expect(await browser.evaluate(() => window.history.length)).toBe(historyBeforeTab);
  await browser.reload();
  await expect(screen.getByRole('tab', /المحادثات الداخلية/)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });

  // Switch to Customer support tab and start a proactive thread with a registered customer.
  await screen.getByRole('tab', /دعم الزبائن/).tap();
  await expect(browser).toHaveURL(/\/messages\?.*tab=support/, { timeout: 5_000 });
  await screen.getByRole('button', 'محادثة دعم جديدة').tap();
  await expect(screen.getByLabel('اختر الزبون')).toBeVisible({ timeout: 10_000 });

  const customerOptionVal = await browser.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>('select[aria-label="اختر الزبون"]');
    const opt = Array.from(select?.options ?? []).find((o) => o.value !== '');
    return opt?.value || '';
  });
  expect(customerOptionVal).not.toBe('');

  const createPromise = browser.waitForResponse(/\/api\/staff\/support-conversations$/);
  await screen.getByLabel('اختر الزبون').selectOption({ value: customerOptionVal });
  await screen.getByLabel('موضوع الدعم').fill('Proactive Order Check 2026');
  await screen.getByLabel('الرسالة الأولى للدعم').fill('Hello from Stores Director support.');
  await screen.getByRole('button', 'بدء المحادثة').tap();
  expect((await createPromise).status).toBe(201);

  await expect(screen.getByText('Hello from Stores Director support.').first()).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText(/مستلمة بواسطة/).first()).toBeVisible();

  // Send a support attachment and verify keyboard-accessible lightbox open, Escape close, and focus return.
  const imgReplyPromise = browser.waitForResponse(/\/api\/staff\/support-conversations\/\d+\/messages$/);
  await screen.getByLabel('ملف صورة الدعم').setInputFiles(fixtureImagePath);
  await screen.getByLabel('نص رد الدعم').fill('Support attachment keyboard check');
  await screen.getByRole('button', 'إرسال').tap();
  expect((await imgReplyPromise).status).toBe(201);
  const supportImgBtn = screen.getByRole('button', /فتح معاينة الصورة/).first();
  await expect(supportImgBtn).toBeVisible({ timeout: 10_000 });
  await browser.evaluate(() => {
    const btn = document.querySelector<HTMLButtonElement>('.im-msg-image-btn');
    btn?.focus();
    btn?.click();
  });
  const supportLightbox = screen.getByRole('dialog', 'معاينة الصورة');
  await expect(supportLightbox).toBeVisible({ timeout: 5_000 });
  const supportCloseFocused = await browser.evaluate(async () => {
    const start = Date.now();
    while (Date.now() - start < 3_000) {
      if (document.activeElement?.getAttribute('aria-label') === 'إغلاق معاينة الصورة') return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  });
  expect(supportCloseFocused).toBe(true);
  await browser.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  await expect(supportLightbox).toHaveCount(0);
  const supportFocusReturned = await browser.evaluate(async () => {
    const start = Date.now();
    while (Date.now() - start < 3_000) {
      if (document.activeElement?.classList.contains('im-msg-image-btn')) return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  });
  expect(supportFocusReturned).toBe(true);

  // Close and reopen thread.
  const closePromise = browser.waitForResponse(/\/api\/staff\/support-conversations\/\d+\/status$/);
  await screen.getByRole('button', 'إغلاق').tap();
  expect((await closePromise).status).toBe(200);
  await expect(screen.getByRole('button', 'إعادة فتح')).toBeVisible({ timeout: 10_000 });

  // Switch to English + Dark + Mobile 390x844 via approved header Account Menu.
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Appearance').selectOption({ value: 'dark' });
  await screen.getByRole('button', 'Account menu').tap();
  await expect(screen.getByRole('tab', /Customer support/)).toBeVisible({ timeout: 5_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await expect(screen.getByRole('button', 'Back to support list')).toBeVisible({ timeout: 5_000 });

  // Verify customer identity text and thread actions do not overlap at 390px.
  const headerOverlap = await browser.evaluate(() => {
    const peer = document.querySelector('.im-thread-peer')?.getBoundingClientRect();
    const actions = document.querySelector('.im-thread-actions')?.getBoundingClientRect();
    if (!peer || !actions) return true;
    const horizOverlap = Math.min(peer.right, actions.right) - Math.max(peer.left, actions.left) > 1;
    const vertOverlap = Math.min(peer.bottom, actions.bottom) - Math.max(peer.top, actions.top) > 1;
    return horizOverlap && vertOverlap;
  });
  expect(headerOverlap).toBe(false);
});
