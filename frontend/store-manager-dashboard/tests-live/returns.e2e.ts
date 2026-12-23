import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { browserApi } from '../tests/support/staffSignIn';
import { formatCurrency } from '../../shared/staffCurrency.mjs';

test('a recent in-store sale opens with a separate share for each accepted piece', {
  session: 'store-manager', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 1000 });
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const add = main.getByRole('button', 'إضافة Mosaic Mirror');
  await add.tap();
  await add.tap();
  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  const review = screen.getByRole('dialog');
  await review.getByLabel('الإجمالي المتفق عليه').fill('40.01');
  await review.getByRole('button', 'تثبيت البيع').tap();
  const receipt = main.getByRole('article', 'فاتورة البيع المؤكد');
  await expect(receipt).toContainText('$40.01');
  const invoice = (await receipt.textContent()).match(/POS-\d+/)?.[0];
  if (!invoice) throw new Error('Missing confirmed invoice number');

  await app.open('/store/returns');
  await expect(main.getByRole('button', 'مبيعات آخر 3 أيام')).toBeVisible();
  await agent.act('افتح قائمة «مبيعات آخر 3 أيام» لرؤية الفواتير المتاحة للإرجاع.');
  const sales = screen.getByRole('dialog', 'مبيعات آخر 3 أيام');
  await expect(sales).toContainText(invoice);
  await sales.getByRole('button', new RegExp(invoice)).tap();
  await main.getByRole('button', 'تحديد الكل').tap();
  for (const [ordinal, share] of [[1, '20.01'], [2, '20.00']] as const) {
    const piece = 'Mosaic Mirror، القطعة ' + ordinal;
    await main.getByRole('button', 'سليمة ' + piece).tap();
    await main.getByRole('button', 'قبول الإرجاع ' + piece).tap();
    const card = main.getByRole('article').filter({ hasText: piece });
    await expect(card.getByRole('textbox', /مبلغ الردّ/)).toHaveValue(share);
  }
  await main.getByRole('button', 'تأكيد القرار').tap();
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  await expect(refund.getByRole('listitem').filter({ hasText: 'القطعة 1' })).toContainText('$20.01');
  await expect(refund.getByRole('listitem').filter({ hasText: 'القطعة 2' })).toContainText('$20');
  await expect(refund.getByRole('textbox')).toHaveCount(0);
  await expect(browser.locator('#refunded-amount')).toHaveText('$40.01');
});

test('an online refund makes the reduced pieces and shipping easy to reconcile before paying', {
  session: 'store-manager', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 1100 });
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  const orders = (await browserApi(browser, '/api/store-manager/orders')).payload.data.orders;
  const number = orders.find(order => /ORD-\d{8}-0001/.test(order.order_number)).order_number;
  const lookup = await browserApi(browser, '/api/store-manager/return-orders?order_number=' + number);
  const shipping = lookup.payload.data.order.shipping_fee;
  expect(shipping).toBeGreaterThan(0);
  await main.getByLabel('رقم الطلب أو فاتورة بيع الفرع').fill(number);
  await main.getByRole('button', 'بحث').tap();
  await main.getByRole('button', 'تحديد الكل').tap();
  for (const [ordinal, amount] of [[1, '18.75'], [2, '22.50'], [3, '85.50']] as const) {
    const piece = 'Mosaic Mirror، القطعة ' + ordinal;
    await main.getByRole('button', 'سليمة ' + piece).tap();
    await main.getByRole('button', 'قبول الإرجاع ' + piece).tap();
    const card = main.getByRole('article').filter({ hasText: piece });
    const field = card.getByRole('textbox', /مبلغ الردّ/);
    await expect(field).toHaveValue('85.50');
    await field.fill(amount);
  }
  await main.getByRole('button', 'تأكيد القرار').tap();
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  await refund.getByLabel('سبب الإرجاع').selectOption({ value: 'store_error' });
  await expect(refund.getByText('ردّ تكلفة الشحن')).toBeVisible();
  await expect(refund.getByRole('button', 'ردّ المبلغ')).toBeEnabled();
  await agent.assert(
    'في نافذة ردّ المبلغ، يمكن تمييز مبلغ كل قطعة بجوارها بوضوح، $18.75 للقطعة 1 و$22.50 للقطعة 2 و$85.50 للقطعة 3. تظهر كقيم للقراءة فقط. يظهر ردّ الشحن {shipping} منفصلاً ويطابق كل من «إجمالي الفاتورة» و«المبلغ المُعاد للعميل» مجموع القطع والشحن {total}. اختلاف الإجماليين خطأ.',
    { vision: true, timeout: 120_000, params: { shipping: formatCurrency(shipping), total: formatCurrency(126.75 + shipping) } },
  );
  await expect(browser.locator('#refunded-amount')).toHaveText(formatCurrency(126.75 + shipping));
});
