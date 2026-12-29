import { test } from '@e2e-dev/web';
import type { App, Screen } from 'e2e';
import { expect } from 'e2e';
import { readIn } from './support/header.ts';
import { askReturn, focusedText, orderTitle, pastOrder, receipt, returnForm } from './support/orders.ts';
import { shown } from './support/still.ts';
import { trouble } from './support/toast.ts';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php: the demo
// customer has one completed order (3 × Mosaic Mirror, cash on delivery, standard
// shipping), with a date on each recorded stage, delivery included.
// Its number is ORD-<placed date>-<id>, so match the pattern, not the date.
// tests/checkout.e2e.ts places a second order (status "new") for the same
// customer, so these tests pick the seeded order by its "delivered" status.
const ORDER_NUMBER = /^ORD-\d{8}-\d{4}$/;
const DELIVERED = 'تم التسليم';
const PRODUCT = 'Mosaic Mirror';

/** Opens the seeded order from «طلباتي». */
async function openDelivered(app: App, screen: Screen) {
  await app.open('/orders');
  await pastOrder(screen, DELIVERED).getByRole('link').tap();
  await expect(orderTitle(screen, 'وصلك طلبك')).toBeVisible({ timeout: 10_000 });
}

test('a past order says in one line that it was delivered and on which day', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders');
  const row = pastOrder(screen, DELIVERED);
  await expect(row.getByText(PRODUCT, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(row).toContainText(/تم التسليم في [0-9]/);
  await row.scrollIntoView();
  await shown(browser);
  await agent.assert(
    'In the list of past orders, one entry shows a picture of a mirror. Under the picture stand, one below the other, the bold name Mosaic Mirror, then one line that starts with تم التسليم في and goes on with a day and a month, then the number of the order, then the amount $299. Each line is easy to read, not pale or faint, none is cut off, and none overlaps the picture or another line.',
    { vision: 'only', timeout: 120_000 },
  );
});

// Owner, 28 Dec 2026: the real shop has customers with four orders on their way, and products with long names.
test('four orders on their way keep the words of their stage whole, and a long product name is not cut off on a phone', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/customers/orders', async (route) => {
    const response = await route.fetch(), body = await response.json();
    const past = body.data.orders.find((order: { status: string }) => order.status === 'completed');
    if (!past) throw new Error('Expected a seeded delivered order.');
    const current = ['new', 'processing', 'shipped', 'processing'].map((status, at) => ({ ...past, id: 9000 + at, status }));
    await route.fulfill({ status: 200, json: { ...body, data: { ...body.data, orders: [past, ...current] } } });
  });
  // Her custom requests would stand beside them, in rows of three.
  await browser.route(/\/api\/customers\/special-orders(\?|$)/, async (route) => { const response = await route.fetch(), body = await response.json(); await route.fulfill({ status: 200, json: { ...body, data: { ...body.data, special_orders: [] } } }); });
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders');
  await readIn(screen, 'en');
  const ways = screen.getByRole('main').getByRole('listitem').filter({ has: screen.getByRole('heading', { level: 2 }) });
  await expect(ways.getByRole('heading', 'We are preparing it')).toHaveCount(2, { timeout: 10_000 });
  await expect(browser.locator('.mo-going')).toHaveAttribute('data-count', '4');
  for (const width of [1440, 1280, 1024, 390]) {
    await browser.setViewport({ width, height: 900 });
    // Every word of a title stands on one line.
    expect(await browser.evaluate(() => [...document.querySelectorAll('.mo-way h2')].flatMap((title) => [...title.firstChild!.textContent!.matchAll(/\S+/g)].filter(({ index, 0: word }) => {
      const range = document.createRange();
      range.setStart(title.firstChild!, index);
      range.setEnd(title.firstChild!, index + word.length);
      return range.getClientRects().length > 1;
    }).map(([word]) => word))), `at ${width}px`).toEqual([]);
  }
  expect(await browser.evaluate((long) => [...document.querySelectorAll<HTMLElement>('.mo-past li strong')].map((name) => { (name.querySelector('bdi') ?? name).textContent = long; return name.scrollHeight - name.clientHeight > 2; }), 'صينية مثمّنة محفورة ومطعّمة بالصدف')).toEqual([false]);
});

