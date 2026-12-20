import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { browserApi, signInStaff, switchStaff } from './support/staffSignIn';

// #297/#300: the branch desk refuses to open an online order whose 3-day return window ended,
// and says until which day it could be returned. backend/database/seeders/E2EReturnWindowSeeder.php
// delivers return-window@example.com's Wall Hanging 5 days before the run, through the real
// checkout, fulfillment and delivery services.
const ENDED = /^انتهت مهلة الإرجاع لهذا الطلب \(3 أيام بعد التسليم\) يوم [0-9]{2}\/[0-9]{2}\/[0-9]{4}\.$/;

// ReturnWindowSystemTest and InStoreSaleReturnTest exercise the real clock boundary.
// Present both sides of that boundary together without ageing another test's sales.
test('only expired online and in-store drafts show the deadline message on their own row', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const drafts = [null, '2026-12-13'].map((return_expired_on, index) => ({
    id: index + 1, items: [{}], created_at: '2026-12-10T12:00:00Z', return_expired_on,
  }));
  await browser.route('**/api/store-manager/return-visits', route => route.fulfill({
    json: { data: { drafts: drafts.map(draft => ({ ...draft, order_number: 'ORD-20261210-000' + draft.id })) } },
  }));
  await browser.route('**/api/store-manager/pos/returns', route => route.fulfill({
    json: { data: drafts.map(draft => ({ ...draft, sale_number: 'POS-000' + draft.id })) },
  }));
  await app.open('/store/returns?section=drafts');
  const rows = screen.getByRole('main').getByRole('article');
  await expect(rows).toHaveCount(4);
  for (const prefix of ['ORD-20261210-000', 'POS-000']) {
    const open = rows.filter({ hasText: prefix + '1' });
    await expect(open).toBeVisible();
    await expect.soft(open).not.toContainText('انتهت مهلة');
  }
  await expect.soft(rows.filter({ hasText: 'ORD-20261210-0002' })).toContainText('انتهت مهلة الإرجاع لهذا الطلب (3 أيام بعد التسليم) يوم 13/12/2026.');
  await expect.soft(rows.filter({ hasText: 'POS-0002' })).toContainText('انتهت مهلة الإرجاع لهذه الفاتورة.');
});

