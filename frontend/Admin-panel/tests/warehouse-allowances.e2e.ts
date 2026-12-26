import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
  }));

  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(width);
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

const hasArabicDigits = (browser) => browser.evaluate(() => /[\u0660-\u0669\u06F0-\u06F9]/.test(document.body.innerText));

test('an admin updates the online warehouse grant within physical stock', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'المخزون والمستودع').tap();
  // #86: the tab leads with the approved inventory view over every location.
  const levels = main.getByRole('region', 'أرصدة المنتجات');
  await expect(levels.getByRole('heading', 'أرصدة المستودع والفروع')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', /^كل المنتجات/)).toHaveAttribute('aria-pressed', 'true');
  const mirrorStock = await browser.evaluate(async () => {
    const read = async (url) => (await (await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } })).json()).data;
    const [catalog, stock] = await Promise.all([read('/api/admin/products'), read('/api/admin/transfers')]);
    const { id } = catalog.products.find((product) => product.name === 'Mosaic Mirror');
    return { code: `DA-${String(id).padStart(3, '0')}`, total: stock.balances.filter((balance) => balance.product_id === id).reduce((sum, balance) => sum + balance.quantity, 0) };
  });
  await main.getByLabel('بحث في أرصدة المنتجات').fill(`qr-${mirrorStock.code}`);
  const stockRow = levels.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(stockRow).toContainText(mirrorStock.code);
  // The places stand before the total, one column each (#404).
  const totalColumn = await browser.evaluate(() => [...document.querySelectorAll('main table thead th')].findIndex((head) => head.textContent?.trim() === 'المجموع'));
  await expect(stockRow.getByRole('cell').nth(totalColumn - 1)).toHaveText(String(mirrorStock.total));
  // The product name opens the approved details window; the stores manager sees every location.
  await stockRow.getByRole('button', /^Mosaic Mirror/).tap();
  const details = screen.getByRole('dialog', 'Mosaic Mirror');
  await expect(details).toContainText(mirrorStock.code);
  await expect(details).toContainText('السعر الأساسي');
  await expect(details).toContainText('الأرصدة حسب المتجر');
  await expect(details).toContainText('المستودع المركزي');
  await app.screenshot('inventory-product-details-ar-light-desktop');
  await details.getByRole('button', 'إغلاق').tap();
  await expect(levels.getByRole('row')).toHaveCount(2);
  await main.getByLabel('بحث في أرصدة المنتجات').fill('');

  // Nothing in stock and nothing left of its grant: no row action, and not offered in the batch list.
  await expect(levels.getByRole('button', 'تعديل المنحة: Fulfillment Test Bowl')).toHaveCount(0);
  await expect(levels.getByRole('row').filter({ hasText: 'Fulfillment Test Bowl' })).toContainText('لا رصيد في المستودع');
  await screen.getByRole('button', 'منح المتجر الإلكتروني').tap();
  const offered = screen.getByRole('dialog', 'منح المتجر الإلكتروني من المستودع');
  await expect(offered.getByRole('article').filter({ hasText: 'Mosaic Mirror' })).toHaveCount(1);
  await expect(offered.getByRole('article').filter({ hasText: 'Fulfillment Test Bowl' })).toHaveCount(0);
  await offered.getByRole('button', 'إغلاق').last().tap();

  // Owner-approved placement A: the row action opens a one-product window with live validation.
  const row = levels.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  const edit = row.getByRole('button', 'تعديل المنحة: Mosaic Mirror');
  const dialog = screen.getByRole('dialog', 'منحة المتجر الإلكتروني');
  const grant = dialog.getByLabel('الكمية الممنوحة');
  const save = dialog.getByRole('button', 'حفظ المنحة');
  // The cap is the available stock: other tests in this database may hold some for a transfer.
  const mirrorAvailable = await browser.evaluate(async () => (await (await fetch('/api/admin/warehouse-allowances', { credentials: 'include', headers: { Accept: 'application/json' } })).json()).data.products.find((row) => row.name === 'Mosaic Mirror').available_quantity);
  await edit.tap();
  await expect(dialog).toContainText(`المتاح في المستودع: ${mirrorAvailable}`);
  await expect(dialog).toContainText('من 0 حتى المتاح في المستودع');
  await grant.fill(String(mirrorAvailable + 1));
  await expect(dialog.getByRole('alert')).toContainText(`تجاوزت الكمية المتاحة (المتاح: ${mirrorAvailable})`);
  await expect(save).toBeDisabled();
  await grant.fill('-1');
  await expect(dialog.getByRole('alert')).toContainText('أدخل عدداً صحيحاً');

  // Retries share this isolated database, so re-establish the seeded value first.
  await grant.fill('2');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await save.tap();
  await expect(dialog).toHaveCount(0);
  await edit.tap();
  // The control starts at the current grant and steps with − and +, or takes typing.
  await expect(dialog).toContainText('المنحة الحالية: 2');
  await expect(grant).toHaveValue('2');
  const plus = dialog.getByRole('button', 'زيادة منحة Mosaic Mirror');
  const minus = dialog.getByRole('button', 'إنقاص منحة Mosaic Mirror');
  await plus.tap();
  await plus.tap();
  await plus.tap();
  await expect(grant).toHaveValue('5');
  await minus.tap();
  await expect(grant).toHaveValue('4');
  await grant.fill(String(mirrorAvailable));
  await expect(plus).toBeDisabled();
  await grant.fill('0');
  await expect(minus).toBeDisabled();
  await grant.fill('4');
  await save.tap();
  await expect(dialog).toHaveCount(0);
  await edit.tap();
  await expect(dialog).toContainText('المنحة الحالية: 4');
  await expect(grant).toHaveValue('4');
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('grant-row-window-ar-light-desktop');
  await dialog.getByRole('button', 'إغلاق').last().tap();

  await browser.setViewport({ width: 390, height: 844 });
  await expect(edit).toBeVisible();
  await expectRtlViewport(browser, 390);
  // A product is one block on a phone: its count, and its button under it, stand whole inside the window.
  expect(await browser.evaluate(() => {
    const row = [...document.querySelectorAll('section[aria-label="أرصدة المنتجات"] tbody tr')].find((line) => line.textContent.includes('Mosaic Mirror'));
    const [count, action] = [row.cells[1], row.querySelector('button[aria-label^="تعديل المنحة"]')].map((node) => node.getBoundingClientRect());
    return action.top >= count.top && [count, action].every((box) => box.width > 0 && box.left >= 0 && box.right <= innerWidth);
  })).toBe(true);
  // The four tabs stay on one row, and the one that starts past the edge stands whole in sight once it is open.
  const tabs = main.getByRole('tablist', 'أقسام إدارة المنتجات').getByRole('tab');
  const tabTops = await browser.evaluate(() => [...document.querySelectorAll('[role="tablist"] [role="tab"]')].map((tab) => tab.offsetTop));
  expect(tabTops).toEqual(Array(4).fill(tabTops[0]));
  await tabs.last().focus();
  await expect.poll(() => browser.evaluate(() => {
    const box = [...document.querySelectorAll('[role="tablist"] [role="tab"]')].at(-1).getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth;
  })).toBe(true);
  // The arrows open the tab they reach, so the stock is one press away again.
  await tabs.nth(1).tap();
  await expect(edit).toBeVisible();
  await app.screenshot('grant-row-action-ar-light-mobile');

  await edit.tap();
  await grant.fill('2');
  // A save closes the window and reloads the list. Hold that reload, as a slow server would:
  // the window reopened meanwhile must already show the saved grant, and keep it once the reload lands.
  const releaseList = deferred();
  let reloadHeld = false;
  let reloaded;
  await browser.route('**/api/admin/warehouse-allowances', async (route) => {
    if (route.request.method !== 'GET') return route.fallback();
    reloadHeld = true;
    await releaseList.promise;
    await route.continue();
  });
  try {
    await save.tap();
    await expect(dialog).toHaveCount(0);
    await edit.tap();
    await expect(dialog).toBeVisible();
    await expect.poll(() => reloadHeld, { message: 'the list reload after the save was not held' }).toBe(true);
    await expect(dialog).toContainText('المنحة الحالية: 2');
    await expect(grant).toHaveValue('2');
    reloaded = browser.waitForResponse('**/api/admin/warehouse-allowances');
  } finally {
    releaseList.resolve();
  }
  await reloaded;
  await expect(dialog).toContainText('المنحة الحالية: 2');
  await expect(grant).toHaveValue('2');
});

