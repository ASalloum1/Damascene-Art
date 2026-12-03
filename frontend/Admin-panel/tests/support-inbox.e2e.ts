import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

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

  // Switch to Customer support tab and start a proactive thread with a registered customer.
  await screen.getByRole('tab', /دعم الزبائن/).tap();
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