test('the branch desk refuses an order past its 3-day return window and names the last day', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });

  // The order number comes from the online manager's own order list.
  await signInStaff({ app, browser, screen }, credentials.user('online'));
  const orders = await browserApi(browser, '/api/online-manager/orders');
  expect(orders.status).toBe(200);
  const expired = orders.payload.data.orders.find((order) => order.customer?.email === 'return-window@example.com');
  expect(expired?.status).toBe('completed');
  const orderNumber: string = expired.order_number;

  await switchStaff({ app, browser, screen }, credentials.user('manager'));
  // The branch's seeded delivered order, open for returns (as returns.e2e.ts opens it): its units
  // must not outlive the refused lookup that follows.
  const branchOrders = await browserApi(browser, '/api/store-manager/orders');
  expect(branchOrders.status).toBe(200);
  const open = { order_number: branchOrders.payload.data.orders.map((order) => order.order_number)
    .find((number: string) => /ORD-\d{8}-0001/.test(number)) as string };
  expect(open.order_number).toMatch(/ORD-\d{8}-0001/);
  await app.open('/store/returns');
  await expect(main.getByRole('navigation', 'أقسام الإرجاع')).toBeVisible({ timeout: 15_000 });
  const orderField = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await orderField.fill(open.order_number);
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('heading', `قطع الطلب ${open.order_number}`)).toBeVisible({ timeout: 10_000 });
  await orderField.fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();

  // The reason is a field error under the order number (17.3, Q52), and the order stays closed.
  await expect(orderField).toHaveAttribute('aria-invalid', 'true', { timeout: 10_000 });
  const fieldError = await browser.evaluate(() => {
    const describedBy = document.getElementById('number')?.getAttribute('aria-describedby') ?? '';
    return describedBy ? document.getElementById(describedBy)?.textContent ?? '' : '';
  });
  expect(fieldError).toMatch(ENDED);
  await expect(main.getByRole('heading', `قطع الطلب ${orderNumber}`)).toHaveCount(0);
  // The order opened before is closed too, so none of its pieces stays selectable.
  await expect(main.getByRole('heading', `قطع الطلب ${open.order_number}`)).toHaveCount(0);
  await expect(main.getByRole('checkbox')).toHaveCount(0);

  // Save a draft while its window is open. On reopening, replay the expired order's real
  // rejection so we can exercise the next-day boundary without changing the stack clock.
  const lookup = (number: string) => browserApi(browser, `/api/store-manager/return-orders?order_number=${encodeURIComponent(number)}`);
  const ended = await lookup(orderNumber);
  expect(ended.status).toBe(422);
  const line = (await lookup(open.order_number)).payload.data.order.items[0];
  const draft = await browserApi(browser, '/api/store-manager/return-visits', 'POST', {
    order_number: open.order_number,
    items: [{ product_cart_id: line.product_cart_id, unit_ordinal: 1, decision: 'rejected', reason: 'other' }],
  });
  expect(draft.status).toBe(201);
  await browser.route('**/api/store-manager/return-orders**', (route) =>
    route.fulfill({ status: ended.status, json: ended.payload }));
  await app.open('/store/returns?section=drafts');
  const saved = main.getByRole('article').filter({ hasText: open.order_number });
  await saved.getByRole('button', 'فتح الفاتورة').tap();
  await expect(orderField).toHaveValue(open.order_number);
  await expect(orderField).toHaveAttribute('aria-invalid', 'true');
  await expect(main.getByText(fieldError, { exact: true })).toBeVisible();
  await expect(main.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await expect(main.getByRole('checkbox')).toHaveCount(0);
  await main.getByRole('navigation', 'أقسام الإرجاع').getByRole('button', /^المسودات/).tap();
  await saved.getByRole('button', 'حذف المسودة').tap();
  await screen.getByRole('dialog', 'حذف مسودة الإرجاع').getByRole('button', 'حذف المسودة').tap();
  await expect(saved).toHaveCount(0);
});

// ReturnWindowSystemTest verifies the 422 for a delivered order shipped to Beirut.
test('the combined search rejects an international order under the number field', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const number = 'ORD-20261210-1234';
  await browser.route('**/api/store-manager/return-orders?order_number=' + number, route =>
    route.fulfill({ status: 422, json: { errors: { international_order: ['Contact the team.'] } } }));
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  const field = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await field.fill(number);
  await main.getByRole('button', 'بحث').tap();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toHaveAttribute('aria-describedby', 'lookup-status');
  await expect(browser.locator('#lookup-status')).toHaveText('للطلبات المشحونة خارج سوريا، تواصل مع الفريق للاتفاق على الرفض أو الإرجاع.');
  await expect(main.getByRole('checkbox')).toHaveCount(0);
});

