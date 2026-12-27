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
  await navigation.getByRole('link', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'التحويلات').tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect(main).not.toContainText('الموقع الذي تديره');
  await expect(main).not.toContainText('صلاحية مدير المتاجر: كل الأرصدة');
  // The rule stands behind the «i» beside the page's name.
  await main.getByRole('button', 'شرح هذه الصفحة').tap();
  await expect(screen.getByText(/لكل حركة منشئ، ومرسل فعلي، ومستلم فعلي/)).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(main).not.toContainText('من دون كشف رصيدها');

  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  // Only a transfer started from a product's details has an initial selection.
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('region', 'أرصدة المنتج المختار')).toHaveCount(0);
  await expect(dialog.getByRole('button', 'إنشاء تحويل')).toBeDisabled();
  const field = dialog.getByRole('button', /اختر المنتج/);
  await expect(field.getByText('المنتج', { exact: true })).toBeVisible();
  await field.tap();
  const picker = screen.getByRole('dialog', 'اختيار المنتج');
  const search = picker.getByLabel('ابحث عن المنتج بالاسم أو الرقم');
  await expect(search).toBeFocused();
  await expect(screen.getByRole('dialog')).toHaveCount(1);
  await expect(picker.getByRole('button', 'إنشاء تحويل')).toHaveCount(0);
  await search.fill('no-such-product');
  await expect(picker.getByRole('status')).toContainText('لا يوجد منتج بهذا الاسم أو الرقم.');
  await search.fill('DA-001');
  const mirror = picker.getByRole('option', /Mosaic Mirror/);
  await expect(mirror).toContainText('DA-001');
  await expect(mirror).toHaveAttribute('aria-selected', 'false');
  await expect.poll(() => browser.evaluate(() =>
    [...document.querySelectorAll<HTMLImageElement>('[role="option"] img')].some((img) =>
      img.closest('[role="option"]')?.textContent?.includes('Mosaic Mirror') && img.naturalWidth > 0 && img.clientWidth > 0)
  )).toBe(true);
  await search.press('ArrowDown');
  await expect(mirror).toBeFocused();
  await mirror.press('Enter');
  const selected = dialog.getByRole('button', /Mosaic Mirror/);
  await expect(selected).toBeFocused();
  await expect(selected).toContainText('DA-001');
  await selected.tap();
  await expect(mirror).toHaveAttribute('aria-selected', 'true');
  await picker.getByRole('button', 'رجوع').tap();
  await expect(selected).toBeFocused();
  await dialog.getByLabel('من موقع').selectOption({ label: 'المستودع المركزي' });
  await dialog.getByLabel('إلى موقع').selectOption({ label: 'Damascene Art Downtown' });
  await dialog.getByLabel('من موقع').selectOption({ label: 'Damascene Art Coast' });
  await dialog.getByLabel('من موقع').selectOption({ label: 'المستودع المركزي' });
  expect(await browser.evaluate(() => document.querySelectorAll<HTMLSelectElement>('[role="dialog"] select')[1].selectedOptions[0].textContent)).toBe('Damascene Art Downtown');
  await dialog.getByLabel('الكمية').fill('1');
  await selected.tap();
  await search.fill('Tray');
  await search.press('Escape');
  await expect(selected).toBeFocused();
  await expect(dialog.getByText(/المتاح من المستودع المركزي: 7 قطع/)).toBeVisible();
  await expect(dialog.getByRole('region', 'أرصدة المنتج المختار')).toContainText('Damascene Art Downtown');
  await dialog.getByRole('button', 'إنشاء تحويل').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // Another journey in this database may send between the same two places, so take the newest transfer.
  const reference = await browser.evaluate(async () => (await (await fetch('/api/admin/transfers', { credentials: 'include', headers: { Accept: 'application/json' } })).json())
    .data.transfers.reduce((latest, item) => (item.id > latest.id ? item : latest)).reference);
  // One row in the list; the rest of the transfer stands in a panel beside it (#404).
  const row = main.getByRole('row').filter({ hasText: reference });
  const transfer = screen.getByRole('dialog', 'Mosaic Mirror');
  const toasts = screen.getByRole('region', 'الإشعارات');
  const created = toasts.getByRole('alert').filter({ hasText: `أُنشئ التحويل ${reference}` });
  await expect(created).toBeVisible();
  await expect(created.getByRole('button')).toHaveCount(1);
  await expect(main).not.toContainText(`أُنشئ التحويل ${reference}`);
  await expect(row).toContainText('المستودع المركزي');
  await expect(row).toContainText('Damascene Art Downtown');
  await expect(row).toContainText('بانتظار تأكيد المرسل');
  await expect(row).toContainText('بانتظارك');
  await row.getByRole('button', 'Mosaic Mirror').tap();
  await expect(browser).toHaveURL(/[?&]transfer=\d+/);
  await expect(transfer.getByLabel('مسار Mosaic Mirror')).toContainText('Damascene Art Downtown');
  await expect(transfer.getByRole('button', 'تأكيد إرسال قطعة واحدة')).toBeVisible();
  // Back closes the panel, and the row's button opens it again: what cannot be undone is confirmed there.
  await browser.back();
  await expect(transfer).toHaveCount(0);
  await row.getByRole('button', `إرسال ${reference}`).tap();
  await transfer.getByRole('button', 'تأكيد إرسال قطعة واحدة').tap();
  await expect(toasts.getByRole('alert').filter({ hasText: 'بقيت محجوزة خارج المتاح' })).toBeVisible();
  await transfer.press('Escape');
  await expect(row).toContainText('بالطريق');
  await expect(row).toContainText('بانتظار مدير متجر Damascene Art Downtown ليعدّ الشحنة');
  await expect(main.getByRole('region', 'إشعارات التحويلات')).toHaveCount(0);

  const showBalances = main.getByRole('button', 'عرض أرصدة المواقع');
  await showBalances.tap();
  const balances = screen.getByRole('dialog', 'أرصدة المواقع');
  await expect(balances).toBeFocused();
  await expect(balances.getByRole('columnheader')).toHaveCount(5);
  const warehouseRow = balances.getByRole('row').filter({ hasText: 'المستودع المركزي' }).filter({ hasText: 'Mosaic Mirror' });
  await expect(warehouseRow).toContainText('7 قطع');
  await expect(warehouseRow).toContainText('قطعة واحدة');
  await expect(warehouseRow).toContainText('6 قطع');
  const searchBalances = balances.getByLabel('بحث في أرصدة المواقع');
  for (const term of ['mosaic mirror', 'DA-001', 'QR-DA-001']) {
    await searchBalances.fill(term);
    await expect(warehouseRow).toBeVisible();
    await expect(balances.getByRole('row').filter({ hasText: 'Fulfillment Test Bowl' })).toHaveCount(0);
  }
  await searchBalances.fill('المستودع المركزي');
  await expect(warehouseRow).toBeVisible();
  await expect(balances.getByRole('row').filter({ hasText: 'Downtown' })).toHaveCount(0);
  await searchBalances.fill('no-such-location');
  await expect(balances.getByRole('status')).toContainText('لا توجد أرصدة مطابقة للبحث');
  await balances.getByRole('button', 'مسح البحث').tap();
  await expect(balances.getByRole('row').filter({ hasText: 'Downtown' }).first()).toBeVisible();
  await balances.press('Escape');
  await expect(showBalances).toBeFocused();

  await browser.setViewport({ width: 390, height: 844 });
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('stock-transfers-admin-mobile');

  // #157: the tab follows the English preference, left to right, with 0–9 digits.
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await app.open('/products?tab=transfers');
  await expect(main.getByRole('heading', 'Stock Transfers', { level: 2 })).toBeVisible({ timeout: 15_000 });
  await expect(row).toContainText('In Transit');
  await expect(row).toContainText('Central Warehouse');
  await expect(await browser.evaluate(() => getComputedStyle(document.querySelector('section[aria-labelledby="stock-transfers-heading"]')).direction)).toBe('ltr');
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await row.getByRole('button', 'Mosaic Mirror').tap();
  await expect(transfer).toContainText('1 piece');
  await expect(transfer.getByLabel('Route for Mosaic Mirror')).toContainText('Here now');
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

  // The notice of the shortage opens the transfer itself (#404).
  const transfer = screen.getByRole('dialog', productName);
  await app.open('/notifications');
  await main.getByRole('listitem').filter({ hasText: sent.reference }).filter({ hasText: 'متابعة نقص' }).getByRole('button').first().tap();
  await expect(transfer).toContainText(sent.reference, { timeout: 15_000 });

  await app.open('/products?tab=transfers');
  const row = main.getByRole('row').filter({ hasText: sent.reference });
  await expect(row).toContainText('نقص قيد التحقق', { timeout: 15_000 });
  await expect(row).toContainText('وصل 1، ناقص 2');
  await row.getByRole('button', `متابعة النقص ${sent.reference}`).tap();
  await expect(transfer.getByRole('button', 'إبلاغ عن كمية وُجدت')).toBeVisible();
  const found = transfer.getByLabel('الكمية التي وُجدت في المستودع');
  await found.fill('3');
  await expect(transfer.getByRole('alert')).toContainText('بين 1 و2');
  await expect(transfer.getByRole('button', 'إبلاغ عن كمية وُجدت')).toBeDisabled();
  await found.fill('2');
  // Closing the panel asks before the typed quantity goes.
  await browser.keyboard.press('Escape');
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(found).toHaveValue('2');
  await transfer.getByRole('button', 'إبلاغ عن كمية وُجدت').tap();

  // The report opens the release step; nothing is left to report or record as lost.
  await expect(transfer.getByRole('button', 'اعتماد الكمية الموجودة')).toBeVisible({ timeout: 10_000 });
  await expect(transfer.getByRole('button', 'إبلاغ عن كمية وُجدت')).toHaveCount(0);
  await expect(transfer.getByRole('button', 'تسجيل فاقد')).toHaveCount(0);
  await transfer.getByRole('button', 'اعتماد الكمية الموجودة').tap();
  await expect(transfer).toContainText('أُغلقت المتابعة', { timeout: 10_000 });
  const history = transfer.getByRole('region', 'سجل الحركة');
  await expect(history).toContainText('أبلغ عن العثور على قطعتين');
  await expect(history).toContainText('اعتمد فك قطعتين');
  await browser.keyboard.press('Escape');
  await expect(transfer).toHaveCount(0);
  await expect(row).toContainText('وصل 1، وُجد 2');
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
  const row = main.getByRole('row').filter({ hasText: planned.reference });
  const transfer = screen.getByRole('dialog', productName);
  await expect(row).toContainText('بانتظار تأكيد المرسل', { timeout: 15_000 });
  await row.getByRole('button', productName).tap();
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
  await expect(transfer).not.toContainText('لم يعد ممكنًا إلغاؤه');
  await expect(screen.getByRole('region', 'الإشعارات')).not.toContainText('Only a transfer awaiting');
  await browser.unroute(cancelRoute);

  await transfer.getByRole('button', 'إلغاء التحويل').tap();
  await screen.getByRole('dialog', 'إلغاء التحويل').getByRole('button', 'إلغاء التحويل').tap();
  await expect(screen.getByRole('dialog', 'إلغاء التحويل')).toHaveCount(0, { timeout: 10_000 });
  await expect(transfer).toContainText('أُلغي التحويل', { timeout: 10_000 });
  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: `أُلغي التحويل ${planned.reference}. لم تتحرك أي كمية.` })).toBeVisible();
  await expect(transfer).not.toContainText(`أُلغي التحويل ${planned.reference}`);
  // A cancelled transfer reads as closed and neutral: a grey tag, painted from a token that the Admin app defines.
  const tagColor = await browser.evaluate((id) => {
    const tag = document.querySelector(`#dashboard-transfer-${id} td:nth-child(4) > span`);
    return tag ? getComputedStyle(tag).backgroundColor : 'missing';
  }, planned.id);
  expect(tagColor).not.toBe('missing');
  expect(tagColor).not.toBe('rgba(0, 0, 0, 0)');
  await expect(transfer.getByRole('button', /تأكيد إرسال/)).toHaveCount(0);
  await expect(transfer.getByRole('button', 'إلغاء التحويل')).toHaveCount(0);

  await app.open('/products?tab=transfers');
  await expect(row).toContainText('أُلغي التحويل', { timeout: 15_000 });
  await row.getByRole('button', productName).tap();
  await expect(transfer.getByRole('region', 'سجل الحركة')).toContainText('ألغى التحويل');
  expect(await deleteProduct(browser, planned.productId)).toBe(200);
});