// Two more warehouse products through the admin's real direct-add, so the batch window has several rows.
const addWarehouseProducts = (browser, products) => browser.evaluate(async (rows) => {
  const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
  const headers = { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf };
  const locations = (await (await fetch('/api/admin/product-requests/locations', { credentials: 'include', headers })).json()).data.locations;
  const warehouse = locations.find((location) => location.kind !== 'physical');
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  for (const [name, quantity] of rows) {
    const form = new FormData();
    for (const [key, value] of Object.entries({ store_id: warehouse.id, quantity, name, details: 'Batch grant fixture.', price: 10 })) form.append(key, String(value));
    form.append('images[]', new Blob([png], { type: 'image/png' }), 'fixture.png');
    const response = await fetch('/api/admin/product-requests/direct-add', { method: 'POST', credentials: 'include', headers, body: form });
    if (!response.ok) throw new Error(`direct-add ${response.status}`);
  }
}, products);

const restockWarehouse = (browser, name, quantity) => browser.evaluate(async ([product, amount]) => {
  const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
  const headers = { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf };
  const read = async (url) => (await (await fetch(url, { credentials: 'include', headers })).json()).data;
  const warehouse = (await read('/api/admin/product-requests/locations')).locations.find((location) => location.kind !== 'physical');
  const row = (await read('/api/admin/warehouse-allowances')).products.find((item) => item.name === product);
  const response = await fetch('/api/admin/product-requests/direct-add', { method: 'POST', credentials: 'include', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ store_id: warehouse.id, product_id: row.id, quantity: amount }) });
  if (!response.ok) throw new Error(`direct-add ${response.status}`);
}, [name, quantity]);