test('a customer opens a delivered order with its products, return form and stages', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/account');
  await main.getByRole('navigation', 'أقسام حسابك').getByRole('link', /^طلباتي/).tap();
  await expect(browser).toHaveURL('/orders');
  const row = pastOrder(screen, DELIVERED);
  await expect(row).toHaveCount(1, { timeout: 10_000 });
  await expect.soft(row.getByText(ORDER_NUMBER)).toHaveCount(1);
  await expect.soft(row.getByText(PRODUCT, { exact: true })).toBeVisible();
  // E2ECheckoutInventorySeeder adds the fees accepted with this older order.
  await expect.soft(row.getByText('$299', { exact: true })).toBeVisible();

  const number = (await row.textContent())!.match(/ORD-\d{8}-\d{4}/)?.[0];
  await row.getByRole('link').tap();
  await expect(orderTitle(screen, 'وصلك طلبك')).toBeVisible({ timeout: 10_000 });
  await expect.soft(receipt(screen)).toContainText(number ?? 'the number of the order');
  await expect.soft(receipt(screen).getByRole('listitem').filter({ hasText: PRODUCT })).toContainText(/3 × \$\d+/);
  // An older order: its shipping and its wrapping are inside its total. The courier price is not one of its amounts.
  for (const language of ['ar', 'en'] as const) {
    if (language === 'en') await readIn(screen, 'en');
    const paper = language === 'ar' ? receipt(screen) : main.getByRole('region', 'Receipt');
    await expect.soft(paper).toContainText(language === 'ar' ? /الشحن\s*\$12\.50/ : /Shipping\s*\$12\.50/);
    await expect.soft(paper).toContainText(language === 'ar' ? /التغليف\s*\$30(?![\d.])/ : /Gift wrapping\s*\$30(?![\d.])/);
    await expect.soft(paper).toContainText(language === 'ar' ? /الإجمالي\s*\$299(?![\d.])/ : /Total\s*\$299(?![\d.])/);
    await expect.soft(paper).not.toContainText(/المبلغ الكلي|Grand total/);
    await expect.soft(main).not.toContainText('$8.25');
  }
  await readIn(screen, 'ar');
  await expect.soft(main.getByText('الدفع عند الاستلام', { exact: true })).toBeVisible();
  await expect.soft(main.getByText(/Bab Touma Street/)).toBeVisible();
  // Delivered is the end of the way: all four stages, and no next step.
  await expect.soft(main.getByRole('list', 'مراحل الطلب').getByRole('listitem')).toHaveCount(4);
  await expect.soft(main.getByText(/الخطوة التالية/)).toHaveCount(0);

  await askReturn(screen).tap();
  await expect.soft(returnForm(screen).getByRole('checkbox').first()).toBeFocused();
  await returnForm(screen).getByRole('button', 'ليس الآن').tap();
  await expect.soft(returnForm(screen)).toHaveCount(0);
  await expect.soft(askReturn(screen)).toBeVisible();
  expect.soft(await focusedText(browser)).toContain('أريد أن أُرجع شيئاً');
  await main.getByRole('link', 'كل طلباتي').tap();
  await expect(row).toBeVisible();
});

test('recorded dates stay on their own stage in both the list and the legacy tracking destination', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const order = {
    id: 71, order_number: 'ORD-SHIPPED', status: 'shipped', items_count: 1, total_price: 40,
    shipping: { city: 'Berlin', country: 'DE' },
    placed_at: '2026-11-18T12:00:00Z',
    product_carts: [{ id: 12, product: { name: 'Copper Tray' }, count: 1, sum_price: 40 }],
    tracking_steps: [
      { key: 'new', date: '2026-11-18T12:00:00Z' },
      { key: 'processing', date: null },
      { key: 'shipped', date: '2026-11-21T12:00:00Z' },
      { key: 'completed', date: null },
    ],
  };
  await browser.route('**/api/customers/orders', (route) => route.fulfill({ json: { data: { orders: [order] } } }));
  await browser.route('**/api/customers/orders/71', (route) => route.fulfill({ json: { data: { order } } }));
  await app.open('/tracking');
  await expect(browser).toHaveURL('/orders');
  const card = main.getByRole('listitem').filter({ hasText: 'ORD-SHIPPED' });
  await expect(card.getByRole('heading', 'في الطريق إليك')).toBeVisible({ timeout: 10_000 });
  await expect.soft(card).toContainText('الخطوة التالية: يصلك طلبك');
  await expect.soft(card).toContainText('Copper Tray');
  // The day of the stage where the order is now, not the day it was ordered.
  await expect.soft(card).toContainText('21 تشرين الثاني');
  await expect.soft(card).not.toContainText('18 تشرين الثاني');
  await expect(card.getByRole('link', 'افتح الطلب ORD-SHIPPED')).toHaveAttribute('href', '/orders/71');

  await app.open('/tracking/71');
  await expect(browser).toHaveURL('/orders/71');
  await expect(orderTitle(screen, 'في الطريق إليك')).toBeVisible({ timeout: 10_000 });
  await expect.soft(receipt(screen)).toContainText('ORD-SHIPPED');
  await expect.soft(main.getByText('Berlin، ألمانيا')).toBeVisible();
  const stages = main.getByRole('list', 'مراحل الطلب').getByRole('listitem');
  await expect.soft(stages).toHaveText(['وصلنا طلبك 18 تشرين الثاني', 'جهّزناه لك', 'في الطريق إليك', 'يصلك طلبك']);
  await expect.soft(stages.getByRole('button', 'في الطريق إليك')).toHaveAttribute('aria-current', 'step');
  await expect.soft(main.getByText('خرج طلبك من المتجر. 21 تشرين الثاني 2026')).toBeVisible();
  await expect.soft(askReturn(screen)).toHaveCount(0);
});