// #404: a year of work holds hundreds of finished transfers. They come a page at a time under the open ones,
// and the server searches in all of them.
test('#404 finished transfers come a page at a time, and a search and a link reach the ones not shown yet', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `Finished Transfer Vase ${Date.now()}`;
  const rowOf = (reference: string) => main.getByRole('row').filter({ hasText: reference });

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/products?tab=transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible({ timeout: 15_000 });
  const first = await planFromWarehouse(browser, productName, 'Damascene Art Coast', 1, false);
  // One more than a page, all of them cancelled, the first of them first, so it stands last.
  const finished = await browser.evaluate(async ([firstId, productId]) => {
    const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf };
    const send = async (url, body) => {
      const response = await fetch(url, { method: 'POST', credentials: 'include', headers, body: JSON.stringify(body) });
      if (!response.ok) throw new Error(`${url} ${response.status}`);
      return (await response.json()).data.transfer;
    };
    const { transfers } = (await (await fetch('/api/admin/transfers?open=1', { credentials: 'include', headers })).json()).data;
    const { from, to } = transfers.find(({ id }) => id === firstId);
    await send(`/api/admin/transfers/${firstId}/cancel`, { idempotency_key: `e2e-cancel-${firstId}` });
    for (let count = 0; count < 25; count += 1) {
      const { id } = await send('/api/admin/transfers', { from_store_id: from.id, to_store_id: to.id, product_id: productId, quantity: 1 });
      await send(`/api/admin/transfers/${id}/cancel`, { idempotency_key: `e2e-cancel-${id}` });
    }
    return (await (await fetch('/api/admin/transfers/finished?per_page=1', { credentials: 'include', headers })).json()).data.page.remaining + 1;
  }, [first.id, first.productId]);

  await app.open('/products?tab=transfers&status=done');
  const rows = main.getByRole('row').filter({ hasText: /TR-\d+/ });
  await expect(rows).toHaveCount(25, { timeout: 15_000 });
  await expect(main.getByRole('button', `منتهية ${finished}`)).toBeVisible();
  await expect(rowOf(first.reference)).toHaveCount(0);
  await main.getByRole('button', `عرض المزيد (بقي ${finished - 25})`).tap();
  await expect(rowOf(first.reference)).toContainText('أُلغي التحويل', { timeout: 10_000 });
  await expect(rows).toHaveCount(Math.min(finished, 50));

  // A word finds what no page has shown yet.
  await browser.reload();
  await expect(rows).toHaveCount(25, { timeout: 15_000 });
  await main.getByRole('searchbox', 'بحث في التحويلات').fill(first.reference);
  await expect(rows).toHaveCount(1, { timeout: 10_000 });
  await expect(rowOf(first.reference)).toBeVisible();

  // So does a link, while the list stays on its first page.
  await app.open(`/products?tab=transfers&status=done&transfer=${first.id}`);
  await expect(screen.getByRole('dialog', productName)).toContainText(first.reference, { timeout: 15_000 });
  expect(await browser.evaluate(() => document.querySelectorAll('tr[data-row]').length)).toBe(25);
});

