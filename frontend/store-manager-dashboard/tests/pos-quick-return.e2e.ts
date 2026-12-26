import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import { discardTyped } from '../../tests/support/unsavedText.mjs';
import { browserApi } from './support/staffSignIn';

// #404: the way from one customer to the next, and the way back when a sale was wrong. The till sells with Enter alone,
// a sale just made is returned from its own receipt, and a scan finds the sale.

/** Two Enters closer than 300 ms are one press, so a person's next Enter comes later. */
async function pressEnter(browser: Browser) {
  await new Promise((resolve) => { setTimeout(resolve, 350); });
  await browser.keyboard.press('Enter');
}

/** A code scanner: a very fast keyboard that ends with Enter. */
async function scan(browser: Browser, code: string) {
  await browser.evaluate((text: string) => {
    for (const key of [...text, 'Enter']) {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
  }, code);
}

/** Sells through the API, as the till does. */
async function sell(browser: Browser, products: { id: number; quantity: number }[], total: string): Promise<string> {
  const tab = crypto.randomUUID();
  const lease = await browserApi(browser, '/api/store-manager/pos/draft/lease', 'POST', { tab_id: tab });
  expect(lease.status).toBe(200);
  let { revision, state } = lease.payload;
  // A finished sale stays on the till until «بيع جديد».
  if (state !== 'editing') {
    const next = await browserApi(browser, '/api/store-manager/pos/draft/edit', 'POST', { tab_id: tab, revision });
    expect(next.status).toBe(200);
    ({ revision, state } = next.payload);
  }
  expect(state).toBe('editing');
  for (const { id, quantity } of products) {
    const line = await browserApi(browser, '/api/store-manager/pos/draft/line', 'PUT', { tab_id: tab, revision, product_id: id, quantity });
    expect(line.status).toBe(200);
    revision = line.payload.revision;
  }
  const draft = { tab_id: tab, revision };
  expect((await browserApi(browser, '/api/store-manager/pos/draft/review', 'POST', draft)).status).toBe(200);
  const sold = await browserApi(browser, '/api/store-manager/pos/draft/sale', 'POST', { ...draft, confirmation_key: crypto.randomUUID(), prices: [], final_total: total });
  expect(sold.status).toBe(201);
  expect((await browserApi(browser, '/api/store-manager/pos/draft/edit', 'POST', draft)).status).toBe(200);
  expect((await browserApi(browser, '/api/store-manager/pos/draft/lease', 'DELETE', { tab_id: tab })).status).toBe(204);
  return sold.payload.sale.sale_number;
}

async function product(browser: Browser, name: string) {
  const found = await browserApi(browser, '/api/store-manager/pos/products?search=' + encodeURIComponent(name));
  return found.payload.data.products.find((row) => row.name === name);
}

test('a sale runs on the keyboard alone, and its receipt leads to its return', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const search = main.getByLabel('البحث عن منتج بالاسم');
  await expect(main.getByRole('button', 'إضافة Mosaic Mirror')).toBeVisible();
  await expect(search).toBeFocused();
  await search.fill('Mosaic');
  await expect(main.getByRole('list', 'نتائج البحث عن المنتجات').getByRole('listitem')).toHaveCount(1);
  await pressEnter(browser);
  await expect(main.getByRole('button', 'زيادة كمية Mosaic Mirror')).toBeVisible();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();

  // A doubled Enter opens the payment and does not run on through it.
  await pressEnter(browser);
  await browser.keyboard.press('Enter');
  const payment = screen.getByRole('dialog', 'مراجعة أسعار الفاتورة');
  const cash = payment.getByLabel('أعطاك العميل (اختياري)');
  await expect(cash).toBeFocused();
  // Money that is not enough does not end the sale; enough of it does.
  await cash.fill('90');
  await expect(payment.getByRole('status')).toHaveText('ينقص $5');
  await pressEnter(browser);
  await expect(payment).toBeVisible();
  await cash.fill('100');
  await expect(payment.getByRole('status')).toHaveText('أعد له $5');
  await pressEnter(browser);

  const receipt = main.getByRole('article', 'فاتورة البيع المؤكد');
  await expect(receipt).toContainText('$95');
  await expect(main.getByRole('status').filter({ hasText: 'أعد له' })).toHaveText('أعد له $5');
  await expect(main.getByRole('button', 'بيع جديد')).toBeFocused();
  const invoice = (await receipt.textContent()).match(/POS-\d+/)?.[0] ?? '';
  expect(invoice).toBeTruthy();
  // The code on the paper says the number that the scanner of the till reads.
  await expect.poll(() => browser.evaluate(async () => {
    const image = document.querySelector<HTMLImageElement>('[aria-label="فاتورة البيع المؤكد"] img');
    if (!image) return '';
    const { BrowserQRCodeReader } = await import(new URL('tests/browser-modules.js', document.baseURI).href);
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 200;
    canvas.getContext('2d')!.drawImage(image, 0, 0, 200, 200);
    try { return new BrowserQRCodeReader().decodeFromCanvas(canvas).getText(); } catch { return 'not readable'; }
  })).toBe(invoice);

  // From the receipt: one press for the piece, one to confirm, one to pay.
  await main.getByRole('button', 'إرجاع من هذا البيع').tap();
  await expect(main.getByRole('heading', 'منتجات الفاتورة ' + invoice)).toBeFocused();
  await expect(browser).toHaveURL(new RegExp('/store/returns\\?(?:.*&)?receipt=' + invoice));
  await expect(main.getByRole('checkbox', 'Mosaic Mirror')).not.toBeChecked();
  await main.getByRole('button', 'قبول: سليمة إلى المخزون Mosaic Mirror').tap();
  await main.getByRole('button', 'تأكيد القرار').tap();
  const pay = screen.getByRole('dialog', 'ردّ المبلغ').getByRole('button', 'ردّ $95 للعميل');
  await expect(pay).toBeFocused();
  await pressEnter(browser);
  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert')).toContainText('رُدّ $95 للعميل');
  const row = main.getByRole('region', 'مبيعات آخر 3 أيام').getByRole('listitem').filter({ hasText: invoice });
  await expect(row).toContainText('أُرجع كله');
  await expect(row.getByRole('button', 'إرجاع من ' + invoice)).toHaveCount(0);
  // The address no longer names the sale, so a reload starts with the next customer.
  await expect(browser).not.toHaveURL(/receipt=/);
  const returned = await browserApi(browser, '/api/store-manager/pos/return-sales?invoice=' + invoice);
  expect(returned.payload.data.items[0].units.map((unit) => unit.returned)).toEqual([true]);
  // The sale itself stays in the books.
  const report = (await browserApi(browser, '/api/store-manager/daily-log')).payload.data;
  expect(report.movements.filter((entry) => entry.type === 'pos_return_refund' && entry.reference.startsWith(invoice))).toHaveLength(1);
});

