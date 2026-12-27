import type { Page } from 'playwright-core';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { placeOrder, portalApi } from '../../tests/support/portalApi.mjs';
import { openPeer } from './support/peer.ts';

// ADR 0064: a hand-over between a branch and the online store can be put right. The branch takes it back until the
// online store has counted the pieces, reports how many are missing, and the online store says how many arrived.
// The branch works in the test's own page and the online store in a second browser, on orders from the checkout.

const PRODUCT = 'Mosaic Mirror';
const customer = { email: 'customer1@example.com', password: 'password123' };

/** The place that prepares the order hands it over, whichever the checkout chose. */
async function handOverAnywhere(origin: string, number: string) {
  for (const [login, area] of [['manager', 'store-manager'], ['manager2', 'store-manager'], ['admin', 'admin']] as const) {
    const place = await portalApi(origin, 'staff', credentials.user(login).username, 'password123');
    const { tasks } = await place(`/api/${area}/order-fulfillment-tasks`);
    const task = tasks.find((item) => item.order_number === number);
    if (task) return place(`/api/${area}/order-fulfillment-tasks/${task.id}/handoff`, 'POST');
  }
  throw new Error(`No place prepares ${number}.`);
}

/** Coming back to a tab refreshes its home at once, not after its half minute. */
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

const TASKS = /\/api\/store-manager\/order-fulfillment-tasks(\?.*)?$/;

