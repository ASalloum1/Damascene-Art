import { choosePreference } from './support/account.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { staffXsrfToken } from './support/staffSignIn';
import { directAdd } from './support/productWindows';

// #243: the product card's delete, the inventory details' online switches and its
// «تعديل البطاقة» and «نقل بضاعة» actions.

const PHOTO = 'tests/fixtures/product-request.png';

// The two refusals keep the wording the owner approved (decision 16.6); they show as the app's toast (17.3, Q52).
const OPEN_TRANSFER = 'لا يمكن حذف البطاقة ما دام لها تحويل مخزون لم يكتمل. أنهِ التحويل من تبويب «التحويلات» ثم أعد المحاولة.';
const STILL_PUBLISHING = 'صور هذه البطاقة من طلب منتج لم يكتمل نشرها بعد، فلا يمكن حذفها الآن. أعد المحاولة بعد اكتمال النشر.';

/** The app's toast with `text`, shown on screen (not only mounted at opacity 0). */
async function expectToast(screen, browser, text: string | RegExp) {
  const toast = screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: text });
  await expect(toast).toBeVisible();
  const source = typeof text === 'string' ? text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : text.source;
  await expect.poll(() => browser.evaluate((pattern: string) => {
    const node = [...document.querySelectorAll('[role="region"] [role="alert"]')]
      .find((candidate) => new RegExp(pattern).test(candidate.textContent ?? '')) as HTMLElement | undefined;
    if (!node) return 'missing';
    const box = node.getBoundingClientRect();
    const inView = box.top >= 0 && box.left >= 0 && box.bottom <= window.innerHeight && box.right <= window.innerWidth;
    return `${getComputedStyle(node).opacity} ${inView ? 'in view' : 'out of view'}`;
  }, source), { message: 'the toast is shown in the viewport, not only mounted' }).toBe('1 in view');
  return toast;
}

/** Opens the inventory tab and the details window of `productName`. */
async function openInventoryDetails(screen, productName: string) {
  const main = screen.getByRole('main');
  await screen.getByRole('tab', 'المخزون والمستودع').tap();
  await main.getByLabel('بحث في أرصدة المنتجات').fill(productName);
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

  // The server refuses (422, `errors.product`): the toast explains why, the window closes and nothing claims success.
  await rowOf(held).getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'حذف').tap();
  let confirm = screen.getByRole('dialog', 'حذف البطاقة');
  const [refused] = await Promise.all([
    browser.waitForResponse(deleteResponse),
    confirm.getByRole('button', 'حذف').tap(),
  ]);
  expect(refused.status).toBe(422);
  await expect.soft(screen.getByText(`حُذف ${held}`)).not.toBeVisible({ timeout: 2_500 });
  const transferToast = await expectToast(screen, browser, OPEN_TRANSFER);
  await expect(transferToast).toHaveText(OPEN_TRANSFER);
  // The refusal stays 8 s, and its progress bar runs for those 8 s, not the default 4 s.
  // Read this toast by its text: an earlier 4 s toast can still be on screen above it.
  expect(await browser.evaluate((text: string) => {
    const node = [...document.querySelectorAll('[role="region"] [role="alert"]')]
      .find((candidate) => (candidate.textContent ?? '').includes(text));
    return node ? getComputedStyle(node, '::after').animationDuration : 'missing';
  }, OPEN_TRANSFER)).toBe('8s');
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(rowOf(held)).toBeVisible();

  // A 409 (its gallery is still being published) explains itself in the toast too.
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
  const publishingToast = await expectToast(screen, browser, STILL_PUBLISHING);
  await expect(publishingToast).toHaveText(STILL_PUBLISHING);
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute(`**/api/admin/products/${freeId}`);

  // Once the server allows it, the card is deleted, and only then the toast says so.
  await rowOf(free).getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'حذف').tap();
  confirm = screen.getByRole('dialog', 'حذف البطاقة');
  const [deleted] = await Promise.all([
    browser.waitForResponse(deleteResponse),
    confirm.getByRole('button', 'حذف').tap(),
  ]);
  expect(deleted.status).toBe(200);
  await expect(screen.getByText(`حُذف ${free}`)).toBeVisible();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(rowOf(free)).toHaveCount(0, { timeout: 10_000 });
});

