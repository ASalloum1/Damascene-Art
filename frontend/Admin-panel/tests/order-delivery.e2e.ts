import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

type Order = { id: number; order_number: string; status: string; items: Array<{ product_name: string }> };

// #297 (owner decision 2026-12-18): the Admin records «تم التسليم» from the order window, on a
// shipped order only, like the online manager; refusing stays the online manager's.
// E2EShippedOrdersSeeder ships the «Delivery Test Lamp» order through checkout and «شحن».
test('the admin records delivery of a shipped order from its order window', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders?tab=all-orders');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tab', 'كل الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const orders: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  const lamp = orders.find((order) => order.items.some((item) => item.product_name === 'Delivery Test Lamp'))!;
  expect(lamp.status).toBe('shipped');

  await app.open(`/orders?tab=all-orders&order=${lamp.id}`);
  const dialog = screen.getByRole('dialog', `الطلب ${lamp.order_number}`);
  await expect(dialog.getByRole('heading', 'نتيجة التوصيل')).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole('button', 'رفض عند الاستلام')).toHaveCount(0);
  // The confirmation is a popup over the order window (owner review 2026-12-19); Escape closes only
  // the popup.
  const deliverButton = dialog.getByRole('button', 'تم التسليم');
  const confirm = screen.getByRole('dialog', `تم التسليم ${lamp.order_number}`);
  await deliverButton.tap();
  await expect(confirm).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(deliverButton).toBeFocused();
  await deliverButton.tap();
  await expect(confirm.getByText('تأكيد استلام العميل كامل الطلب اليوم؟', { exact: false })).toBeVisible();
  // A saved delivery must not leave the former action available if the list refresh fails.
  const listUrl = /\/api\/admin\/orders$/;
  await browser.route(listUrl, (route) => route.fulfill({ status: 500, json: {} }));
  const [response] = await Promise.all([
    browser.waitForResponse(new RegExp(`/api/admin/orders/${lamp.id}/status$`)),
    confirm.getByRole('button', 'تأكيد التسليم').tap(),
  ]);
  expect(response.status).toBe(200);
  await expect(confirm).toHaveCount(0);
  const retry = dialog.getByRole('button', 'إعادة المحاولة');
  await expect(retry).toBeVisible();
  await expect(deliverButton).toHaveCount(0);
  await browser.unroute(listUrl);
  await retry.tap();

  // The window refetches its order: the dated result replaces the buttons and the status changes.
  await expect(dialog.getByRole('status').filter({ hasText: 'تم التسليم ·' })).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByRole('button', 'تم التسليم')).toHaveCount(0);
  await expect(dialog.getByRole('heading', 'نتيجة التوصيل')).toHaveCount(0);
  // The header status pill (the only exact «تم التسليم» once the button is gone).
  await expect(dialog.getByText('تم التسليم', { exact: true })).toBeVisible();
  await app.screenshot('admin-order-delivered');

  const saved = await browser.evaluate(async (id) =>
    (await (await fetch(`/api/admin/orders/${id}`, { headers: { Accept: 'application/json' } })).json()).data.order, lamp.id);
  expect(saved.status).toBe('completed');
  expect(saved.delivered_by?.name).toBeTruthy();
  expect(saved.delivered_at).toBeTruthy();
});

// #302: once the online manager receives a refused parcel, the Admin's order window shows who
// received it, when, and each piece's result. E2ERefusedParcelsSeeder refuses the «Inspected Parcel
// Plate» order and receives it at the online store with one intact and one damaged piece.
test('the admin order window shows the inspection of a received refused parcel', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders?tab=all-orders');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tab', 'كل الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const orders: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  const plate = orders.find((order) => order.items.some((item) => item.product_name === 'Inspected Parcel Plate'))!;
  expect(plate.status).toBe('refused');

  await app.open(`/orders?tab=all-orders&order=${plate.id}`);
  const dialog = screen.getByRole('dialog', `الطلب ${plate.order_number}`);
  await expect(dialog.getByRole('heading', `فحص الطرد ${plate.order_number}`)).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText('تم استلام الطرد', { exact: true })).toBeVisible();
  await expect(dialog).toContainText('استلمه Online Manager');
  await expect(dialog.getByRole('radiogroup', 'Inspected Parcel Plate 1').getByRole('radio', 'سليمة')).toBeChecked();
  await expect(dialog.getByRole('radiogroup', 'Inspected Parcel Plate 2').getByRole('radio', 'تالفة')).toBeChecked();
  await expect(dialog.getByRole('radiogroup', 'Inspected Parcel Plate 2').getByRole('radio', 'تالفة')).toBeDisabled();
  await expect(dialog.getByRole('button', 'تأكيد استلام الطرد')).toHaveCount(0);
  await browser.evaluate(() => document.querySelector('[data-parcel-exam]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await app.screenshot('admin-order-parcel-inspection');
});

// ADR 0034: when the window's refetch after an action fails, it shows the load-failure card with
// «إعادة المحاولة» instead of the record it held before. E2EShippedOrdersSeeder also ships the
// «Refusal Test Tray» order, which no other Admin test touches.
test('the admin order window shows the retry card when its refetch fails', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders?tab=all-orders');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tab', 'كل الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
  const orders: Order[] = await browser.evaluate(async () =>
    (await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json()).data.orders);
  const tray = orders.find((order) => order.items.some((item) => item.product_name === 'Refusal Test Tray'))!;
  expect(tray.status).toBe('shipped');

  await app.open(`/orders?tab=all-orders&order=${tray.id}`);
  const dialog = screen.getByRole('dialog', `الطلب ${tray.order_number}`);
  await expect(dialog.getByRole('heading', 'نتيجة التوصيل')).toBeVisible({ timeout: 15_000 });
  await browser.route(new RegExp(`/api/admin/orders/${tray.id}$`), (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Unable to retrieve order right now.' }) }));
  await dialog.getByRole('button', 'تم التسليم').tap();
  await screen.getByRole('dialog', `تم التسليم ${tray.order_number}`).getByRole('button', 'تأكيد التسليم').tap();

  await expect(dialog.getByRole('button', 'إعادة المحاولة')).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByText('تعذّر تحميل السجل', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', 'نتيجة التوصيل')).toHaveCount(0);

  await browser.unroute(new RegExp(`/api/admin/orders/${tray.id}$`));
  await dialog.getByRole('button', 'إعادة المحاولة').tap();
  await expect(dialog.getByRole('status').filter({ hasText: 'تم التسليم ·' })).toBeVisible({ timeout: 10_000 });
});
