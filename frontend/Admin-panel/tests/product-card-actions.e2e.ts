import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { staffXsrfToken } from './support/staffSignIn';
import { directAdd } from './support/productWindows';

// #243: the product card's delete, the inventory details' online switches and its
// «تعديل البطاقة» and «نقل بضاعة» actions.

const PHOTO = 'tests/fixtures/product-request.png';

/** Opens the inventory tab and the details window of `productName`. */
async function openInventoryDetails(screen, productName: string) {
  const main = screen.getByRole('main');
  await screen.getByRole('tab', 'المخزون والمستودع').tap();
  await main.getByLabel('بحث في أرصدة الأصناف').fill(productName);
  await main.getByRole('button', new RegExp(`^${productName}`)).tap();
  const details = screen.getByRole('dialog', productName);
  await expect(details).toBeVisible();
  return details;
}

test('deleting a product card reports success only when the server deleted it, and explains a refusal', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const stamp = Date.now();
  const held = `E2E Held Lantern ${stamp}`;
  const free = `E2E Free Lantern ${stamp}`;
  const rowOf = (name: string) => main.getByRole('row').filter({ hasText: name });
  const deleteResponse = /\/api\/admin\/products\/\d+$/;

  await app.open('/products');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const heldId = await directAdd({ browser, screen, main }, held, [PHOTO]);
  const freeId = await directAdd({ browser, screen, main }, free, [PHOTO]);

  // An open transfer of the held card: created, not yet sent.
  const created = await browser.evaluate(async ([productId, token]: [number, string]) => {
    const list = await (await fetch('/api/admin/transfers', { headers: { Accept: 'application/json' } })).json();
    const from = list.data.locations.find((location: any) => location.system_key === 'central-warehouse');
    const to = list.data.locations.find((location: any) => location.id !== from.id && location.kind === 'physical');
    const response = await fetch('/api/admin/transfers', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify({ from_store_id: from.id, to_store_id: to.id, product_id: productId, quantity: 1 }),
    });
    return response.status;
  }, [heldId, await staffXsrfToken(browser)]);
  expect(created).toBe(201);

  // The server refuses (422, `errors.product`): the window explains why and nothing claims success.
  await rowOf(held).getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'حذف').tap();
  let confirm = screen.getByRole('dialog', 'حذف البطاقة');
  const [refused] = await Promise.all([
    browser.waitForResponse(deleteResponse),
    confirm.getByRole('button', 'حذف').tap(),
  ]);
  expect(refused.status).toBe(422);
  await expect.soft(screen.getByText(`حُذف ${held}`)).not.toBeVisible({ timeout: 2_500 });
  await expect(confirm.getByRole('alert')).toContainText('تحويل مخزون لم يكتمل');
  await expect(confirm.getByRole('alert')).not.toContainText('transfer');
  await confirm.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(rowOf(held)).toBeVisible();

  // A 409 (its gallery is still being published) explains itself too.
  await browser.route(`**/api/admin/products/${freeId}`, async (route) => {
    if (route.request.method !== 'DELETE') {
      await route.continue();
      return;
    }
    await route.fulfill({ status: 409, json: { message: 'A product image request is still being published.' } });
  });
  await rowOf(free).getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'حذف').tap();
  confirm = screen.getByRole('dialog', 'حذف البطاقة');
  const [conflict] = await Promise.all([
    browser.waitForResponse(deleteResponse),
    confirm.getByRole('button', 'حذف').tap(),
  ]);
  expect(conflict.status).toBe(409);
  await expect(confirm.getByRole('alert')).toContainText('لم يكتمل نشرها');
  await browser.unroute(`**/api/admin/products/${freeId}`);

  // The same window deletes once the server allows it, and only then says so.
  const [deleted] = await Promise.all([
    browser.waitForResponse(deleteResponse),
    confirm.getByRole('button', 'حذف').tap(),
  ]);
  expect(deleted.status).toBe(200);
  await expect(screen.getByText(`حُذف ${free}`)).toBeVisible();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(rowOf(free)).toHaveCount(0, { timeout: 10_000 });
});

