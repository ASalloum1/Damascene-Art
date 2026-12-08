import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

test('an admin hands off only the warehouse allocation for an online order', { session: 'admin' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  await screen.getByRole('navigation').getByRole('button', 'طلبات الزبائن').tap();
  await expect(main.getByRole('heading', 'تجهيز حصص المستودع', { level: 1 })).toBeVisible();
  const task = main.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await expect(task).toContainText('Fulfillment Test Bowl');
  await expect(task).toContainText('المتجر الإلكتروني');
  await expect(main.getByText('customer1@example.com')).toHaveCount(0);
  await expect(main.getByText('Damascene Art Downtown')).toHaveCount(0);

  await task.getByRole('button', 'تسجيل التسليم إلى الأونلاين').tap();
  await expect(task.getByText('بالطريق إلى الأونلاين')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);

  // Open Messages -> Fulfillment tasks -> Open task card must navigate directly to and focus this exact allocation card!
  await screen.getByRole('navigation').getByRole('button', /الرسائل/).tap();
  await screen.getByRole('button', 'رسائل مهام التجهيز').tap();
  await screen.getByRole('button', /DA-E2E-70-001/).first().tap();
  // The page shows its heading before the task list arrives, and marks and focuses the card
  // only once the list is in. Hold the list, as a slow server would, so the check waits for it.
  const releaseList = deferred();
  await browser.route('**/api/admin/order-fulfillment-tasks', async (route) => {
    await releaseList.promise;
    await route.continue();
  });
  try {
    await screen.getByRole('button', 'فتح بطاقة المهمة').tap();
    await expect(main.getByRole('heading', 'تجهيز حصص المستودع', { level: 1 })).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText('جارٍ تحميل حصص المستودع...')).toBeVisible();
  } finally {
    releaseList.resolve();
  }
  await expect.poll(() => browser.evaluate(() => {
    const focused = document.querySelector<HTMLElement>('article[data-focused="true"]');
    return Boolean(focused && focused.id.startsWith('dashboard-allocation-') && focused.textContent?.includes('DA-E2E-70-001'));
  }), { message: 'the task card opened from Messages was not marked as focused' }).toBe(true);
});
