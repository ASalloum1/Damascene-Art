import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { choosePreference } from './support/staffShell.ts';
import { browserApi, signInStaff, switchStaff } from './support/staffSignIn';

test('the online manager dispatches inline and the receiving branch refunds the courier price', async ({ app, browser, screen }) => {
  const number = 'DA-E2E-70-001';
  const manager = credentials.user('manager');
  const main = screen.getByRole('main');
  await signInStaff({ app, browser, screen }, manager);
  const tasks = '/api/store-manager/order-fulfillment-tasks';
  const task = (await browserApi(browser, tasks)).payload.data.tasks.find((row) => row.order_number === number);
  expect((await browserApi(browser, `${tasks}/${task.id}/handoff`, 'POST')).status).toBe(200);
  await switchStaff({ app, browser, screen }, credentials.user('online'));
  const orders = '/api/online-manager/orders';
  const order = (await browserApi(browser, orders)).payload.data.orders.find((row) => row.order_number === number);
  for (const allocation of order.items[0].allocations) {
    expect((await browserApi(browser, `${orders}/${order.id}/allocations/${allocation.id}/receive`, 'POST')).status).toBe(200);
  }

  await app.open('/store/');
  await choosePreference(screen, 'اللغة', 'English');
  const ready = main.getByTestId('dashboard-task-orders_ready_to_ship').filter({ hasText: number });
  await ready.getByRole('button', /DA-E2E-70-001/).tap();
  const ship = ready.getByRole('button', 'Confirm Shipment');
  await expect(ship).toBeDisabled();
  const price = ready.getByLabel('Agreed shipping price in USD');
  await price.fill('0.001');
  await expect(ship).toBeDisabled();
  await browser.keyboard.press('Tab');
  const error = screen.getByRole('region', 'Notifications').getByRole('alert').filter({ hasText: 'shipping price' });
  await expect(error).toBeVisible();
  await expect(error.getByRole('button')).toHaveCount(1);
  await error.getByRole('button', 'Dismiss notification').tap();
  await price.fill('7.50');
  await expect(ship).toBeEnabled();
  await app.screenshot('inline-courier-price');
  await ship.tap();
  await expect(ready).toHaveCount(0);
  await expect(browser).toHaveURL('/store/');
  const shipped = (await browserApi(browser, `${orders}/${order.id}`)).payload.data.order;
  expect(shipped.status).toBe('shipped');
  expect(shipped.shipping.agreed_shipping_price).toBe(7.5);
  expect(shipped.total).toBe(190);

  await choosePreference(screen, 'Language', 'العربية');
  await switchStaff({ app, browser, screen }, credentials.user('admin'));
  expect((await browserApi(browser, `/api/admin/orders/${order.id}/status`, 'POST', { status: 'completed' })).status).toBe(200);
  await switchStaff({ app, browser, screen }, manager);
  await app.open('/store/returns?section=receipt');
  await main.getByLabel('رقم الطلب من إيصال الزبون').fill(number);
  await main.getByRole('button', 'فتح الطلب').tap();
  await main.getByRole('button', 'تحديد الكل').tap();
  for (const ordinal of [1, 2]) {
    const piece = `Fulfillment Test Bowl، القطعة ${ordinal}`;
    await main.getByRole('button', `سليمة ${piece}`).tap();
    await main.getByRole('button', `قبول الإرجاع ${piece}`).tap();
  }
  await main.getByRole('button', 'تأكيد القرار').tap();
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  const payment = refund.getByLabel(/^المبلغ المُعاد للزبون/);
  const pay = refund.getByRole('button', 'ردّ المبلغ');
  await payment.fill('197.50');
  await expect(pay).toBeDisabled();
  await browser.keyboard.press('Tab');
  const overpayment = screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'إجمالي الفاتورة' });
  await expect(overpayment).toBeVisible();
  await expect(refund.getByText(/يجب ألّا يتجاوز/)).toHaveCount(0);
  await overpayment.getByRole('button', 'إغلاق الإشعار').tap();
  await refund.getByLabel('سبب الإرجاع').selectOption({ label: 'خطأ من المتجر' });
  const summary = refund.getByRole('region', 'ملخّص الصرف');
  await expect(summary.getByText('$7.50')).toHaveAttribute('dir', 'ltr');
  await expect(pay).toBeEnabled();
  await app.screenshot('branch-shipping-refund');
  await pay.tap();
  await expect(refund.getByText('تم تسليم المبلغ وتسجيل الاستلام في المخزون.')).toBeVisible();
  await expect(summary.getByText('$197.50').first()).toBeVisible();
});