test('a scan of the receipt or of the product finds the sale, and so does the product name', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  await expect(main.getByRole('tablist', 'أقسام الإرجاع')).toBeVisible({ timeout: 15_000 });
  const mirror = await product(browser, 'Mosaic Mirror');
  const tray = await product(browser, 'Stock Transfer Test Tray');
  const first = await sell(browser, [{ id: mirror.id, quantity: 2 }], '150.00');
  const second = await sell(browser, [{ id: tray.id, quantity: 1 }], '30.00');

  // At the till a scanned receipt leaves for the return of its sale and adds nothing to the invoice.
  await app.open('/store/pos');
  await expect(main.getByRole('button', 'إضافة Mosaic Mirror')).toBeVisible();
  await scan(browser, first);
  await expect(main.getByRole('heading', 'منتجات الفاتورة ' + first)).toBeVisible();

  // A scanned piece is ticked in the open sale, not decided; a piece of another sale is refused with a reason.
  const toasts = screen.getByRole('region', 'الإشعارات').getByRole('alert');
  await scan(browser, mirror.qr_code);
  await expect(main.getByRole('checkbox', 'Mosaic Mirror، القطعة 1')).toBeChecked();
  await expect(main.getByRole('checkbox', 'Mosaic Mirror، القطعة 2')).not.toBeChecked();
  await expect(main.getByText('القطع المختارة: 1، الجاهز: 0', { exact: true })).toBeVisible();
  await scan(browser, tray.qr_code);
  await expect(toasts).toContainText('Stock Transfer Test Tray');

  // Back at the list (the tick is not saved, so the page asks), the product's code opens the one sale it was in.
  await main.getByRole('button', 'مبيعات آخر 3 أيام').tap();
  await discardTyped(screen);
  await expect(main.getByRole('listitem').filter({ hasText: second })).toBeVisible();
  await scan(browser, tray.qr_code);
  await expect(main.getByRole('heading', 'منتجات الفاتورة ' + second)).toBeVisible();
  await expect(main.getByRole('checkbox', 'Stock Transfer Test Tray')).toBeChecked();
  await expect(main.getByRole('button', 'تأكيد القرار')).toBeDisabled();
  await main.getByRole('button', 'مبيعات آخر 3 أيام').tap();
  await discardTyped(screen);

  // Typed words narrow the recent sales, and Enter opens the one that is left.
  await app.open('/store/returns');
  const field = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await expect(field).toBeFocused();
  await expect(main.getByRole('listitem').filter({ hasText: second })).toBeVisible();
  await field.fill('mosaic');
  await expect(main.getByRole('region', 'مبيعات آخر 3 أيام').getByRole('listitem')).toHaveCount(1);
  await field.press('Enter');
  await expect(main.getByRole('heading', 'منتجات الفاتورة ' + first)).toBeVisible();
  // The digits of the number are enough.
  await field.fill(String(Number(second.replace('POS-', ''))));
  await field.press('Enter');
  await expect(main.getByRole('heading', 'منتجات الفاتورة ' + second)).toBeVisible();
});

test('Enter goes into the results when several products fit, and the arrows choose one', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const search = main.getByLabel('البحث عن منتج بالاسم');
  const results = main.getByRole('list', 'نتائج البحث عن المنتجات').getByRole('listitem');
  await expect(main.getByRole('button', 'إضافة Mosaic Mirror')).toBeVisible();
  await search.fill('Tray');
  await expect.poll(() => results.count()).toBeGreaterThan(1);
  await expect(results.filter({ hasText: 'Mosaic Mirror' })).toHaveCount(0);
  // The arrows pass over what cannot be sold.
  const add = main.getByRole('list', 'نتائج البحث عن المنتجات').getByRole('button', { name: /^إضافة /, disabled: false });
  await expect(add.first()).toBeEnabled(); // the invoice of the branch is ready
  await pressEnter(browser);
  await expect(add.first()).toBeFocused();
  await expect(main.getByRole('button', 'مراجعة الفاتورة')).toBeDisabled();
  await browser.keyboard.press('ArrowDown');
  await expect(add.nth(1)).toBeFocused();
  await browser.keyboard.press('ArrowUp');
  await browser.keyboard.press('ArrowUp');
  await expect(search).toBeFocused();
  await browser.keyboard.press('ArrowDown');
  await expect(add.first()).toBeFocused();
  await pressEnter(browser);
  await expect(main.getByRole('button', 'مراجعة الفاتورة')).toBeEnabled();
});
