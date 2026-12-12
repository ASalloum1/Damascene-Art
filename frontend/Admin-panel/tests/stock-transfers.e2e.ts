import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInStaff } from './support/staffSignIn';

// A warehouse product of the test's own (so Mosaic Mirror keeps its seeded stock) on a transfer
// from the warehouse to a branch, through the admin's real direct-add and transfer routes.
const planFromWarehouse = (browser, productName: string, destination: string, quantity: number, ship: boolean) => browser.evaluate(async ([name, to, amount, send]) => {
  const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
  const headers = { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf };
  const post = async (url, body) => {
    const response = await fetch(url, { method: 'POST', credentials: 'include', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`${url} ${response.status}`);
    return (await response.json()).data;
  };
  const { locations } = (await (await fetch('/api/admin/transfers', { credentials: 'include', headers })).json()).data;
  const warehouse = locations.find((location) => location.system_key === 'central-warehouse');
  const branch = locations.find((location) => location.name === to);
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  const form = new FormData();
  for (const [key, value] of Object.entries({ store_id: warehouse.id, quantity: amount, name, details: 'Transfer fixture.', price: 10 })) form.append(key, String(value));
  form.append('images[]', new Blob([png], { type: 'image/png' }), 'fixture.png');
  const added = await fetch('/api/admin/product-requests/direct-add', { method: 'POST', credentials: 'include', headers, body: form });
  if (!added.ok) throw new Error(`direct-add ${added.status}`);
  const productId = (await added.json()).data.request.resolved_product.id;
  const { transfer } = await post('/api/admin/transfers', { from_store_id: warehouse.id, to_store_id: branch.id, product_id: productId, quantity: amount });
  if (send) await post(`/api/admin/transfers/${transfer.id}/ship`, { idempotency_key: `e2e-ship-${transfer.id}` });
  return { id: transfer.id, reference: transfer.reference, productId };
}, [productName, destination, quantity, ship]);

const deleteProduct = (browser, productId: number) => browser.evaluate(async (id) => {
  const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
  return (await fetch(`/api/admin/products/${id}`, { method: 'DELETE', credentials: 'include', headers: { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf } })).status;
}, productId);

test('an admin sends warehouse stock and sees it held outside available stock', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });

  const navigation = screen.getByRole('navigation');
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'التحويلات').tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();

  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  // The approved window (#130): product search with photos, from/to, quantity and every location's balance.
  await dialog.getByLabel('ابحث عن الصنف بالاسم أو الرقم').fill('Mosaic Mirror');
  await dialog.getByRole('option', /Mosaic Mirror/).tap();
  await dialog.getByLabel('من موقع').selectOption({ label: 'المستودع المركزي' });
  await dialog.getByLabel('إلى موقع').selectOption({ label: 'Damascene Art Downtown' });
  await dialog.getByLabel('الكمية').fill('1');
  await expect(dialog.getByText(/المتاح من المستودع المركزي: 7 قطعة/)).toBeVisible();
  await expect(dialog.getByRole('region', 'أرصدة الصنف المختار')).toContainText('Damascene Art Downtown');
  await dialog.getByRole('button', 'إنشاء تحويل').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // Another journey in this database may send between the same two places, so take the newest transfer.
  const reference = await browser.evaluate(async () => (await (await fetch('/api/admin/transfers', { credentials: 'include', headers: { Accept: 'application/json' } })).json())
    .data.transfers.reduce((latest, item) => (item.id > latest.id ? item : latest)).reference);
  const transfer = main.getByRole('article', `التحويل ${reference}`);
  await expect(transfer).toContainText('من المستودع المركزي');
  await expect(transfer.getByLabel('مسار Mosaic Mirror')).toContainText('Damascene Art Downtown');
  await expect(transfer).toContainText('بانتظار تأكيد المرسل');
  await transfer.getByRole('button', 'تأكيد إرسال 1 قطعة').tap();
  await expect(transfer).toContainText('بالطريق');

  await main.getByText('عرض أرصدة المواقع').click();
  const warehouseRow = main.getByRole('row').filter({ hasText: 'المستودع المركزي' }).filter({ hasText: 'Mosaic Mirror' });
  await expect(warehouseRow).toContainText('7 قطعة');
  await expect(warehouseRow).toContainText('1 قطعة');
  await expect(warehouseRow).toContainText('6 قطعة');

  await browser.setViewport({ width: 390, height: 844 });
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('stock-transfers-admin-mobile');

  // #157: the tab follows the English preference, left to right, with 0–9 digits.
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await app.open('/products?tab=transfers');
  await expect(main.getByRole('heading', 'Stock Transfers', { level: 2 })).toBeVisible({ timeout: 15_000 });
  const englishTransfer = main.getByRole('article', `Transfer ${reference}`);
  await expect(englishTransfer).toContainText('In Transit');
  await expect(englishTransfer).toContainText('Qty: 1 pcs');
  await expect(englishTransfer).toContainText('From المستودع المركزي');
  await expect(await browser.evaluate(() => getComputedStyle(document.querySelector('section[aria-labelledby="stock-transfers-heading"]')).direction)).toBe('ltr');
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