test('a hand-over is taken back, part of it is reported missing, and fewer pieces arrive than were sent', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const origin = new URL(app.baseUrl!).origin;
  const number = await placeOrder(origin, customer, PRODUCT, 3);
  const main = screen.getByRole('main');
  const toasts = screen.getByRole('region', 'الإشعارات');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  const row = main.getByTestId('dashboard-task-order_allocations_awaiting_handoff').filter({ hasText: number });
  await expect(row).toContainText('3 قطع', { timeout: 15_000 });

  const order = main.getByRole('article', `تفاصيل الطلب ${number}`);
  let opened = '';

  const peer = await openPeer(origin, credentials.user('online'));
  try {
    const incoming = peer.page.getByTestId('dashboard-task-incoming_allocations_awaiting_receipt').filter({ hasText: number });
    await peer.page.getByTestId('daily-workbench').waitFor();
    expect(await incoming.count()).toBe(0);

    // One press hands over. The row stays, says so, and takes it back.
    const undo = row.getByRole('button', /^تراجع/);
    const handOver = row.getByRole('button', /^تأكيد التسليم/);
    await handOver.tap();
    await expect(row).toContainText('سُلّم للأونلاين', { timeout: 10_000 });
    await expect(undo).toBeFocused();
    await expect(screen.getByRole('dialog')).toHaveCount(0);
    await comeBack(peer.page);
    await incoming.waitFor({ timeout: 10_000 });
    await undo.tap();
    await expect(handOver).toBeFocused({ timeout: 10_000 });
    await expect(row).not.toContainText('سُلّم للأونلاين');
    await expect(toasts).toContainText('تم التراجع، والقطع بانتظار التجهيز من جديد.');
    await comeBack(peer.page);
    await incoming.waitFor({ state: 'detached', timeout: 10_000 });

    // One of the three is not in the shop: the other two go on.
    await row.getByTestId(/^open-task-detail-/).tap();
    await expect(order).toBeVisible({ timeout: 10_000 });
    opened = await browser.url();
    await order.getByRole('button', 'تبليغ نقص').tap();
    const missing = order.getByLabel('كم ينقص؟ (المطلوب 3)');
    const report = order.getByRole('button', 'إرسال البلاغ');
    await expect(missing).toBeFocused();
    await expect(report).toBeDisabled();
    // Whoever says how many are missing cannot hand over all three past the question.
    const confirm = order.getByRole('button', 'تأكيد التسليم للنقل');
    await expect(confirm).toBeDisabled();
    await order.getByRole('button', 'إغلاق').tap();
    await expect(confirm).toBeEnabled();
    await order.getByRole('button', 'تبليغ نقص').tap();
    await missing.fill('4');
    await expect(order).toContainText('أدخل عدداً صحيحاً بين 1 و3.');
    await expect(report).toBeDisabled();
    await missing.fill('1');
    await expect(order).toContainText('يبقى للتسليم: قطعتان.');
    await order.getByLabel('ملاحظة النقص (اختيارية)').fill('كُسرت على الرف');
    await report.tap();
    await expect(order).toContainText('كُسرت على الرف', { timeout: 10_000 });
    await expect(missing).toHaveCount(0);
    await expect(confirm).toBeFocused();

    // Handed over from the order's page, taken back there, and handed over again.
    const takeBack = order.getByRole('button', 'تراجع عن التسليم');
    await expect(confirm).toHaveCount(1);
    await confirm.tap();
    await expect(takeBack).toBeVisible({ timeout: 10_000 });
    await takeBack.tap();
    await expect(confirm).toBeFocused({ timeout: 10_000 });
    await confirm.tap();
    await expect(takeBack).toBeVisible({ timeout: 10_000 });

    // The branch's page stays as it is from here on: its next press comes too late.
    const asNow = await browser.evaluate(async () => (await fetch('/api/store-manager/order-fulfillment-tasks', { headers: { Accept: 'application/json' } })).json());
    await browser.route(TASKS, (route) => route.fulfill({ json: asNow }));

    // Two were sent and one arrives.
    await peer.page.goto(`${origin}/store/orders?tab=orders`);
    await peer.page.getByRole('main').getByRole('button', { name: `فتح ${number}` }).click();
    const sent = peer.page.getByRole('region', { name: `${PRODUCT} من Damascene Art Downtown` }).filter({ hasText: 'بالطريق إلى الأونلاين' });
    await sent.getByRole('button', { name: 'وصل أقل' }).click();
    const arrived = sent.getByLabel('كم وصل؟ (أُرسل 2)');
    // Only the question confirms while it is open: the button above it would record both.
    const all = sent.getByRole('button', { name: 'تأكيد استلام قطعتين' });
    expect(await all.isDisabled()).toBe(true);
    await sent.getByRole('button', { name: 'إغلاق' }).click();
    expect(await all.isDisabled()).toBe(false);
    await sent.getByRole('button', { name: 'وصل أقل' }).click();
    await arrived.fill('0');
    await sent.getByText('إن لم يصل شيء فلا تؤكّد الاستلام').waitFor();
    expect(await sent.getByRole('button', { name: 'تأكيد الاستلام', exact: true }).isDisabled()).toBe(true);
    await arrived.fill('1');
    await sent.getByText('ناقص قطعة واحدة: يُبلَّغ المرسل ومدير المتاجر').waitFor();
    await sent.getByRole('button', { name: 'تأكيد الاستلام', exact: true }).click();
    const lost = peer.page.getByRole('region', { name: `${PRODUCT} من Damascene Art Downtown` }).filter({ hasText: 'لم تصل مع البقية' });
    await lost.waitFor({ timeout: 10_000 });

    await takeBack.tap();
    await expect(toasts).toContainText('أكّد المتجر الإلكتروني استلام هذه القطع قبل قليل، فلا يمكن التراجع عن تسليمها.', { timeout: 10_000 });

    // It turns up a day later: the online store confirms it on the record of the missing piece, and it goes to the order.
    await lost.getByRole('button', { name: /^TR-\d+$/ }).click();
    const record = peer.page.getByRole('dialog').filter({ hasText: number });
    await record.getByRole('spinbutton').fill('1');
    await record.getByRole('button', { name: 'تأكيد استلام الكمية' }).click();
    await peer.page.getByRole('region', { name: 'الإشعارات' }).getByText(`استلمنا قطعة واحدة للطلب ${number}.`).waitFor({ timeout: 10_000 });
    const online = await portalApi(origin, 'staff', credentials.user('online').username, 'password123');
    const { orders } = await online('/api/online-manager/orders');
    const { order: whole } = await online(`/api/online-manager/orders/${orders.find((item) => item.order_number === number).id}`);
    const pieces = whole.items[0].allocations.map(({ status, quantity }) => `${status} ${quantity}`).sort();
    expect(pieces).toEqual(['received 1', 'received 1', 'shortage 1']);
  } finally {
    await peer.close();
    await browser.unroute(TASKS);
  }

  // The page reads on: both came, and nothing is left to take back.
  await app.open(opened);
  await expect(order).toContainText('مستلم لدى الأونلاين', { timeout: 15_000 });
  await expect(order.getByRole('button', 'تراجع عن التسليم')).toHaveCount(0);
});