// #297: after the window only a unit promised inside it can still be received. The lookup is the
// branch's real delivered order with its window marked ended and its first unit promised (a
// stand-in: PHPUnit's ReturnWindowSystemTest checks the real lookup carries `return_window`).
test('after the window the desk offers only the promised piece', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await signInStaff({ app, browser, screen }, credentials.user('manager'));
  const branchOrders = await browserApi(browser, '/api/store-manager/orders');
  const orderNumber = branchOrders.payload.data.orders.map((order) => order.order_number)
    .find((number: string) => /ORD-\d{8}-0001/.test(number)) as string;
  expect(orderNumber).toMatch(/ORD-\d{8}-0001/);
  type Lookup = { data: { order: { return_window: unknown; items: Array<{ units: Array<{ available_for_return: boolean; open_promise_item_id: number | null }> }> } } };
  await browser.route('**/api/store-manager/return-orders**', async (route) => {
    const response = await route.fetch();
    const body = await response.json<Lookup>();
    body.data.order.return_window = { ends_at: '2026-12-01T20:59:59Z', ends_on: '2026-12-01', open: false };
    const [promised, ...others] = body.data.order.items.flatMap((line) => line.units);
    Object.assign(promised, { available_for_return: false, open_promise_item_id: 1 });
    others.forEach((unit) => Object.assign(unit, { available_for_return: true, open_promise_item_id: null }));
    await route.fulfill({ status: response.status, json: body });
  });

  await app.open('/store/returns');
  await main.getByLabel('رقم الطلب أو فاتورة بيع الفرع').fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('heading', `قطع الطلب ${orderNumber}`)).toBeVisible({ timeout: 10_000 });
  const pieces = main.getByRole('checkbox');
  await expect(pieces.first()).toBeEnabled();
  await expect(main.getByText('قطعة موعودة', { exact: false })).toHaveCount(1);
  const closed = await pieces.count();
  expect(closed).toBeGreaterThan(1);
  for (let index = 1; index < closed; index += 1) await expect(pieces.nth(index)).toBeDisabled();
  await expect(main.getByText('انتهت مهلة إرجاعها', { exact: true })).toHaveCount(closed - 1);

  await main.getByRole('button', 'تحديد الكل').tap();
  await expect(pieces.first()).toBeChecked();
  await expect(main.getByText(/^1 قطع محددة، 0 جاهزة$/)).toBeVisible();
});

// #297 owner decision 2: once a confirmed visit accepts the order's last unit, the order is
// «مرتجع» and the desk can no longer open it. The payout window stays on the confirmed visit, and
// closing it closes the order with the reason. The reopen after the payout answers as the server
// does for a returned order (a stand-in; PHPUnit's OrderReturnedStatusSystemTest flips the order).
test('the desk closes the order with its reason when it cannot reopen after a confirmed return', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await signInStaff({ app, browser, screen }, credentials.user('manager'));
  const branchOrders = await browserApi(browser, '/api/store-manager/orders');
  const orderNumber = branchOrders.payload.data.orders.map((order) => order.order_number)
    .find((number: string) => /ORD-\d{8}-0001/.test(number)) as string;
  let lookups = 0;
  await browser.route('**/api/store-manager/return-orders**', async (route) => {
    lookups += 1;
    if (lookups === 1) return route.continue();
    const message = 'Only delivered orders can be returned.';
    return route.fulfill({ status: 422, json: { message, errors: { order_status: [message] } } });
  });

  await app.open('/store/returns');
  const orderField = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await orderField.fill(orderNumber);
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('heading', `قطع الطلب ${orderNumber}`)).toBeVisible({ timeout: 10_000 });
  const piece = main.getByRole('checkbox', 'Mosaic Mirror، القطعة 1');
  await piece.tap();
  await main.getByRole('button', 'سليمة Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('button', 'قبول الإرجاع Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('textbox', 'مبلغ الردّ Mosaic Mirror، القطعة 1').fill('0');
  await main.getByRole('button', 'تأكيد القرار').tap();
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  await expect(refund.getByText('قيمة القطع المقبولة')).toBeVisible({ timeout: 10_000 });
  await expect(refund.getByRole('region', 'ملخّص الصرف')).toContainText('$0');
  await refund.getByRole('button', 'ردّ المبلغ').tap();
  await expect(refund.getByRole('status').filter({ hasText: 'تم تسجيل الاستلام بلا صرف.' })).toBeVisible({ timeout: 10_000 });
  expect(lookups).toBe(2);

  await refund.press('Escape');
  await expect(refund).toHaveCount(0);
  await expect(main.getByRole('heading', `قطع الطلب ${orderNumber}`)).toHaveCount(0);
  await expect(main.getByRole('checkbox')).toHaveCount(0);
  await expect(orderField).toHaveAttribute('aria-invalid', 'true');
  await expect(main.getByText('يمكن إرجاع الطلبات المسلّمة فقط', { exact: true })).toBeVisible();
  await expect(main.getByText(/^تم تأكيد الإرجاع\. المبلغ المدفوع فعلياً:/)).toBeVisible();
});