// ADR 0027: whether the courier price can be told apart from the total, and whether the receipt
// builds up to «المبلغ الكلي» as the final amount, is in the pixels. CI has no model, so it runs with
// --exclude-tag live-model.
test('the amounts of a shipped order with a courier price are easy to tell apart', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const main = screen.getByRole('main');
  const order = {
    id: 72, order_number: 'ORD-COURIER', status: 'shipped', items_count: 2, products_count: 1,
    subtotal: 190, discount: 0, shipping_cost: 0, wrapping_cost: 0, total_price: 190,
    payment_method: 'cash_on_delivery', placed_at: '2026-12-12T12:00:00Z', shipped_at: '2026-12-14T12:00:00Z',
    shipping: { pay_courier_separately: true, agreed_shipping_price: 12.5, country: 'SY', city: 'Damascus', address: 'Al-Hamidiyah Street 12' },
    product_carts: [{ id: 21, product: { name: 'Damascus Lantern' }, count: 2, sum_price: 190 }],
    tracking_steps: [
      { key: 'new', date: '2026-12-12T12:00:00Z' },
      { key: 'processing', date: '2026-12-13T12:00:00Z' },
      { key: 'shipped', date: '2026-12-14T12:00:00Z' },
      { key: 'completed', date: null },
    ],
  };
  await browser.route('**/api/customers/orders', (route) => route.fulfill({ json: { data: { orders: [order] } } }));
  await browser.route('**/api/customers/orders/72', (route) => route.fulfill({ json: { data: { order } } }));
  await browser.setViewport({ width: 1440, height: 900 });

  await app.open('/orders');
  const card = main.getByRole('listitem').filter({ hasText: 'ORD-COURIER' });
  await expect(card).toContainText('$190، وللمندوب $12.50', { timeout: 10_000 });
  await agent.assert(
    'Under the large words في الطريق إليك, one line of the order names two amounts: $190 and, after the word وللمندوب, $12.50. The words between them make clear that $12.50 goes to the courier. The letters of that line are dark on the light page, neither pale nor faint.',
    { vision: true, timeout: 120_000 },
  );

  await app.open('/orders/72');
  await expect(orderTitle(screen, 'في الطريق إليك')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Damascus، سوريا')).toBeVisible();
  await expect(receipt(screen)).toContainText(/الإجمالي\s*\$190\s*الشحن \(للمندوب\)\s*\$12\.50\s*المبلغ الكلي\s*\$202\.50/);
  await receipt(screen).getByText('المبلغ الكلي').scrollIntoView();
  await agent.assert(
    'The receipt lists الإجمالي $190, then الشحن (للمندوب) $12.50, then المبلغ الكلي $202.50 as its last amount. All three names and amounts are easy to read, not pale or faint, each amount stands on the row of its name, and it is clear which amount is the grand total.',
    { vision: true, timeout: 120_000 },
  );
});