test('the online home counts an order\'s pieces, and says who looks for those that are missing', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const origin = new URL(app.baseUrl!).origin;
  const number = await placeOrder(origin, customer, PRODUCT, 3);
  await handOverAnywhere(origin, number);

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  const row = screen.getByRole('main').getByTestId('dashboard-task-incoming_allocations_awaiting_receipt').filter({ hasText: number });
  const all = row.getByRole('button', /^تأكيد استلام 3 قطع،/);
  const fewer = row.getByRole('button', /^وصل أقل،/);
  const count = row.getByLabel('كم وصل؟ (أُرسل 3)');
  await expect(all).toBeEnabled({ timeout: 15_000 });
  await fewer.tap();
  await expect(count).toBeFocused();
  await expect(all).toBeDisabled();
  await count.press('Escape');
  await expect(fewer).toBeFocused();
  await expect(all).toBeEnabled();

  // While the question is open only its own button confirms, and only a number that somebody typed.
  await fewer.tap();
  const confirm = row.getByRole('button', 'تأكيد الاستلام');
  await expect(count).toHaveValue('');
  await expect(confirm).toBeDisabled();
  await count.fill('2');
  await expect(row).toContainText('ناقص قطعة واحدة: يُبلَّغ المرسل ومدير المتاجر، والطلب ينتظر وصول الباقي أو بديلاً عنه.');
  await app.screenshot('online-home-fewer-arrived');
  await confirm.tap();
  await expect(screen.getByRole('region', 'الإشعارات')).toContainText('سُجّل استلام قطعتين، ولم تصل قطعة واحدة. أُبلغ المرسل ومدير المتاجر.', { timeout: 10_000 });
  const shortage = screen.getByRole('main').getByTestId('dashboard-task-order_shortages_awaiting_decision').filter({ hasText: number });
  await expect(shortage).toContainText('ناقص قطعة واحدة', { timeout: 10_000 });
});

test('who confirms that all arrived after a colleague counted fewer is told', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const origin = new URL(app.baseUrl!).origin;
  const number = await placeOrder(origin, customer, PRODUCT, 2);
  await handOverAnywhere(origin, number);
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  const row = screen.getByRole('main').getByTestId('dashboard-task-incoming_allocations_awaiting_receipt').filter({ hasText: number });
  const all = row.getByRole('button', /^تأكيد استلام قطعتين،/);
  await expect(all).toBeEnabled({ timeout: 15_000 });

  const colleague = await portalApi(origin, 'staff', credentials.user('online').username, 'password123');
  const order = (await colleague('/api/online-manager/orders')).orders.find((item) => item.order_number === number);
  await colleague(`/api/online-manager/orders/${order.id}/allocations/${order.items[0].allocations[0].id}/receive`, 'POST', { quantity: 1 });

  await all.tap();
  await expect(screen.getByRole('region', 'الإشعارات')).toContainText('أكّد شخص آخر استلام هذه القطع بعدد مختلف. راجع الطلب.', { timeout: 10_000 });
  await expect(row).toHaveCount(0, { timeout: 10_000 });
});