// #243 (16.7): the admin cancels a transfer allocated to a restock request; the request line opens
// again for the quantity that will not arrive, and the product can be deleted again.
test('an admin cancels a restock transfer and its request line opens again', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `Restock Cancel Lamp ${Date.now()}`;

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/products?tab=transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible({ timeout: 15_000 });
  const added = await browser.evaluate(async (name) => {
    const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const headers = { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf };
    const { locations } = (await (await fetch('/api/admin/transfers', { credentials: 'include', headers })).json()).data;
    const warehouse = locations.find((location) => location.system_key === 'central-warehouse');
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    const form = new FormData();
    for (const [key, value] of Object.entries({ store_id: warehouse.id, quantity: 5, name, details: 'Restock fixture.', price: 10 })) form.append(key, String(value));
    form.append('images[]', new Blob([png], { type: 'image/png' }), 'fixture.png');
    const response = await fetch('/api/admin/product-requests/direct-add', { method: 'POST', credentials: 'include', headers, body: form });
    if (!response.ok) throw new Error(`direct-add ${response.status}`);
    return { productId: (await response.json()).data.request.resolved_product.id, warehouseId: warehouse.id };
  }, productName);

  // Downtown's manager asks the admin for 2.
  await app.open('/api/staff/me');
  await signInStaff(browser, credentials.user('manager'));
  const request = await browser.evaluate(async (productId) => {
    const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const response = await fetch('/api/store-manager/product-requests', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf },
      body: JSON.stringify({ type: 'restock', items: [{ product_id: productId, quantity: 2 }] }),
    });
    if (response.status !== 201) throw new Error(`restock ${response.status}`);
    const { request: created } = (await response.json()).data;
    return { number: created.number, lineId: created.lines[0].id };
  }, added.productId);
  await signInStaff(browser, credentials.user('admin'));

  // The admin fulfils the line from the warehouse.
  const transferReference = await browser.evaluate(async ([lineId, warehouseId]) => {
    const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const response = await fetch(`/api/admin/product-requests/restock/${lineId}/allocations`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf },
      body: JSON.stringify({ source_store_id: warehouseId, quantity: 2, idempotency_key: `e2e-restock-${lineId}` }),
    });
    if (response.status !== 201) throw new Error(`allocate ${response.status}`);
    return (await response.json()).data.allocation.transfer.reference;
  }, [request.lineId, added.warehouseId]);
  const lineState = () => browser.evaluate(async (lineId) => {
    const requests = (await (await fetch('/api/admin/product-requests', { credentials: 'include', headers: { Accept: 'application/json' } })).json()).data.requests;
    const line = requests.flatMap((item) => item.lines ?? []).find((candidate) => candidate.id === lineId);
    return line ? `${line.status}:${line.remaining_quantity}:${line.transferred_quantity}` : 'missing';
  }, request.lineId);
  expect(await lineState()).toBe('partially_fulfilled:0:2');

  await app.open('/products?tab=transfers');
  const row = main.getByRole('row').filter({ hasText: transferReference });
  const transfer = screen.getByRole('dialog', productName);
  await expect(row).toContainText('بانتظار تأكيد المرسل', { timeout: 15_000 });
  await expect(row).toContainText(request.number);
  await row.getByRole('button', productName).tap();
  await expect(transfer).toContainText(request.number);
  await transfer.getByRole('button', 'إلغاء التحويل').tap();
  const confirm = screen.getByRole('dialog', 'إلغاء التحويل');
  // The admin is told the request line opens again before confirming.
  await expect(confirm).toContainText(`طلب التزويد ${request.number}`);
  await confirm.getByRole('button', 'إلغاء التحويل').tap();
  await expect(confirm).toHaveCount(0, { timeout: 10_000 });
  await expect(transfer).toContainText('أُلغي التحويل', { timeout: 10_000 });
  await expect(transfer.getByRole('button', 'إلغاء التحويل')).toHaveCount(0);

  expect(await lineState()).toBe('pending:2:0');
  expect(await deleteProduct(browser, added.productId)).toBe(200);
});