// #243: the admin, as the warehouse's sender, reports stock found on a warehouse transfer in shortage.
test('an admin reports found stock on a warehouse transfer in shortage, then approves releasing it', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `Found Stock Lantern ${Date.now()}`;

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/products?tab=transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible({ timeout: 15_000 });
  const sent = await planFromWarehouse(browser, productName, 'Damascene Art Downtown', 3, true);

  // Downtown's manager counts only 1 of the 3, which leaves 2 in shortage.
  await app.open('/api/staff/me');
  await signInStaff(browser, credentials.user('manager'));
  const receipt = await browser.evaluate(async (id) => {
    const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    return (await fetch(`/api/store-manager/transfers/${id}/receipt`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf },
      body: JSON.stringify({ quantity: 1, idempotency_key: `e2e-receipt-${id}` }),
    })).status;
  }, sent.id);
  expect(receipt).toBe(200);
  await signInStaff(browser, credentials.user('admin'));

  await app.open('/products?tab=transfers');
  const transfer = main.getByRole('article', `التحويل ${sent.reference}`);
  await expect(transfer).toContainText('نقص قيد التحقق', { timeout: 15_000 });
  await expect(transfer).toContainText('باقي 2 قطعة');
  await expect(transfer.getByRole('button', 'إبلاغ عن كمية وُجدت')).toBeVisible();
  await transfer.getByLabel('الكمية التي وُجدت في المستودع').fill('2');
  await transfer.getByRole('button', 'إبلاغ عن كمية وُجدت').tap();

  // The report opens the release step; nothing is left to report or record as lost.
  await expect(transfer.getByRole('button', 'اعتماد فك الحجز')).toBeVisible({ timeout: 10_000 });
  await expect(transfer.getByRole('button', 'إبلاغ عن كمية وُجدت')).toHaveCount(0);
  await expect(transfer.getByRole('button', 'تسجيل فاقد')).toHaveCount(0);
  await transfer.getByRole('button', 'اعتماد فك الحجز').tap();
  await expect(transfer).toContainText('أُغلقت المتابعة', { timeout: 10_000 });
  await transfer.getByText(/^سجل الحركة/).click();
  await expect(transfer).toContainText('أبلغ عن العثور على 2 قطعة');
  await expect(transfer).toContainText('اعتمد فك 2 قطعة');
});

// #243: a transfer still awaiting its sender can be cancelled, which unblocks deleting its product.
test('an admin cancels a transfer awaiting its sender, and its product can be deleted again', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `Cancelled Transfer Vase ${Date.now()}`;

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/products?tab=transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible({ timeout: 15_000 });
  const planned = await planFromWarehouse(browser, productName, 'Damascene Art Coast', 2, false);
  // The open transfer blocks deleting its product.
  expect(await deleteProduct(browser, planned.productId)).toBe(422);

  await app.open('/products?tab=transfers');
  const transfer = main.getByRole('article', `التحويل ${planned.reference}`);
  await expect(transfer).toContainText('بانتظار تأكيد المرسل', { timeout: 15_000 });
  await expect(transfer.getByRole('button', 'إلغاء التحويل')).toBeVisible();

  // A refusal (the warehouse sent it from another tab) reads in Arabic, never the server's English.
  const cancelRoute = '**/api/admin/transfers/*/cancel';
  await browser.route(cancelRoute, async (route) => {
    await route.fulfill({ status: 409, json: { message: 'Only a transfer awaiting its sender can be cancelled.', error_code: 'transfer.not_cancellable' } });
  });
  await transfer.getByRole('button', 'إلغاء التحويل').tap();
  const confirm = screen.getByRole('dialog', 'إلغاء التحويل');
  await expect(confirm).toContainText(planned.reference);
  await confirm.getByRole('button', 'إلغاء التحويل').tap();
  // #243 item 9: an operation error is a Toast, never a line inside the page.
  const refusal = screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'لم يعد ممكنًا إلغاؤه' });
  await expect(refusal).toBeVisible({ timeout: 10_000 });
  await expect(main).not.toContainText('لم يعد ممكنًا إلغاؤه');
  await expect(screen.getByRole('region', 'الإشعارات')).not.toContainText('Only a transfer awaiting');
  await browser.unroute(cancelRoute);

  await transfer.getByRole('button', 'إلغاء التحويل').tap();
  await screen.getByRole('dialog', 'إلغاء التحويل').getByRole('button', 'إلغاء التحويل').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(transfer).toContainText('أُلغي التحويل', { timeout: 10_000 });
  // The badge's dot is painted from a token the Admin app defines (an undefined one leaves it blank).
  const dotColor = await browser.evaluate((id) => {
    const dot = document.querySelector(`[data-transfer-id="${id}"] [class*="statusDot"]`);
    return dot ? getComputedStyle(dot).backgroundColor : 'missing';
  }, planned.id);
  expect(dotColor).not.toBe('missing');
  expect(dotColor).not.toBe('rgba(0, 0, 0, 0)');
  await expect(transfer.getByRole('button', /تأكيد إرسال/)).toHaveCount(0);
  await expect(transfer.getByRole('button', 'إلغاء التحويل')).toHaveCount(0);

  await app.open('/products?tab=transfers');
  await expect(transfer).toContainText('أُلغي التحويل', { timeout: 15_000 });
  await transfer.getByText(/^سجل الحركة/).click();
  await expect(transfer).toContainText('ألغى التحويل');
  expect(await deleteProduct(browser, planned.productId)).toBe(200);
});
