import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

type Order = {
  id: number;
  order_number: string;
  status: string;
  items: Array<{ product_name: string }>;
};
type OpenedOrder = Order & { refusal_destinations: Array<{ name: string; kind: string }> };

// #297 (#300, #301): the online manager ends each shipped parcel. E2EShippedOrdersSeeder ships one
// «Delivery Test Lamp» order and one «Refusal Test Tray» order through checkout and «شحن».
test('the online manager delivers one shipped order and refuses another to a branch', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/orders?tab=orders');
  const main = screen.getByRole('main');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
  const orders: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/online-manager/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  const byProduct = (name: string) => orders.find((order) => order.items.some((item) => item.product_name === name))!;
  const lamp = byProduct('Delivery Test Lamp');
  const tray = byProduct('Refusal Test Tray');
  expect([lamp.status, tray.status]).toEqual(['shipped', 'shipped']);

  // «تم التسليم»: confirm in its popup (owner review 2026-12-19), then the order shows the dated
  // result and no outcome buttons.
  await app.open(`/store/orders?tab=orders&open=${lamp.id}`);
  const delivered = main.getByRole('article', `تفاصيل الطلب ${lamp.order_number}`);
  await expect(delivered.getByRole('heading', 'نتيجة التوصيل')).toBeVisible({ timeout: 15_000 });
  // Refuse sits before deliver (owner review 2026-12-19).
  expect(await browser.evaluate(() =>
    [...document.querySelectorAll('main .delivery-actions .od-actions button')].map((button) => button.textContent?.trim())))
    .toEqual(['رفض عند الاستلام', 'تم التسليم']);
  const deliverButton = delivered.getByRole('button', 'تم التسليم');
  const deliverDialog = screen.getByRole('dialog', `تم التسليم ${lamp.order_number}`);
  // Escape closes the popup and hands focus back to its button.
  await deliverButton.tap();
  await expect(deliverDialog).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(deliverDialog).toHaveCount(0);
  await expect(deliverButton).toBeFocused();
  await deliverButton.tap();
  await expect(deliverDialog.getByText('تأكيد استلام العميل كامل الطلب اليوم؟', { exact: false })).toBeVisible();
  // A failed save keeps the popup open, and its error Toast shows above the popup and its backdrop,
  // not dimmed and inert behind them (ADR 0034): the topmost element at its close X is that X.
  const deliverUrl = new RegExp(`/api/online-manager/orders/${lamp.id}/deliver$`);
  await browser.route(deliverUrl, (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));
  const [failed] = await Promise.all([
    browser.waitForResponse(deliverUrl),
    deliverDialog.getByRole('button', 'تأكيد التسليم').tap(),
  ]);
  expect(failed.status).toBe(500);
  await browser.unroute(deliverUrl);
  const errorToast = screen.getByRole('region', 'الإشعارات').getByRole('alert');
  await expect(errorToast).toBeVisible();
  await expect(deliverDialog).toBeVisible();
  expect(await browser.evaluate(() => {
    const close = document.querySelector('[role="region"] [role="alert"] button[aria-label="إغلاق الإشعار"]')!;
    const box = close.getBoundingClientRect();
    return close.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  })).toBe(true);
  await errorToast.getByRole('button', 'إغلاق الإشعار').tap();
  await expect(errorToast).toHaveCount(0);
  await expect(deliverDialog).toBeVisible();
  const [deliver] = await Promise.all([
    browser.waitForResponse(new RegExp(`/api/online-manager/orders/${lamp.id}/deliver$`)),
    deliverDialog.getByRole('button', 'تأكيد التسليم').tap(),
  ]);
  expect(deliver.status).toBe(200);
  await expect(deliverDialog).toHaveCount(0);
  const deliveredResult = delivered.getByRole('status').filter({ hasText: 'تم التسليم ·' });
  await expect(deliveredResult).toBeVisible({ timeout: 10_000 });
  // The popup and its opener are gone, so focus moves to the result rather than falling to <body>.
  await expect(deliveredResult).toBeFocused();
  await expect(delivered.getByRole('button', 'تم التسليم')).toHaveCount(0);
  await expect(delivered.getByRole('button', 'رفض عند الاستلام')).toHaveCount(0);

  // «رفض عند الاستلام» through the prototype's link: it opens the first shipped order's refusal form,
  // now in a popup (owner review 2026-12-19).
  await app.open('/store/orders?tab=orders&open=refuse');
  const refused = main.getByRole('article', `تفاصيل الطلب ${tray.order_number}`);
  const refuseDialog = screen.getByRole('dialog', `رفض عند الاستلام ${tray.order_number}`);
  await expect(refuseDialog.getByRole('group', 'سبب رفض الطرد كاملاً')).toBeVisible({ timeout: 15_000 });
  await refuseDialog.getByRole('button', 'تسجيل الرفض').tap();
  await expect(refuseDialog.getByRole('alert').filter({ hasText: 'اختر سبب الرفض' })).toBeVisible();
  await expect(refuseDialog.getByRole('alert').filter({ hasText: 'حدّد مكان الاستلام' })).toBeVisible();
  await refuseDialog.getByRole('radio', 'بلا عيب').tap();
  await expect(refuseDialog.getByText('يدفع العميل أجرة الشحن للمندوب', { exact: false })).toBeVisible();
  const destination = refuseDialog.getByRole('combobox', 'مكان استلام الطرد');
  // The online store first, then each active branch; never the warehouse.
  const { refusal_destinations: destinations }: OpenedOrder = await browser.evaluate(async (id) =>
    (await (await fetch(`/api/online-manager/orders/${id}`, { headers: { Accept: 'application/json' } })).json()).data.order, tray.id);
  const branches = destinations.filter((item) => item.kind === 'physical').map((item) => item.name);
  expect(branches).toContain('Damascene Art Downtown');
  const options = await browser.evaluate(() =>
    [...document.querySelectorAll('main select[name="destination"] option')].map((option) => option.textContent));
  expect(options).toEqual(['اختر الموقع', 'المتجر الإلكتروني', ...branches]);
  expect(options).not.toContain('المستودع المركزي');
  // The chosen branch closes between opening and submitting. Simulate its 422 and remove
  // just that branch from the opened order when it is read again.
  const closed = branches.find((name) => name !== 'Damascene Art Downtown')!;
  expect(closed).toBeTruthy();
  await destination.selectOption({ label: closed });
  const refuseUrl = new RegExp(`/api/online-manager/orders/${tray.id}/refuse$`);
  const orderUrl = new RegExp(`/api/online-manager/orders/${tray.id}$`);
  await browser.route(orderUrl, async (route) => {
    const response = await route.fetch();
    const body = await response.json<{ data: { order: OpenedOrder } }>();
    body.data.order.refusal_destinations = body.data.order.refusal_destinations.filter((item) => item.name !== closed);
    await route.fulfill({ status: response.status, json: body });
  });
  await browser.route(refuseUrl, (route) => route.fulfill({
    status: 422, json: { errors: { destination_store_id: ['Choose the online store or an active branch.'] } },
  }));
  await refuseDialog.getByRole('button', 'تسجيل الرفض').tap();
  await expect(destination).toHaveAttribute('aria-invalid', 'true');
  await expect(destination).toBeFocused();
  await expect(refuseDialog.getByRole('alert')).toHaveText('اختر المتجر الإلكتروني أو فرعاً نشطاً.');
  expect(await browser.evaluate(() => {
    const field = document.querySelector('select[name="destination"]')!;
    return document.getElementById(field.getAttribute('aria-describedby') ?? '')?.textContent;
  })).toBe('اختر المتجر الإلكتروني أو فرعاً نشطاً.');
  await expect(errorToast).toHaveCount(0);
  await expect(destination.getByRole('option', closed)).toHaveCount(0);
  await expect(destination).toHaveValue('');
  await browser.unroute(refuseUrl);
  await destination.selectOption({ label: 'Damascene Art Downtown' });
  await expect(refuseDialog.getByRole('alert')).toHaveCount(0);
  await refuseDialog.getByLabel('ملاحظة اختيارية').fill('الزبون غيّر رأيه عند الباب');
  const [refuse] = await Promise.all([
    browser.waitForResponse(new RegExp(`/api/online-manager/orders/${tray.id}/refuse$`)),
    refuseDialog.getByRole('button', 'تسجيل الرفض').tap(),
  ]);
  expect(refuse.status).toBe(200);
  await expect(refuseDialog).toHaveCount(0);
  const refusedResult = refused.getByRole('status').filter({ hasText: 'مرفوض عند الاستلام ·' });
  await expect(refusedResult).toBeVisible({ timeout: 10_000 });
  await expect(refusedResult).toBeFocused();
  await expect(refusedResult).toContainText('بلا عيب');
  await expect(refusedResult).toContainText('Damascene Art Downtown');
  await expect(refusedResult.getByText('الزبون غيّر رأيه عند الباب')).toHaveAttribute('dir', 'auto');
  await expect(refused.getByRole('button', 'رفض عند الاستلام')).toHaveCount(0);
  await app.screenshot('online-order-refused-desktop');

  // Both outcomes are saved: a fresh load shows each result and each order's new status.
  await app.open(`/store/orders?tab=orders&open=${lamp.id}`);
  await expect(main.getByRole('article', `تفاصيل الطلب ${lamp.order_number}`).getByRole('status').filter({ hasText: 'تم التسليم ·' })).toBeVisible({ timeout: 15_000 });
  const saved: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/online-manager/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  expect(saved.filter((order) => [lamp.id, tray.id].includes(order.id)).map((order) => [order.id, order.status]))
    .toEqual(expect.arrayContaining([[lamp.id, 'completed'], [tray.id, 'refused']]));
});
