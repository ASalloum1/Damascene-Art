import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

async function openInspectedParcel({ app, browser, screen }) {
  await app.open('/daily-log');
  const main = screen.getByRole('main');
  const date = main.getByLabel('التاريخ');
  await expect(date).toBeVisible({ timeout: 15_000 });
  // E2ERefusedParcelsSeeder receives this order on a historical day with an explicit zero.
  const { day, reference } = await browser.evaluate(async () => {
    const { data } = await (await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } })).json();
    const order = data.orders.find(order => order.items.some(item => item.product_name === 'Inspected Parcel Plate'));
    return {
      day: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Damascus' }).format(new Date(order.refusal.received_at)),
      reference: order.order_number,
    };
  });
  await date.fill(day);
  const parcel = main.getByRole('row').filter({ hasText: 'Inspected Parcel Plate' });
  const unpaid = 'لم ندفع شيئاً للمندوب';
  await expect(parcel).toContainText(unpaid);

  async function correct(amount: string, reason: string) {
    await parcel.getByRole('button').tap();
    const action = 'تصحيح مبلغ المندوب';
    await screen.getByRole('dialog', 'تفاصيل الحركة').getByRole('button', action).tap();
    const dialog = screen.getByRole('dialog', action);
    await dialog.getByLabel('المبلغ المصحح').fill(amount);
    await dialog.getByLabel('سبب التصحيح').fill(reason);
    await dialog.getByRole('button', 'حفظ التصحيح').tap();
    await expect(dialog).toHaveCount(0);
  }

  return { main, day, reference, parcel, unpaid, correct };
}

test('an admin can void and restore courier payment from a received parcel in the daily log', { session: 'admin' }, async ({ app, browser, screen }) => {
  const { main, day, reference, parcel, unpaid, correct } = await openInspectedParcel({ app, browser, screen });
  await correct('12.50', 'Courier receipt');
  await expect(parcel).toContainText('دفعنا للمندوب: $12.50');
  await correct('0', 'Customer paid');
  await expect(parcel).toContainText(unpaid);
  await correct('7.25', 'Verified store payment');
  await expect(parcel).toContainText('دفعنا للمندوب: $7.25');
  await browser.reload();
  await expect(parcel).toContainText('دفعنا للمندوب: $7.25');
  // Restore the original zero through the other Admin entry point.
  await app.open('/expenses-vendors');
  await main.getByRole('tab', /المصروفات/).tap();
  const linked = main.getByRole('row').filter({ hasText: reference });
  await linked.getByRole('button', 'تصحيح المصروف').tap();
  const expense = screen.getByRole('dialog', 'تصحيح مصروف');
  await expense.getByLabel('المبلغ المصحح').fill('0');
  await expense.getByLabel('سبب التصحيح').fill('Restore the original answer');
  await expense.getByRole('button', 'حفظ التصحيح').tap();
  await expect(expense).toHaveCount(0);
  await expect(linked).toHaveCount(0);
  await app.open(`/daily-log?date=${day}`);
  await expect(parcel).toContainText(unpaid);
});

test('a zero correction shows an unpaid parcel and removes its cost from daily expenses', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const { main, day, reference, parcel, unpaid, correct } = await openInspectedParcel({ app, browser, screen });
  // The expense belongs to today, even though the parcel was received earlier.
  async function checkExpense(total: string) {
    await app.open('/daily-log?section=expenses');
    await expect(main.getByRole('heading', 'المصاريف اليومية')).toBeVisible();
    await main.getByRole('searchbox').fill(reference);
    await expect(main.getByText(`المجموع $${total}`, { exact: true })).toBeVisible();
  }
  await correct('12.50', 'Courier receipt');
  await expect(parcel).toContainText('دفعنا للمندوب: $12.50');
  await checkExpense('12.50');
  await app.open(`/daily-log?date=${day}`);
  await expect(parcel).toContainText('دفعنا للمندوب: $12.50');
  await correct('0', 'Customer paid');
  await expect(parcel).toContainText(unpaid);
  await agent.assert(
    'The Arabic daily log clearly identifies Inspected Parcel Plate as طرد مرفوض. Its amount cell says لم ندفع شيئاً للمندوب and shows no courier charge or refund.',
    { vision: 'only', timeout: 120_000 },
  );
  await checkExpense('0');
  await expect(main.getByRole('status')).toContainText('لا توجد حركات مطابقة للبحث');
});
