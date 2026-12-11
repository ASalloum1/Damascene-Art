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

// #243: allocations the online store received, or that were cancelled after it, show the server's
// Arabic `status_label`, never the raw status key.
test('warehouse fulfillment shows the server status label instead of a raw status key', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const task = (id: number, orderNumber: string, status: string, statusLabel: string) => ({
    id, order_number: orderNumber, order_status: status === 'received' ? 'shipped' : 'cancelled', order_cancelled: status !== 'received',
    product_name: 'Fulfillment Label Bowl', quantity: 1, source_name: 'المستودع المركزي', destination: { name: 'المتجر الإلكتروني' },
    status, status_label: statusLabel, shortage_note: null, messages: [],
  });
  await browser.route('**/api/admin/order-fulfillment-tasks', async (route) => {
    if (route.request.method !== 'GET') {
      await route.continue();
      return;
    }
    await route.fulfill({ status: 200, json: { message: 'Tasks', data: { tasks: [
      task(990001, 'DA-E2E-243-RCV', 'received', 'مستلم لدى الأونلاين'),
      task(990002, 'DA-E2E-243-CRV', 'cancelled_received', 'أُلغي وأعيد إلى رصيد الأونلاين'),
      task(990003, 'DA-E2E-243-CSH', 'cancelled_shortage', 'أُلغي بعد الإبلاغ عن النقص'),
    ] } } });
  });

  await app.open('/orders');
  await expect(main.getByRole('heading', 'تجهيز حصص المستودع', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const card = (orderNumber: string) => main.getByRole('article').filter({ hasText: orderNumber });
  await expect(card('DA-E2E-243-RCV')).toContainText('مستلم لدى الأونلاين');
  await expect(card('DA-E2E-243-CRV')).toContainText('أُلغي وأعيد إلى رصيد الأونلاين');
  await expect(card('DA-E2E-243-CSH')).toContainText('أُلغي بعد الإبلاغ عن النقص');
  await expect(main.getByRole('region', 'حصص تجهيز المستودع')).not.toContainText(/received|cancelled_/);
});