// Owner, 29 Dec 2026: what the customer pays in all is the large amount of the receipt, and its name is large too.
test('the large amount of a receipt is what the customer pays in all', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const order = (id: number, courier: number | null) => ({
    id, order_number: `ORD-LARGE-${id}`, status: 'shipped', items_count: 1, products_count: 1,
    subtotal: 1298, discount: 0, shipping_cost: 0, wrapping_cost: 0, total_price: 1298,
    payment_method: 'cash_on_delivery', placed_at: '2026-12-12T12:00:00Z', shipped_at: '2026-12-14T12:00:00Z',
    shipping: { pay_courier_separately: true, agreed_shipping_price: courier, country: 'SY', city: 'Damascus', address: 'Al-Hamidiyah Street 12' },
    product_carts: [{ id: 31, product: { name: 'Damascus Lantern' }, count: 1, sum_price: 1298 }],
    tracking_steps: [{ key: 'new', date: '2026-12-12T12:00:00Z' }, { key: 'processing', date: '2026-12-13T12:00:00Z' }, { key: 'shipped', date: '2026-12-14T12:00:00Z' }, { key: 'completed', date: null }],
  });
  await browser.route('**/api/customers/orders/73', (route) => route.fulfill({ json: { data: { order: order(73, 12.5) } } }));
  await browser.route('**/api/customers/orders/74', (route) => route.fulfill({ json: { data: { order: order(74, null) } } }));
  /** The names and amounts of the receipt whose letters are larger than those of its other rows, and what does not fit. */
  const read = () => browser.evaluate(() => {
    const rows = Array.from(document.querySelectorAll<HTMLElement>('main dl > div')).filter((row) => row.querySelector('.money'));
    const size = (node: Element | null) => parseFloat(getComputedStyle(node!).fontSize);
    const least = Math.min(...rows.map((row) => size(row.querySelector('dd'))));
    return {
      large: rows.filter((row) => size(row.querySelector('dd')) > least * 1.5 || rows.length === 1).map((row) => row.innerText.replace(/\s+/g, ' ').trim()),
      nameToAmount: rows.map((row) => size(row.querySelector('dt')) / size(row.querySelector('dd'))).reduce((a, b) => Math.min(a, b)),
      outside: rows.filter((row) => { const box = row.getBoundingClientRect(); return Array.from(row.children).some((part) => { const own = part.getBoundingClientRect(); return own.left < box.left - 1 || own.right > box.right + 1 || part.scrollWidth > part.clientWidth + 1; }); }).length,
    };
  });
  for (const width of [1440, 390]) for (const language of ['ar', 'en'] as const) {
    const arabic = language === 'ar', at = `${width}, ${language}`;
    await browser.setViewport({ width, height: 900 });
    for (const [id, name, amount] of [[73, arabic ? 'المبلغ الكلي' : 'Grand total', '$1,310.50'], [74, arabic ? 'الإجمالي' : 'Total', '$1,298']] as const) {
      await app.open(`/orders/${id}?lang=${language}`);
      await expect(main.getByRole('region', arabic ? 'إيصال الطلب' : 'Receipt')).toContainText(`ORD-LARGE-${id}`, { timeout: 10_000 });
      const seen = await read();
      expect.soft(seen.large, at).toEqual([`${name} ${amount}`]);
      expect.soft(seen.nameToAmount, at).toBeGreaterThan(0.7);
      expect.soft(seen.outside, at).toBe(0);
    }
  }
});