test('a failed online visibility switch shows its error inside the inventory product details', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = 'Wooden Box';
  await browser.route('**/api/admin/products/*/online-visibility', (route) => route.fulfill({
    status: 500,
    json: { message: 'Server Error' },
  }));

  await app.open('/products?tab=warehouse');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const details = await openInventoryDetails(screen, product);
  await details.getByRole('switch', `ظهور ${product} أونلاين`).tap();
  const alert = details.getByRole('alert');
  await expect(alert).toContainText(/تعذّر تحديث ظهور المنتج|حدث خطأ في الخادم/);
  await expect(alert).not.toContainText('Server Error');
});

test('inventory details reopen «تعديل البطاقة» on every click and «نقل بضاعة» opens the transfer of that product', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const stamp = Date.now();
  await app.open('/products');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // Two products with warehouse stock, so one of them is not the transfer window's own first pick.
  const ids = [
    await directAdd({ browser, screen, main }, `E2E Transfer Lamp A ${stamp}`, [PHOTO]),
    await directAdd({ browser, screen, main }, `E2E Transfer Lamp B ${stamp}`, [PHOTO]),
  ];
  const product = await browser.evaluate(async (created: number[]) => {
    const data = (await (await fetch('/api/admin/transfers', { headers: { Accept: 'application/json' } })).json()).data;
    const firstPick = data.balances.find((balance: any) => balance.available_quantity > 0)?.product_id;
    const id = created.find((productId) => productId !== firstPick);
    return data.products.find((item: any) => item.id === id)?.name ?? null;
  }, ids);
  expect(product).not.toBeNull();
  const editWindow = screen.getByRole('dialog', `تعديل البطاقة: ${product}`);

  for (let round = 1; round <= 2; round += 1) {
    const details = await openInventoryDetails(screen, product!);
    await details.getByRole('button', 'تعديل البطاقة').tap();
    await expect.soft(editWindow, `round ${round}: the edit window opens`).toBeVisible({ timeout: 10_000 });
    if (await editWindow.isVisible()) {
      await editWindow.getByRole('button', 'إغلاق').first().tap();
      await expect(screen.getByRole('dialog')).toHaveCount(0);
    }
  }

  // A finished edit stays finished: coming back to the products tab later opens nothing. The transfers tab
  // loads first: tapping back while it still loads brought the catalog back as it was, without reloading it.
  await screen.getByRole('tab', 'التحويلات').tap();
  await expect(main.getByRole('button', 'نقل بضاعة', { exact: true })).toBeEnabled({ timeout: 10_000 });
  await screen.getByRole('tab', 'المنتجات').tap();
  await expect(main.getByRole('row').filter({ hasText: product! }).first()).toBeVisible({ timeout: 10_000 });
  await expect.soft(editWindow, 'no stale edit window on a later visit').not.toBeVisible();
  if (await editWindow.count()) await editWindow.getByRole('button', 'إغلاق').first().tap();

  const details = await openInventoryDetails(screen, product!);
  await details.getByRole('button', 'نقل بضاعة').tap();
  const transfer = screen.getByRole('dialog', 'نقل بضاعة');
  await expect(transfer).toBeVisible({ timeout: 10_000 });
  await expect(transfer.getByText(product!, { exact: true })).toBeVisible();
  await expect(transfer.getByRole('button', 'إنشاء تحويل')).toBeEnabled();
  await transfer.getByRole('button', 'إغلاق').first().tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // The transfer window does not reopen by itself either.
  await screen.getByRole('tab', 'المنتجات').tap();
  await screen.getByRole('tab', 'التحويلات').tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  // Loaded: the tab's own «نقل بضاعة» is enabled once transfers and balances arrive.
  await expect(main.getByRole('button', 'نقل بضاعة', { exact: true })).toBeEnabled({ timeout: 10_000 });
  await expect(transfer).not.toBeVisible();
});
