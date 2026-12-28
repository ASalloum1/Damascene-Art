import assert from 'node:assert/strict';
import { formatCurrency } from '../../shared/staffCurrency.mjs';
import { capturedEmails } from '../../tests/support/capturedEmails.mjs';
import { signedMoney } from '../../tests/support/signedMoney.mjs';
import { journey } from './shop.js';

const money = (cents: number) => formatCurrency(cents / 100);
const decimal = (cents: number) => (cents / 100).toFixed(2);

journey('A branch pays a vendor and an expense, the admin closes a short count and collects the till in two withdrawals', async ({ login, db, check, url }) => {
  const branch = await login('manager');
  const admin = await login('admin');
  const site = 'فرع الحميدية';
  const store = Number(db.prepare('SELECT id FROM stores WHERE name = ?').get(site)!.id);
  const cash = (id: number | null) => Number(db.prepare(`SELECT sum(round(signed_amount * 100)) AS cents
    FROM treasury_movements WHERE store_id IS ?`).get(id)!.cents);
  const opening = cash(store);
  const management = cash(null);
  const lastMovement = db.prepare('SELECT max(id) AS id FROM treasury_movements').get()!.id;
  const movements = () => db.prepare(`SELECT store_id, movement_type, source_id, round(signed_amount * 100) AS cents
    FROM treasury_movements WHERE id > ? ORDER BY id`).all(lastMovement);
  const lastNotice = db.prepare('SELECT max(id) AS id FROM system_notifications').get()!.id;
  const notices = (kind: string) => db.prepare(`SELECT audience, store_id, translation FROM system_notifications
    WHERE id > ? AND json_extract(translation, '$.key') = ? ORDER BY id`).all(lastNotice, kind);
  const forbidden = await branch.request.get('/api/admin/treasury/management', { headers: { Origin: url, Accept: 'application/json' } });
  assert.equal(forbidden.status(), 403);

  // The admin opens the till before the branch spends anything. A stale full
  // withdrawal would overdraw the branch even if both entries were balanced.
  const desk = admin.getByRole('main');
  const row = desk.getByTestId(`treasury-site-${store}`);
  const dialog = admin.getByRole('dialog');
  await admin.goto('/admin/treasury-management');
  await row.getByRole('button', { name: 'سحب نقد' }).click();
  await dialog.getByTestId('full-reset-btn').click();
  assert.equal(await dialog.getByTestId('withdraw-site-calculated').innerText(), money(opening));

  const vendor = 'مورد صناديق التعبئة';
  const expense = 'أشرطة لتغليف الصناديق';
  const main = branch.getByRole('main');
  await branch.goto('/store/expenses-vendors');
  await main.getByRole('button', { name: 'فاتورة تاجر جديدة' }).first().click();
  const form = branch.getByRole('dialog');
  await form.getByLabel('اسم التاجر').fill(vendor);
  await form.getByLabel('إجمالي الفاتورة').fill('40');
  await form.getByRole('button', { name: 'حفظ الفاتورة' }).click();
  const invoice = branch.getByTestId('invoice-panel');
  await invoice.getByRole('group', { name: 'المتبقي للتاجر' }).getByText('$40', { exact: true }).waitFor();
  assert.deepEqual(movements(), [], 'An invoice creates a debt without moving cash');
  await invoice.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await form.getByLabel('مبلغ الدفعة').fill('15.25');
  await form.getByRole('button', { name: 'تسجيل دفعة $15.25' }).click();
  await invoice.getByRole('group', { name: 'المتبقي للتاجر' }).getByText('$24.75', { exact: true }).waitFor();
  await check(branch, 'vendor-payment');
  await invoice.getByRole('button', { name: 'إغلاق' }).click();
  await main.getByRole('button', { name: 'تسجيل مصروف' }).click();
  await form.getByLabel('وصف المصروف').fill(expense);
  await form.getByLabel('التصنيف').selectOption('supplies');
  await form.getByLabel('المبلغ المدفوع').fill('4.75');
  await form.getByRole('button', { name: 'حفظ المصروف' }).click();
  await form.waitFor({ state: 'hidden' });
  const payment = db.prepare(`SELECT p.id, p.amount, i.total_amount FROM vendor_invoices i
    JOIN vendors v ON v.id = i.vendor_id JOIN vendor_invoice_payments p ON p.vendor_invoice_id = i.id
    WHERE i.store_id = ? AND v.name = ?`).get(store, vendor)!;
  const supplies = db.prepare(`SELECT id, amount FROM store_expenses
    WHERE store_id = ? AND description = ? AND category = 'supplies'`).get(store, expense)!;
  assert.deepEqual([payment.total_amount, payment.amount, supplies.amount], [40, 15.25, 4.75]);
  assert.deepEqual(movements().map(m => [m.store_id, m.movement_type, m.source_id, m.cents]), [
    [store, 'vendor_invoice_payment', payment.id, -1525], [store, 'store_expense', supplies.id, -475],
  ]);
  const book = opening - 2000;
  assert.equal(cash(store), book);

  const stale = admin.waitForResponse('**/api/admin/treasury/withdrawals');
  await dialog.getByTestId('confirm-withdraw-btn').click();
  assert.equal((await stale).status(), 409);
  await dialog.getByText(/تغير رصيد/).waitFor();
  assert.match(await dialog.innerText(), /راجع الرصيد والمبلغ ثم أكد الحركة مجدداً/);
  assert.equal(await dialog.getByTestId('withdraw-site-calculated').innerText(), money(book));
  assert.equal(movements().length, 2);
  assert.deepEqual(notices('treasury_withdrawal'), []);
  await check(admin, 'stale-withdrawal');
  await dialog.getByRole('button', { name: 'إلغاء', exact: true }).click();

  await admin.goto('/admin/expenses-vendors');
  await desk.getByRole('searchbox', { name: 'بحث في السجلات' }).fill(vendor);
  await desk.getByRole('row').filter({ hasText: vendor }).filter({ hasText: site }).getByRole('button', { name: /فتح فاتورة/ }).click();
  const audit = admin.getByTestId('invoice-panel');
  await audit.getByRole('group', { name: 'مدفوع للتاجر' }).getByText('$15.25').waitFor();
  await audit.getByRole('group', { name: 'المتبقي للتاجر' }).getByText('$24.75').waitFor();
  await check(admin, 'admin-invoice');
  await admin.goto('/admin/daily-log?section=expenses');
  await desk.getByRole('searchbox').fill(expense);
  await desk.getByRole('table', { name: 'المصاريف اليومية' }).getByRole('row')
    .filter({ hasText: expense }).filter({ hasText: site }).getByText('$4.75', { exact: true }).waitFor();
  await check(admin, 'admin-expense');

  const till = main.getByTestId('rail-calculated-treasury');
  const verdict = main.getByTestId('rail-cash-count-pill');
  async function count(actual: number, status: string) {
    await branch.goto('/store/');
    await till.filter({ hasText: money(book) }).waitFor();
    await main.getByTestId('open-cash-count-popup').click();
    const popup = branch.getByTestId('centered-popup-dialog');
    const input = popup.getByRole('spinbutton');
    const save = popup.getByRole('button', { name: 'حفظ العدّ الفعلي' });
    assert.equal(await input.inputValue(), '');
    assert.ok(await save.isDisabled());
    await input.fill(decimal(actual));
    await save.click();
    await popup.waitFor({ state: 'hidden' });
    await verdict.filter({ hasText: status }).waitFor();
    const record = db.prepare(`SELECT * FROM treasury_cash_counts WHERE store_id = ? ORDER BY id DESC LIMIT 1`).get(store)!;
    assert.deepEqual([record.calculated_amount, record.actual_amount, record.variance_amount],
      [book / 100, actual / 100, (actual - book) / 100]);
    assert.equal(movements().length, 2, 'The count must leave both ledgers alone');
    return record.id;
  }
  await count(book, 'مطابق');
  assert.deepEqual(notices('cash_count_variance'), []);
  const counted = book - 325;
  const id = await count(counted, 'فرق');
  await check(branch, 'short-count');
  const variance = notices('cash_count_variance');
  assert.deepEqual(variance.map(n => [n.audience, n.store_id, JSON.parse(String(n.translation)).count]), [['admin', store, id]]);
  await admin.getByRole('button', { name: /^الإشعارات/ }).click();
  const alert = admin.getByRole('dialog', { name: 'لوحة الإشعارات' }).getByRole('button')
    .filter({ hasText: `العدّ رقم ${id}.` }).filter({ hasText: site });
  await alert.waitFor();
  await check(admin, 'admin-bell');
  // The text alone cannot tell whether the minus is drawn after the amount in RTL.
  const signs = await admin.evaluate(signedMoney, '[role="dialog"] li button');
  assert.deepEqual(signs.filter(entry => entry.text === '−$3.25'), [{ text: '−$3.25', sign: 'left' }]);
  await alert.click();
  const detail = desk.getByRole('article').filter({ hasText: `تفاصيل العدّ رقم ${id}` });
  await detail.getByText('−$3.25', { exact: true }).waitFor();
  assert.deepEqual(await detail.locator('dd').allInnerTexts(), [money(counted), money(book), '−$3.25']);
  await check(admin, 'variance-notice');

  await admin.goto('/admin/treasury-management');
  const reason = 'تثبيت نقص النقد بعد إعادة العدّ';
  await row.getByRole('button', { name: 'تسوية الفرق' }).click();
  await dialog.getByLabel('سبب الفرق (إلزامي)').fill(reason);
  await dialog.getByRole('button', { name: /تثبيت تسوية/ }).click();
  await row.getByRole('button', { name: 'عكس التسوية' }).waitFor();
  const adjustment = db.prepare('SELECT * FROM treasury_variance_adjustments WHERE treasury_cash_count_id = ?').get(id)!;
  assert.deepEqual([adjustment.variance_amount, adjustment.reason, adjustment.store_id], [-3.25, reason, store]);
  assert.equal(cash(store), counted);
  assert.equal(cash(null), management);
  assert.deepEqual(notices('variance_adjustment').map(n => [n.audience, n.store_id]), [['store-manager', store]]);
  // Leave the workbench open across the admin's adjustment and wait for its own refresh.
  await branch.bringToFront();
  await till.filter({ hasText: money(counted) }).waitFor({ timeout: 45_000 });
  await verdict.filter({ hasText: /^مطابق$/ }).waitFor();
  await check(branch, 'adjusted-count');

  async function withdraw(mode: 'partial' | 'full', before: number, amount: number) {
    await row.getByRole('button', { name: 'سحب نقد' }).click();
    assert.equal(await dialog.getByTestId('withdraw-site-calculated').innerText(), money(before));
    const confirm = dialog.getByTestId('confirm-withdraw-btn');
    if (mode === 'partial') {
      await dialog.getByRole('button', { name: /سحب جزئي/ }).click();
      const input = dialog.getByLabel(/المبلغ المسحوب/);
      await input.fill(decimal(before + 1));
      assert.ok(await confirm.isDisabled());
      await input.fill(decimal(amount));
    } else {
      await dialog.getByTestId('full-reset-btn').click();
      await dialog.getByTestId('toggle-count-disclosure').click();
      await dialog.getByLabel('المبلغ المعدود فعلياً في الصندوق').fill(decimal(before));
    }
    const after = before - amount;
    const received = management + counted - after;
    assert.equal(await dialog.getByTestId('withdraw-preview-site').innerText(), money(after));
    assert.equal(await dialog.getByTestId('withdraw-preview-mgmt').innerText(), money(received));
    await check(admin, `withdraw-${mode}`);
    await confirm.click();
    await dialog.waitFor({ state: 'hidden' });
    await row.getByRole('cell').first().getByText(money(after), { exact: true }).waitFor();
    const withdrawal = db.prepare('SELECT * FROM treasury_withdrawals ORDER BY id DESC LIMIT 1').get()!;
    assert.deepEqual([withdrawal.mode, withdrawal.amount, withdrawal.source_store_id], [mode, amount / 100, store]);
    assert.equal(withdrawal.treasury_cash_count_id !== null, mode === 'full');
    const legs = movements().filter(m => m.source_id === withdrawal.id && ['treasury_withdrawal', 'management_treasury_receipt'].includes(String(m.movement_type)));
    assert.deepEqual(legs.map(m => [m.store_id, m.cents]), [[store, -amount], [null, amount]]);
    assert.equal(cash(store), after);
    assert.equal(cash(null), received);
    const notification = notices('treasury_withdrawal').at(-1)!;
    const values = JSON.parse(String(notification.translation));
    assert.deepEqual([notification.audience, notification.store_id, values.reference, values.amount, values.balance],
      ['store-manager', store, withdrawal.reference, decimal(amount), decimal(after)]);
    return String(withdrawal.reference);
  }
  const partial = await withdraw('partial', counted, 1050);
  await branch.reload();
  await till.filter({ hasText: money(counted - 1050) }).waitFor();
  await verdict.filter({ hasText: 'مطابق وقت العدّ' }).filter({ hasText: '−$10.50' }).waitFor();
  const full = await withdraw('full', counted - 1050, counted - 1050);
  assert.ok(await row.getByRole('button', { name: 'سحب نقد' }).isDisabled());
  assert.equal(notices('cash_count_variance').length, 1);
  assert.equal(notices('treasury_withdrawal').length, 2);
  assert.equal(movements().length, 7);
  await desk.getByRole('tab', { name: 'سجل خزينة الإدارة' }).click();
  await desk.getByTestId(`ledger-row-${partial}`).getByText('+$10.50', { exact: true }).waitFor();
  await desk.getByTestId(`ledger-row-${full}`).getByText(money(management + counted), { exact: true }).waitFor();
  await check(admin, 'management-receipts');

  await branch.reload();
  await till.filter({ hasText: /^\$0$/ }).waitFor();
  await verdict.filter({ hasText: /^مطابق$/ }).waitFor();
  await main.getByTestId('open-treasury-popup').click();
  const statement = branch.getByTestId('till-panel');
  for (const reference of [adjustment.reference, partial, full]) {
    await statement.getByTestId('conditional-admin-section').getByText(String(reference), { exact: true }).waitFor();
  }
  await check(branch, 'branch-zero');
  await branch.keyboard.press('Escape');
  await branch.getByRole('button', { name: /^الإشعارات/ }).click();
  const bell = branch.getByRole('dialog', { name: 'لوحة الإشعارات' });
  await bell.getByRole('button').filter({ hasText: String(adjustment.reference) }).filter({ hasText: reason }).waitFor();
  const adjustedSigns = await branch.evaluate(signedMoney, '[role="dialog"] li button');
  assert.deepEqual(adjustedSigns.filter(entry => entry.text === '−$3.25'), [{ text: '−$3.25', sign: 'left' }]);
  await check(branch, 'branch-bell');
  await bell.getByRole('button').filter({ hasText: full }).filter({ hasText: 'سحب إلى خزينة الإدارة' }).click();
  const operations = main.getByRole('region', { name: 'حركات إدارية على الخزينة', exact: true });
  for (const [reference, amount] of [[adjustment.reference, -325], [partial, -1050], [full, 1050 - counted]] as const) {
    await operations.getByRole('row').filter({ hasText: String(reference) }).getByText(money(amount), { exact: true }).waitFor();
  }
  const ordinary = main.getByRole('region', { name: 'حركات الخزينة', exact: true });
  await ordinary.getByRole('row').filter({ hasText: 'دفعة فاتورة تاجر' }).getByText('$15.25', { exact: true }).first().waitFor();
  await ordinary.getByRole('row').filter({ hasText: 'مصروف تشغيلي للمتجر' }).getByText('$4.75', { exact: true }).first().waitFor();
  assert.doesNotMatch(await ordinary.innerText(), /سحب إلى خزينة الإدارة|تسوية فرق جرد/);
  await check(branch, 'branch-report');
  assert.deepEqual(capturedEmails(), []);
});