const readGrants = (browser) => browser.evaluate(async () => {
  const rows = (await (await fetch('/api/admin/warehouse-allowances', { credentials: 'include', headers: { Accept: 'application/json' } })).json()).data.products;
  return Object.fromEntries(rows.map((row) => [row.name, { id: row.id, offered: row.offered_quantity, granted: row.granted_quantity, remaining: row.remaining_quantity }]));
});

// One long journey: 81 to 103 s on GitHub's runner, and once past the default 120 s limit.
test('an admin previews several grants, saves what the server accepts and fixes the rest', { session: 'admin', timeout: 240_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await addWarehouseProducts(browser, [['Grant Tray', 3], ['Grant Lamp', 2]]);
  await restockWarehouse(browser, 'Fulfillment Test Bowl', 3);
  const before = await readGrants(browser);
  expect([before['Fulfillment Test Bowl'].granted, before['Fulfillment Test Bowl'].offered]).toEqual([1, 0]);
  const mirrorNow = before['Mosaic Mirror'].offered;
  const lampCode = `DA-${String(before['Grant Lamp'].id).padStart(3, '0')}`;

  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'المخزون والمستودع').tap();
  await screen.getByRole('button', 'منح المتجر الإلكتروني').tap();
  const list = screen.getByRole('dialog', 'منح المتجر الإلكتروني من المستودع');
  const previewDialog = screen.getByRole('dialog', 'معاينة منح المتجر الإلكتروني');
  const quantity = (scope, name) => scope.getByLabel(`الكمية الممنوحة: ${name}`);
  const openPreview = list.getByRole('button', /^معاينة/);

  // Nothing differs from the current grants: no preview, and the reason is stated.
  await expect(quantity(list, 'Mosaic Mirror')).toHaveValue(String(mirrorNow));
  // A grant that was sold out reads 0, with no trace of the earlier figure.
  await expect(quantity(list, 'Fulfillment Test Bowl')).toHaveValue('0');
  await expect(list.getByRole('alert')).toHaveCount(0);
  await expect(openPreview).toBeDisabled();
  await expect(openPreview).toHaveAttribute('aria-describedby', 'grant-preview-hint');
  await expect(list).toContainText('عدّل كمية منتج واحد على الأقل');
  await list.getByRole('button', 'زيادة منحة Grant Tray').tap();
  await expect(openPreview).toBeEnabled();
  await list.getByRole('button', 'إنقاص منحة Grant Tray').tap();
  await expect(openPreview).toBeDisabled();

  await quantity(list, 'Grant Tray').fill('4');
  await expect(list.getByRole('alert')).toContainText('تجاوزت الكمية المتاحة (المتاح: 3)');
  await expect(openPreview).toBeDisabled();
  // The invalid field stays marked in dark theme too.
  const borders = await browser.evaluate(() => {
    const previous = document.body.dataset.authTheme;
    document.body.dataset.authTheme = 'dark';
    const color = (selector) => getComputedStyle(document.querySelector(selector)).borderTopColor;
    const box = (theme) => {
      document.body.dataset.authTheme = theme;
      const style = getComputedStyle(document.querySelector('[role="dialog"] article [role="alert"]'));
      return { background: style.backgroundColor, shape: [style.paddingTop, style.paddingLeft, style.borderTopLeftRadius, style.borderTopWidth, style.fontSize, style.fontWeight].join(' ') };
    };
    const [light, dark] = [box('light'), box('dark')];
    const result = { invalid: color('[role="dialog"] input[aria-invalid="true"]'), valid: color('[role="dialog"] input[aria-invalid="false"]'), light, dark };
    document.body.dataset.authTheme = previous;
    return result;
  });
  expect(borders.invalid).not.toBe(borders.valid);
  // The inline error is the same soft red box in both themes (owner decision); only the colours differ.
  expect(borders.dark.shape).toBe(borders.light.shape);
  expect(borders.light.shape).toMatch(/^10px 12px [1-9]/);
  expect(borders.light.background).not.toBe('rgba(0, 0, 0, 0)');
  expect(borders.dark.background).not.toBe('rgba(0, 0, 0, 0)');
  await quantity(list, 'Grant Tray').fill('2');
  await quantity(list, 'Grant Lamp').fill('1');
  await quantity(list, 'Mosaic Mirror').fill(String(mirrorNow + 1));

  // Search by code with one clear control; typed quantities survive filtering.
  await list.getByLabel('بحث في منتجات المنحة').fill(`qr-${lampCode}`);
  await expect(list.getByRole('article')).toHaveCount(1);
  await expect(list.getByRole('article')).toContainText(lampCode);
  await list.getByRole('button', 'مسح البحث').tap();
  await expect(quantity(list, 'Grant Tray')).toHaveValue('2');
  await app.screenshot('grant-batch-list-ar-light-desktop');

  // Removing leaves the product unchanged; closing the preview keeps the other typed quantities.
  await openPreview.tap();
  await expect(previewDialog.getByRole('article')).toHaveCount(3);
  await previewDialog.getByRole('button', 'ترك Mosaic Mirror دون تغيير').tap();
  await expect(previewDialog.getByRole('article')).toHaveCount(2);
  await expect(previewDialog.getByRole('status')).toContainText('بقيت منحته كما هي');
  await previewDialog.getByRole('button', 'إغلاق').last().tap();
  await expect(quantity(list, 'Mosaic Mirror')).toHaveValue(String(mirrorNow));
  await expect(quantity(list, 'Grant Tray')).toHaveValue('2');

  // Removing the last row returns straight to the list.
  await openPreview.tap();
  await previewDialog.getByRole('button', 'ترك Grant Tray دون تغيير').tap();
  await previewDialog.getByRole('button', 'ترك Grant Lamp دون تغيير').tap();
  await expect(previewDialog).toHaveCount(0);
  await expect(quantity(list, 'Grant Tray')).toHaveValue('0');
  await expect(openPreview).toBeDisabled();

  // After sales, the new offer is exactly what is typed, up to the stock that is left.
  await quantity(list, 'Fulfillment Test Bowl').fill('4');
  await expect(list.getByRole('alert')).toContainText('تجاوزت الكمية المتاحة (المتاح: 3)');
  await quantity(list, 'Fulfillment Test Bowl').fill('3');
  await openPreview.tap();
  await previewDialog.getByRole('button', /^تأكيد المنح/).tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  const resold = (await readGrants(browser))['Fulfillment Test Bowl'];
  expect([resold.offered, resold.granted, resold.remaining]).toEqual([3, 4, 3]);
  await screen.getByRole('button', 'منح المتجر الإلكتروني').tap();
  await expect(quantity(list, 'Fulfillment Test Bowl')).toHaveValue('3');

  await quantity(list, 'Grant Tray').fill('2');
  await quantity(list, 'Grant Lamp').fill('1');
  await quantity(list, 'Mosaic Mirror').fill(String(mirrorNow + 1));
  await openPreview.tap();
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('grant-batch-preview-ar-light-desktop');

  const batch = /\/api\/admin\/warehouse-allowances$/;
  // A refusal that reports less than what is typed also stops the + button at once.
  await browser.route(batch, async (route) => {
    if (route.request.method !== 'PUT') return route.continue();
    const results = JSON.parse(route.request.postData).grants.map(({ product_id }) => ({ product_id, saved: false, error_code: 'stock', warehouse_quantity: 1, available_quantity: 1, error: 'The grant cannot exceed warehouse stock.' }));
    return route.fulfill({ status: 200, json: { data: { results } } });
  });
  await previewDialog.getByRole('button', /^تأكيد المنح/).tap();
  await expect(previewDialog.getByRole('button', 'زيادة منحة Grant Tray')).toBeDisabled();
  await browser.unroute(batch);
  // Typing again drops the refusal; the figures come from the reloaded allowances.
  for (const [name, value] of [['Grant Tray', 2], ['Grant Lamp', 1], ['Mosaic Mirror', mirrorNow + 1]]) {
    // (A value equal to the current offer would drop the row from the preview.)
    await quantity(previewDialog, name).fill(String(value + 1));
    await quantity(previewDialog, name).fill(String(value));
  }
  await expect(previewDialog.getByRole('button', 'زيادة منحة Grant Tray')).toBeEnabled();

  // One row is made too large on its way out: the real server rejects it and saves the other two.
  await browser.route(batch, async (route) => {
    if (route.request.method !== 'PUT') return route.continue();
    const body = JSON.parse(route.request.postData);
    body.grants.find((grant) => grant.product_id === before['Mosaic Mirror'].id).quantity = 999;
    return route.continue({ postData: JSON.stringify(body) });
  });
  await previewDialog.getByRole('button', /^تأكيد المنح/).tap();
  await expect(previewDialog).toContainText('حُفظت 2');
  await expect(previewDialog).toContainText('يحتاج 1 إلى تصحيح');
  await expect(previewDialog.getByRole('article')).toHaveCount(1);
  await expect(previewDialog.getByRole('alert')).toContainText('تجاوزت الكمية المتاحة');
  await expect(previewDialog.getByRole('button', /^تأكيد المنح/)).toBeDisabled();
  await app.screenshot('grant-batch-partial-ar-light-desktop');
  await browser.unroute(batch);
  const partial = await readGrants(browser);
  expect([partial['Grant Tray'].offered, partial['Grant Lamp'].offered, partial['Mosaic Mirror'].offered]).toEqual([2, 1, mirrorNow]);

  // Fix it in the preview and confirm again.
  await quantity(previewDialog, 'Mosaic Mirror').fill(String(mirrorNow + 2));
  await previewDialog.getByRole('button', /^تأكيد المنح/).tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect((await readGrants(browser))['Mosaic Mirror'].offered).toBe(mirrorNow + 2);

  // Phone: compact controls with a 44px hit area, and no sideways scroll.
  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'منح المتجر الإلكتروني').tap();
  await expect(quantity(list, 'Grant Tray')).toBeVisible();
  await expectRtlViewport(browser, 390);
  const hit = await browser.evaluate(() => {
    const button = document.querySelector('[role="dialog"] button[aria-label="زيادة منحة Grant Tray"]');
    button.scrollIntoView({ block: 'center' });
    const box = button.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    return { visual: Math.round(box.height), reachesAll: [[0, -21], [0, 21], [-21, 0], [21, 0]].every(([dx, dy]) => button.contains(document.elementFromPoint(x + dx, y + dy))) };
  });
  expect(hit).toEqual({ visual: 30, reachesAll: true });
  await app.screenshot('grant-batch-list-ar-light-mobile');
  // Put the seeded grant back for the tests that share this database.
  await quantity(list, 'Mosaic Mirror').fill(String(mirrorNow));
  await list.getByRole('button', /^معاينة/).tap();
  // The remove control is an icon button: named, titled, and as large to touch as the stepper.
  await expect(previewDialog.getByRole('button', 'ترك Mosaic Mirror دون تغيير')).toHaveAttribute('title', 'ترك Mosaic Mirror دون تغيير');
  const trash = await browser.evaluate(() => {
    const button = document.querySelector('[role="dialog"] button[aria-label="ترك Mosaic Mirror دون تغيير"]');
    button.scrollIntoView({ block: 'center' });
    const box = button.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    return { size: [Math.round(box.width), Math.round(box.height)], text: button.textContent, reachesAll: [[0, -21], [0, 21], [-21, 0], [21, 0]].every(([dx, dy]) => button.contains(document.elementFromPoint(x + dx, y + dy))) };
  });
  expect(trash).toEqual({ size: [30, 30], text: '', reachesAll: true });
  await previewDialog.getByRole('button', /^تأكيد المنح/).tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
});

test('#179 a changed grant asks before its window closes, one product or several', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/products?tab=warehouse');
  const main = screen.getByRole('main');
  const question = screen.getByRole('dialog', 'تغييرات غير محفوظة');
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Mosaic Mirror');
  const windows = [
    { open: main.getByRole('button', 'تعديل المنحة: Mosaic Mirror'), dialog: screen.getByRole('dialog', 'منحة المتجر الإلكتروني') },
    { open: screen.getByRole('button', 'منح المتجر الإلكتروني'), dialog: screen.getByRole('dialog', 'منح المتجر الإلكتروني من المستودع') },
  ];
  for (const { open, dialog } of windows) {
    // Untouched, it closes at once.
    await open.tap();
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    await browser.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await open.tap();
    await dialog.getByRole('button', 'زيادة منحة Mosaic Mirror').tap();
    await browser.keyboard.press('Escape');
    await question.getByRole('button', 'متابعة التعديل').tap();
    await expect(dialog).toBeVisible();
    await browser.keyboard.press('Escape');
    await question.getByRole('button', 'تجاهل التغييرات').tap();
    await expect(screen.getByRole('dialog')).toHaveCount(0);
  }
});
