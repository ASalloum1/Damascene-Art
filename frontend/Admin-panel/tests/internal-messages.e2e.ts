import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const fixtureImagePath = path.join(currentDir, '../../store-manager-dashboard/tests/fixtures/product-request.png');

test('admin uses internal conversations tab with live Reverb, image attachment, AR/EN, dark mode and mobile viewport', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await expect(screen.getByRole('navigation')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('button', /الرسائل/).tap();
  await expect(screen.getByRole('tab', 'المحادثات الداخلية')).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByRole('tab', 'دعم الزبائن')).toBeVisible();
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });

  await screen.getByRole('button', 'محادثة جديدة').tap();
  await expect(screen.getByText('اختر مديراً نشطاً')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('button', /مدير فرع/).first().tap();
  await expect(screen.getByText('سجل خاص ثابت')).toBeVisible({ timeout: 10_000 });

  const messageText = 'Admin stock audit note 2026';
  const sendPromise = browser.waitForResponse(/\/api\/staff\/internal-conversations\/\d+\/messages$/);
  await screen.getByLabel('ملف الصورة المرفقة').setInputFiles(fixtureImagePath);
  await screen.getByLabel('نص الرسالة').fill(messageText);
  await screen.getByRole('button', 'إرسال').tap();
  const sendResponse = await sendPromise;
  expect(sendResponse.status).toBe(201);

  await expect(screen.getByText(messageText).first()).toBeVisible({ timeout: 10_000 });
  const hasPrivateImage = await browser.evaluate(() => {
    const img = document.querySelector<HTMLImageElement>('.im-msg-image');
    return Boolean(img && img.src.includes('/api/staff/internal-conversations/'));
  });
  expect(hasPrivateImage).toBe(true);

  // Verify keyboard-accessible image preview: Enter opens lightbox with focus on close button, Escape closes & returns focus.
  const imgBtn = screen.getByRole('button', /فتح معاينة الصورة/).first();
  await expect(imgBtn).toBeVisible({ timeout: 5_000 });
  await browser.evaluate(() => {
    const btn = document.querySelector<HTMLButtonElement>('.im-msg-image-btn');
    btn?.focus();
    btn?.click();
  });
  const lightbox = screen.getByRole('dialog', 'معاينة الصورة');
  await expect(lightbox).toBeVisible({ timeout: 5_000 });
  const closeBtnFocused = await browser.evaluate(async () => {
    const start = Date.now();
    while (Date.now() - start < 3_000) {
      if (document.activeElement?.getAttribute('aria-label') === 'إغلاق معاينة الصورة') return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  });
  expect(closeBtnFocused).toBe(true);
  await browser.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  await expect(lightbox).toHaveCount(0);
  const focusReturned = await browser.evaluate(async () => {
    const start = Date.now();
    while (Date.now() - start < 3_000) {
      if (document.activeElement?.classList.contains('im-msg-image-btn')) return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  });
  expect(focusReturned).toBe(true);

  // Switch to English + Dark + Mobile 390x844 via approved header Account Menu (no duplicate page-local controls).
  const duplicatePrefCount = await browser.evaluate(() => document.querySelectorAll('.im-shell .auth-preferences').length);
  expect(duplicatePrefCount).toBe(0);
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Appearance').selectOption({ value: 'dark' });
  await screen.getByRole('button', 'Account menu').tap();
  await expect(screen.getByRole('tab', 'Internal conversations')).toBeVisible({ timeout: 5_000 });
  await expect(screen.getByRole('tab', 'Customer support')).toBeVisible();

  const subtabsBg = await browser.evaluate(() => {
    const el = document.querySelector('.im-subtabs');
    return el ? getComputedStyle(el).backgroundColor : '';
  });
  expect(subtabsBg).not.toBe('rgba(0, 0, 0, 0)');
  expect(subtabsBg).not.toBe('transparent');

  await browser.setViewport({ width: 390, height: 844 });
  await expect(screen.getByRole('button', 'Back to conversations')).toBeVisible({ timeout: 5_000 });
});

// #243: a failed request shows the panel's Arabic copy, never the server's English text.
test('the internal and fulfillment panels explain a failed load in Arabic, never in the server text', { session: 'admin' }, async ({ app, browser, screen }) => {
  const failures = { internal: true, fulfillment: true };
  const serverText = { internal: 'Unable to retrieve internal conversations right now.', fulfillment: 'Unable to retrieve fulfillment messages right now.' };
  const listRoute = /\/api\/staff\/(internal-conversations|fulfillment-messages)(\?|$)/;
  await browser.route(listRoute, async (route) => {
    const { pathname } = new URL(route.request.url);
    const kind = pathname.endsWith('/fulfillment-messages') ? 'fulfillment' : 'internal';
    if (route.request.method === 'GET' && failures[kind]) {
      await route.fulfill({ status: 503, json: { message: serverText[kind] } });
      return;
    }
    await route.continue();
  });

  await app.open('/messages');
  const banner = screen.getByRole('alert').filter({ hasText: 'إعادة المحاولة' });
  await expect(banner).toContainText('تعذّر تحميل المحادثات.', { timeout: 15_000 });
  await expect(screen.getByText(serverText.internal)).toHaveCount(0);
  failures.internal = false;
  await banner.getByRole('button', 'إعادة المحاولة').tap();
  await expect(banner).toHaveCount(0);

  await screen.getByRole('button', 'رسائل مهام التجهيز').tap();
  await expect(banner).toContainText('تعذّر تحميل رسائل التجهيز.', { timeout: 10_000 });
  await expect(screen.getByText(serverText.fulfillment)).toHaveCount(0);
  failures.fulfillment = false;
  await banner.getByRole('button', 'إعادة المحاولة').tap();
  await expect(banner).toHaveCount(0);
  await browser.unroute(listRoute);
});