// #179: the window says what is wrong with a quantity, and a started transfer never goes without a question.
test('#179 a wrong transfer quantity is named under its field, and a started transfer asks before closing', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/products?tab=transfers');
  const main = screen.getByRole('main');
  const open = main.getByRole('button', 'نقل بضاعة');
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  const question = screen.getByRole('dialog', 'تغييرات غير محفوظة');
  await open.tap();
  await expect(dialog).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await open.tap();
  await dialog.getByRole('button', /اختر المنتج/).tap();
  const picker = screen.getByRole('dialog', 'اختيار المنتج');
  await picker.getByLabel('ابحث عن المنتج بالاسم أو الرقم').fill('DA-001');
  await picker.getByRole('option', /Mosaic Mirror/).tap();
  await dialog.getByLabel('من موقع').selectOption({ label: 'المستودع المركزي' });
  const quantity = dialog.getByLabel('الكمية');
  await quantity.fill('0');
  await expect(quantity).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('alert')).toContainText('أدخل عدداً صحيحاً بين 1 و');
  await expect(dialog.getByRole('button', 'إنشاء تحويل')).toBeDisabled();
  await quantity.fill('2');
  await expect(dialog.getByRole('alert')).toHaveCount(0);

  await browser.keyboard.press('Escape');
  await question.getByRole('button', 'متابعة التعديل').tap();
  await expect(quantity).toHaveValue('2');
  await browser.keyboard.press('Escape');
  await question.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
});
