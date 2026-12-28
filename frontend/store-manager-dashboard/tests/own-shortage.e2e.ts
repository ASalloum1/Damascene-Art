import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { placeOrder, portalApi } from '../../tests/support/portalApi.mjs';
import { openPeer } from './support/peer.ts';

// ADR 0064: what a branch cannot find for an order stays in its books until somebody says what became of it. The branch
// works in the test's own page, the online store and the admin in browsers of their own.

const PRODUCT = 'Mosaic Mirror';
const customer = { email: 'customer1@example.com', password: 'password123' };

test('a branch reports two pieces missing, finds one for the order, and the admin writes the other off', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const origin = new URL(app.baseUrl!).origin;
  const number = await placeOrder(origin, customer, PRODUCT, 3);
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  const online = await openPeer(origin, credentials.user('online'));
  const admin = await openPeer(origin, credentials.user('admin'));

  try {
    // The branch says how many it cannot find, and where they are followed up.
    await app.open('/store/');
    const toPrepare = main.getByTestId('dashboard-task-order_allocations_awaiting_handoff').filter({ hasText: number });
    await toPrepare.getByTestId(/^open-task-detail-/).tap({ timeout: 15_000 });
    const order = main.getByRole('article', `تفاصيل الطلب ${number}`);
    await order.getByRole('button', 'تبليغ نقص').tap({ timeout: 10_000 });
    await order.getByLabel('كم ينقص؟ (المطلوب 3)').fill('2');
    await order.getByLabel('ملاحظة النقص (اختيارية)').fill('ليست على الرف');
    await order.getByRole('button', 'إرسال البلاغ').tap();
    await expect(order.getByRole('button', 'إرسال البلاغ')).toHaveCount(0, { timeout: 10_000 });

    // The customer waits, so the online manager hears of it at once, and the notice opens the order.
    await online.page.getByRole('button', { name: /^الإشعارات/ }).click();
    // A name and a number stand between marks that keep their direction, so each is looked for alone.
    const notice = online.page.getByRole('dialog', { name: 'لوحة الإشعارات' }).getByRole('button').filter({ hasText: 'نقص في الطلب' }).filter({ hasText: number });
    await notice.filter({ hasText: 'الناقص قطعتان من' }).filter({ hasText: PRODUCT }).waitFor({ timeout: 10_000 });
    expect(await notice.count()).toBe(1);
    await notice.click();
    const missing = online.page.getByRole('region', { name: `${PRODUCT} من Damascene Art Downtown` }).filter({ hasText: 'ليست على الرف' });
    await missing.getByText('ما زال المصدر يبحث عنها').waitFor({ timeout: 10_000 });

    // It stands on the branch's home among its short transfers, and there the branch says what it found.
    await app.open('/store/');
    const toFollow = main.getByTestId('dashboard-task-transfer_shortages_to_follow_up').filter({ hasText: number });
    await expect(toFollow).toContainText('نقص في Mosaic Mirror: قطعتان', { timeout: 15_000 });
    await expect(toFollow).toContainText('ابحث عنها عندك');
    await toFollow.getByRole('button', /^متابعة النقص/).tap();
    const record = screen.getByRole('dialog', PRODUCT);
    await expect(record).toContainText(number, { timeout: 10_000 });
    await expect(record.getByLabel(`مسار ${PRODUCT}`)).toContainText('لم تُرسل');
    await expect(record.getByLabel(`مسار ${PRODUCT}`)).toContainText('الطلب بانتظارها');
    await expect(record.getByRole('region', 'سجل الحركة')).toContainText('أبلغ عن نقص قطعتين: ليست على الرف');
    await record.getByRole('spinbutton').fill('1');
    await record.getByRole('button', 'إبلاغ عن كمية وُجدت').tap();
    await expect(record).toContainText('ناقص 1، وُجد 1', { timeout: 10_000 });

    // The admin has the same record on the home: the found piece goes to the order that waits, the lost one is written off.
    await admin.page.goto(`${origin}/admin/`);
    const toReview = admin.page.getByTestId('dashboard-task-transfer_differences_awaiting_review').filter({ hasText: number });
    await toReview.filter({ hasText: 'لم تُرسل' }).getByRole('button', { name: /^مراجعة الفرق/ }).click({ timeout: 15_000 });
    const review = admin.page.getByRole('dialog', { name: PRODUCT });
    await review.getByText('اعتمادها يعيدها إلى الطلب ليجهّزها.').waitFor({ timeout: 10_000 });
    await review.getByRole('button', { name: 'اعتماد الكمية الموجودة' }).click();
    const said = admin.page.getByRole('region', { name: 'الإشعارات' });
    await said.getByText(`وافقت على إعادة قطعة واحدة إلى الطلب ${number}، ليجهّزها المرسل.`).waitFor({ timeout: 10_000 });
    await review.getByLabel('الكمية المفقودة وسببها').fill('1');
    await review.getByLabel('سبب الفاقد').fill('كُسرت عند التنظيف');
    await review.getByRole('button', { name: 'تسجيل فاقد' }).click();
    await review.getByText('سُوّي النقص بعد التحقق.').waitFor({ timeout: 10_000 });
    await review.getByText('وُجد 1، فُقد 1').waitFor();

    // The branch has two to prepare again and nothing left to look for. The order still needs a source for the third.
    await app.open('/store/');
    const again = main.getByTestId('home-order').filter({ hasText: number });
    await expect(again.getByTestId('dashboard-task-order_allocations_awaiting_handoff')).toHaveCount(2, { timeout: 15_000 });
    await expect(toFollow).toHaveCount(0);
    await online.page.reload();
    await missing.getByText('انتهت متابعة النقص في التحويل').waitFor({ timeout: 15_000 });
    await online.page.getByText('وُجدت قطعة واحدة في Damascene Art Downtown، وعادت للتجهيز').waitFor();

    const asOnline = await portalApi(origin, 'staff', credentials.user('online').username, 'password123');
    const { id } = (await asOnline('/api/online-manager/orders')).orders.find((item) => item.order_number === number);
    const { order: whole } = await asOnline(`/api/online-manager/orders/${id}`);
    expect(whole.items[0].allocations.map(({ status, quantity }) => `${status} ${quantity}`).sort()).toEqual(['reserved 1', 'reserved 1', 'shortage 1']);
  } finally {
    await online.close();
    await admin.close();
  }
});