test('a refused return request shows Arabic copy, never the server English, and keeps the choices', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/customers/orders/*/return-requests', (route) => route.fulfill({
    status: 409,
    json: { message: 'This order already has an open return request.' },
  }));

  await openDelivered(app, screen);
  await askReturn(screen).tap();
  const returns = returnForm(screen);
  await returns.getByRole('checkbox').first().check();
  await returns.getByRole('combobox', 'السبب').selectOption({ value: 'store_error' });
  await returns.getByRole('button', 'أرسل طلب الإرجاع').tap();

  await expect.soft(trouble(screen, 'لهذا الطلب طلب إرجاع مفتوح بالفعل، حدّث الصفحة لمتابعته.')).toBeVisible({ timeout: 10_000 });
  await expect.soft(returns.getByRole('checkbox').first()).toBeChecked();
  await expect.soft(returns.getByRole('combobox', 'السبب')).toHaveValue('store_error');
  await expect.soft(screen.getByText(/open return request/)).toHaveCount(0);
});

test('the return form asks for a product and its reason, and speaks of products, not pieces', { session: 'customer' }, async ({ app, browser, screen }) => {
  await openDelivered(app, screen);
  await askReturn(screen).tap();
  const returns = returnForm(screen);
  const send = returns.getByRole('button', 'أرسل طلب الإرجاع');

  // Seeded: 3 × Mosaic Mirror, so three units to choose from.
  await expect(returns.getByRole('checkbox')).toHaveCount(3);
  await expect.soft(returns).not.toContainText(/قطع/);
  await expect.soft(returns.getByRole('checkbox', `طلب إرجاع الوحدة 1 من ${PRODUCT}`)).toBeVisible();
  await returns.getByRole('checkbox').last().focus();
  await send.tap();
  await expect.soft(returns.getByRole('alert')).toHaveText('اختر منتجًا واحدًا على الأقل لطلب الإرجاع.');
  await expect.soft(returns.getByRole('checkbox').first()).toBeFocused();

  // The reason says which unit it is for.
  await returns.getByRole('checkbox').nth(1).check();
  await expect.soft(returns.getByRole('alert')).toHaveCount(0);
  await send.tap();
  const second = returns.getByRole('group', 'الوحدة 2 من 3');
  const reason = second.getByRole('combobox', 'السبب');
  await expect.soft(reason).toBeFocused();
  const missing = second.getByText('حدّد سبب الإرجاع لهذه الوحدة.');
  await expect.soft(missing).toBeVisible();
  await reason.selectOption({ value: 'arrival_damage' });
  await expect.soft(missing).toHaveCount(0);
  await expect.soft(reason).not.toHaveAttribute('aria-invalid', 'true');
  await returns.getByRole('button', 'ليس الآن').tap();
  await expect.soft(askReturn(screen)).toBeVisible();
  expect.soft(await focusedText(browser)).toContain('أريد أن أُرجع شيئاً');
});

// #179: what the seeded customer cannot show.
test('orders that fail to load say so in the page language, and load again', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const list = '**/api/customers/orders';
  const one = '**/api/customers/orders/*';
  const down = { status: 500, json: { message: 'Internal error' } };
  await browser.route(list, (route) => route.fulfill(down));
  await browser.route(one, (route) => route.fulfill(down));
  await app.open('/orders');
  const card = main.getByRole('alert');
  await expect.soft(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.', { timeout: 10_000 });
  await readIn(screen, 'en');
  await expect.soft(card).toContainText('Something went wrong on the server. Try again shortly.');
  await readIn(screen, 'ar');
  await browser.unroute(list);
  await card.getByRole('button', 'إعادة المحاولة').tap();
  await pastOrder(screen, DELIVERED).getByRole('link').tap();

  // The order's own page.
  await expect(orderTitle(screen, 'تعذّر تحميل الطلب')).toBeVisible({ timeout: 10_000 });
  await expect.soft(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await browser.unroute(one);
  await card.getByRole('button', 'إعادة المحاولة').tap();
  await expect(orderTitle(screen, 'وصلك طلبك')).toBeVisible({ timeout: 10_000 });
});

test('the return form words its messages in the language chosen after them', { session: 'customer' }, async ({ app, screen }) => {
  await openDelivered(app, screen);
  await askReturn(screen).tap();
  await returnForm(screen).getByRole('button', 'أرسل طلب الإرجاع').tap();
  await expect(returnForm(screen).getByRole('alert')).toHaveText('اختر منتجًا واحدًا على الأقل لطلب الإرجاع.');
  await readIn(screen, 'en');
  await expect(screen.getByRole('main').getByRole('form', 'What goes back?').getByRole('alert')).toHaveText('Choose at least one product to return.');
});

test('one long word in an order stays inside the page on a phone', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const word = 'شارعطويلجدابدونفراغات'.repeat(3);
  await browser.route('**/api/customers/orders/*', async (route) => {
    const upstream = await route.fetch();
    const body = await upstream.json();
    body.data.order.shipping.street = word;
    body.data.order.product_carts[0].product = { ...body.data.order.product_carts[0].product, name: word, english_name: word };
    return route.fulfill({ status: 200, json: body });
  });
  await browser.setViewport({ width: 390, height: 844 });
  await openDelivered(app, screen);
  await expect(receipt(screen).getByText(word)).toBeVisible();
  await expect(main.getByText(`${word}، Damascus، 10011، Syria`)).toBeVisible();
  expect(await browser.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('a sent return keeps the original numbers of the selected units, including after reload', { session: 'customer' }, async ({ app, browser, screen }) => {
  await openDelivered(app, screen);
  await askReturn(screen).tap();
  const form = returnForm(screen);
  for (const n of [1, 3]) {
    await form.getByRole('checkbox', `طلب إرجاع الوحدة ${n} من ${PRODUCT}`).check();
    await form.getByRole('group', `الوحدة ${n} من 3`).getByRole('combobox', 'السبب').selectOption({ value: 'arrival_damage' });
  }
  await form.getByRole('button', 'أرسل طلب الإرجاع').tap();
  const rows = screen.getByRole('main').getByRole('listitem').filter({ hasText: PRODUCT });
  await expect(screen.getByText(/طلبك قيد المتابعة/)).toBeVisible();
  for (const n of [1, 3]) await expect.soft(rows.filter({ hasText: `الوحدة ${n} من 3` })).toContainText('بانتظار مراجعة الفرع');

  await browser.reload();
  await readIn(screen, 'en');
  for (const n of [1, 3]) await expect.soft(rows.filter({ hasText: `Unit ${n} of 3` })).toContainText('Awaiting branch review');
});