test('a failed online visibility switch shows its error as the app toast', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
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
  // An operation error: the app's toast says why; the window stays open and holds no error of its own (17.3, Q52).
  const toast = await expectToast(screen, browser, /تعذّر تحديث ظهور المنتج|حدث خطأ في الخادم/);
  await expect(toast).not.toContainText('Server Error');
  await expect(details).toBeVisible();
  await expect(details.getByRole('alert')).toHaveCount(0);
  await expect(main.getByRole('alert').filter({ hasText: /تعذّر تحديث ظهور المنتج|حدث خطأ في الخادم/ })).toHaveCount(0);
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
  const editWindow = screen.getByRole('dialog', `تعديل المنتج وصوره: ${product}`);

  for (let round = 1; round <= 2; round += 1) {
    const details = await openInventoryDetails(screen, product!);
    await details.getByRole('button', 'تعديل المنتج وصوره').tap();
    await expect.soft(editWindow, `round ${round}: the edit window opens`).toBeVisible({ timeout: 10_000 });
    if (await editWindow.isVisible()) {
      await editWindow.getByRole('button', 'إغلاق').first().tap();
      // The form was opened from the product, so closing it comes back to the product.
      await details.getByRole('button', 'إغلاق').tap();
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
  await expect(transfer.getByRole('button', /تغيير المنتج/).getByText(product!, { exact: true })).toBeVisible();
  await expect(transfer.getByRole('button', 'إنشاء تحويل')).toBeEnabled();
  await transfer.getByRole('button', 'إغلاق').first().tap();
  // The window opened over the product, so closing it comes back to the product (#404).
  await expect(transfer).toHaveCount(0);
  await details.getByRole('button', 'إغلاق').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // The transfer window does not reopen by itself either.
  await screen.getByRole('tab', 'المنتجات').tap();
  await screen.getByRole('tab', 'التحويلات').tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  // Loaded: the tab's own «نقل بضاعة» is enabled once transfers and balances arrive.
  await expect(main.getByRole('button', 'نقل بضاعة', { exact: true })).toBeEnabled({ timeout: 10_000 });
  await expect(transfer).not.toBeVisible();
});

// #243 (13b): English catalog cells name the two system locations by kind; their stored names are Arabic.
test('the English catalog names the central warehouse by kind', { session: 'admin', tags: ['issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const product = `E2E Warehouse Tray ${Date.now()}`;
  await app.open('/products');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 15_000 });
  // Added straight into the central warehouse.
  await directAdd({ browser, screen, main }, product, [PHOTO]);

  await app.open('/');
  await expect(main.getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });
  await choosePreference(screen, 'اللغة', 'English');
  await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'ltr');
  try {
    await app.open('/products');
    const row = main.getByRole('row').filter({ hasText: product });
    await expect(row).toBeVisible({ timeout: 15_000 });
    // The places stand behind the stock figure (#404).
    await row.getByRole('button', /^Stock of .+, by place$/).tap();
    const places = screen.getByRole('dialog', /^Stock of /);
    await expect(places).toContainText('Central Warehouse');
    await expect(places).not.toContainText('المستودع المركزي');
    await browser.keyboard.press('Escape');
    // The inventory details window's «Stock by Store» names both system locations by kind too.
    await screen.getByRole('tab', 'Inventory & Warehouse').tap();
    await main.getByLabel('Search stock items').fill(product);
    await main.getByRole('button', new RegExp(`^${product}`)).tap();
    const details = screen.getByRole('dialog', product);
    await expect(details).toContainText('Stock by Store');
    await expect.soft(details).toContainText('Online Store');
    await expect.soft(details).not.toContainText('المستودع المركزي');
    await expect.soft(details).not.toContainText('المتجر الإلكتروني');
    await details.getByRole('button', 'Close').tap();
  } finally {
    await app.open('/');
    await expect(main.getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });
    if (await main.getByTestId('daily-workbench').getAttribute('dir') === 'ltr') {
      await choosePreference(screen, 'Language', 'العربية');
    }
    await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'rtl');
  }
});

test('Admin can edit a warehouse card without assigning a store or category', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const name = `E2E Warehouse Lamp ${Date.now()}`;
  await app.open('/products');
  const id = await directAdd({ browser, screen, main }, name, [PHOTO]);
  const readCard = () => browser.evaluate(async (productId) => {
    const response = await fetch('/api/admin/products/' + productId, { headers: { Accept: 'application/json' } });
    // Staff product rows carry no store since categories stopped placing products (#320).
    const product = (await response.json()).data.product;
    const { category, price, status } = product;
    return { hasStore: 'store' in product, category, price, status };
  }, id);
  const original = await readCard();
  expect(original.hasStore).toBe(false);
  expect(original.category).toBeNull();
  const details = await openInventoryDetails(screen, name);
  await details.getByRole('button', 'تعديل المنتج وصوره').tap();
  const dialog = screen.getByRole('dialog', `تعديل المنتج وصوره: ${name}`);
  await dialog.getByLabel('السعر').fill('235');
  const [response] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${id}`),
    dialog.getByRole('button', 'حفظ التعديلات').tap(),
  ]);
  expect(response.status, (await response.json()).message).toBe(200);
  await expect(dialog).toHaveCount(0);
  expect(await readCard()).toEqual({ ...original, price: 235 });
});

test('Admin hides and restores a stocked card from the row menu', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const name = `E2E Status Lamp ${Date.now()}`;
  await app.open('/products');
  const id = await directAdd({ browser, screen, main }, name, [PHOTO]);
  const row = main.getByRole('row').filter({ hasText: name });
  const search = main.getByLabel('بحث عن منتج أو رمز QR…');
  await search.fill(name);
  // Two pieces on sale: the row says that few are left, and a hidden card says only that it is hidden.
  await expect(row.getByRole('cell', 'مخزون منخفض')).toBeVisible();

  for (const [action, status, label] of [['تعطيل البطاقة', 'hidden', 'مخفي'], ['تفعيل البطاقة', 'active', 'مخزون منخفض']]) {
    await row.getByRole('button', 'خيارات').tap();
    const [response] = await Promise.all([
      browser.waitForResponse(`**/api/admin/products/${id}/status`),
      screen.getByRole('menuitem', action).tap(),
    ]);
    expect(response.status).toBe(200);
    expect((await response.json()).data.product.status).toBe(status);
    await browser.reload();
    await search.fill(name);
    await expect(row.getByRole('cell', label)).toBeVisible();
    await expect(row).toContainText('قطعتان');
  }
});

test('Admin inventory prints the selected product in the single QR dialog', { session: 'admin' }, async ({ app, screen }) => {
  await app.open('/products');
  const details = await openInventoryDetails(screen, 'Mosaic Mirror');
  await details.getByRole('button', 'طباعة ملصقات QR').tap();
  const labels = screen.getByRole('dialog', 'طباعة ملصقات QR لمنتج واحد');
  await expect(labels).toBeVisible();
  await expect(labels.getByRole('img', 'رمز QR للمنتج Mosaic Mirror')).toBeVisible();
  await expect(labels).toContainText('QR-DA-001');
});
