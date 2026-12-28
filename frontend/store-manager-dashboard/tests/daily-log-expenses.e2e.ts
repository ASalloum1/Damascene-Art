import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { choosePreference } from './support/staffShell.ts';
import { browserApi, signInStaff, switchStaff } from './support/staffSignIn.ts';
import { timeText } from '../../shared/staffDateTime.mjs';

test('daily expenses keep the corrected payment, isolate sites and summarize the full day during search', async ({ app, browser, screen }) => {
  const staff = { app, browser, screen };
  const main = screen.getByRole('main');
  const table = main.getByRole('table', 'المصاريف اليومية');
  const search = main.getByRole('searchbox');
  const summary = main.getByRole('button', 'ملخّص القسم');
  const dialog = screen.getByRole('dialog', 'المصاريف اليومية');
  const total = (amount: string) => main.getByText(`المجموع $${amount}`, { exact: true });
  const create = async (path: string, values: object) => {
    const result = await browserApi(browser, path, 'POST', { request_key: crypto.randomUUID(), ...values });
    expect(result.status).toBe(201);
    return result.payload.data;
  };
  const expenses = '/api/store-manager/expenses';
  const invoices = '/api/store-manager/vendor-invoices';
  await signInStaff(staff, credentials.user('manager'));
  const { invoice } = await create(invoices, { vendor_name: 'Cedar', total_amount: '45.00' });
  await create(`${invoices}/${invoice.id}/payments`, { amount: '30.00' });
  const { expense } = await create(expenses, { description: 'Packaging', category: 'misc', amount: '12.50' });
  const paid = new Date(expense.paid_at);
  const date = paid.toLocaleDateString('sv-SE', { timeZone: 'Asia/Damascus' });
  const time = timeText(expense.paid_at, false);
  const query = `?date=${date}&section=expenses`;
  await app.open(`/store/daily-log${query}`);
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('Packaging');
  await expect(table).toContainText(time);
  await expect(total('12.50')).toBeVisible();

  await switchStaff(staff, credentials.user('manager2'));
  await create(expenses, { description: 'Tape', category: 'supplies', amount: '0.10' });
  await create(expenses, { description: 'Labels', category: 'supplies', amount: '0.20' });
  await create(expenses, { description: 'Taxi', category: 'transport', amount: '1.05' });
  await app.open(`/store/daily-log${query}&store_id=${expense.store.id}`);
  // The account button at the top says which branch this is (#404).
  await expect(screen.getByRole('button', 'قائمة الحساب')).toContainText('Damascene Art Coast');
  await expect(total('1.35')).toBeVisible();
  await expect(table).not.toContainText('Packaging');

  await switchStaff(staff, credentials.user('online'));
  const parcels = await browserApi(browser, '/api/online-manager/refused-parcels');
  const parcel = parcels.payload.data.parcels.find(row => row.units[0].product_name === 'Online Parcel Vase');
  const receipt = await browserApi(browser, `/api/online-manager/refused-parcels/${parcel.id}/receive`, 'POST', {
    units: parcel.units.map(({ product_cart_id, unit_ordinal }) => ({ product_cart_id, unit_ordinal, condition: 'intact' })),
    courier_paid: '2.45',
  });
  expect(receipt.status).toBe(200);
  await app.open('/store/daily-log');
  await search.fill(parcel.order_number);
  await expect(main.getByRole('table', 'البيع والمرتجعات')).toContainText('دفعنا للمندوب: $2.45');
  await expect(main.getByText('المبيعات $0')).toBeVisible();
  await expect(main.getByText('المرتجعات $0')).toBeVisible();
  await app.screenshot('online-log-paid-courier');
  await app.open(`/store/daily-log${query}&store_id=${expense.store.id}`);
  await expect(screen.getByRole('button', 'قائمة الحساب')).toContainText('مدير متجر إلكتروني');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('أجرة المندوب');
  await expect(total('2.45')).toBeVisible();
  await search.fill(parcel.order_number);
  await expect(total('2.45')).toBeVisible();
  await table.getByRole('button', /^M-\d+$/).tap();
  const courierDetail = screen.getByTestId('entry-panel');
  await expect(courierDetail.getByText(parcel.order_number, { exact: true })).toHaveAttribute('dir', 'ltr');
  await browser.keyboard.press('Escape');
  await choosePreference(screen, 'اللغة', 'English');
  await expect(main.getByRole('table', 'Daily expenses')).toContainText(`Courier fee for order ${parcel.order_number}`);
  await choosePreference(screen, 'Language', 'العربية');
  await app.open('/store/expenses-vendors');
  await main.getByRole('tab', /المصاريف/).tap();
  await expect(main.getByRole('row').filter({ hasText: parcel.order_number })).toContainText('أجرة المندوب للطلب');

  await switchStaff(staff, credentials.user('admin'));
  const correction = await browserApi(browser, `/api/admin/expenses-vendors/expenses/${expense.id}/correction`, 'PATCH', {
    description: 'Wrapping paper', category: 'supplies', amount: '10.00', reason: 'Verified receipt',
  });
  expect(correction.status).toBe(200);
  await app.open(`/admin/daily-log${query}`);
  await expect(table.getByRole('row')).toHaveCount(6);
  await expect(total('13.80')).toBeVisible();
  await expect(table).not.toContainText('Packaging');
  await expect(table.getByRole('row').filter({ hasText: 'أجرة المندوب' })).toContainText('المتجر الإلكتروني');
  await search.fill(parcel.order_number);
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(total('2.45')).toBeVisible();
  await search.fill('paper');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('Damascene Art Downtown');
  await expect(total('10')).toBeVisible();
  await search.fill('مستلزمات');
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(total('10.30')).toBeVisible();
  await search.fill(expense.expense_number);
  await expect(total('10')).toBeVisible();
  const reference = table.getByRole('button', expense.expense_number);
  await reference.press('Enter');
  const detail = screen.getByTestId('entry-panel');
  for (const value of ['Damascene Art Downtown', time, 'Wrapping paper', 'مستلزمات', '$10', 'Store Manager One', expense.expense_number]) {
    await expect(detail).toContainText(value);
  }
  await browser.keyboard.press('Escape');
  await expect(reference).toBeFocused();
  await expect(search).toHaveValue(expense.expense_number);
  await summary.tap();
  await expect(dialog).toContainText('المجموع $13.80');
  await expect(dialog).toContainText('مستلزمات $10.30');
  await expect(dialog).toContainText('نقل $3.50');
  await dialog.getByRole('button', 'إغلاق').tap();

  const location = main.getByLabel('الموقع');
  await location.selectOption('Damascene Art Downtown');
  await expect(search).toHaveValue('');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(reference).toBeVisible();
  await expect(total('10')).toBeVisible();
  await location.selectOption('Damascene Art Coast');
  await expect(total('1.35')).toBeVisible();
  await search.fill('مستلزمات');
  await expect(total('0.30')).toBeVisible();
  await summary.tap();
  await expect(dialog).toContainText('Damascene Art Coast');
  await expect(dialog).toContainText('المجموع $1.35');
  await expect(dialog).toContainText('مستلزمات $0.30');
  await expect(dialog).toContainText('نقل $1.05');
  await dialog.getByRole('button', 'إغلاق').tap();
  await location.selectOption('المستودع المركزي');
  await expect(main.getByRole('tab', /^النقل بين المتاجر/)).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByRole('tab', /^المصاريف اليومية/)).toHaveCount(0);

  const ledger = await browserApi(browser, '/api/admin/expenses-vendors');
  const fee = ledger.payload.data.expenses.find(item => item.order_number === parcel.order_number);
  const feeLabel = `أجرة المندوب للطلب ${parcel.order_number}`;
  const correctionPath = `/api/admin/expenses-vendors/expenses/${fee.id}/correction`;
  await app.open('/admin/expenses-vendors');
  await main.getByRole('tab', /المصاريف/).tap();
  const linked = main.getByRole('row').filter({ hasText: fee.expense_number });
  await expect(linked).toContainText(feeLabel);
  await linked.getByRole('button', 'تصحيح المصروف').tap();
  const feeDialog = screen.getByRole('dialog');
  await expect(feeDialog.getByLabel('وصف المصروف المصحح')).toHaveValue(feeLabel);
  const category = feeDialog.getByLabel('التصنيف');
  await expect(category).toHaveValue('transport');
  await expect(category).toBeDisabled();
  await feeDialog.getByLabel('المبلغ المصحح').fill('2.50');
  await feeDialog.getByLabel('سبب التصحيح').fill('Corrected amount only');
  await feeDialog.getByRole('button', 'حفظ التصحيح').tap();
  await expect(linked).toContainText(`الوصف قبل: ${feeLabel} · بعد: ${feeLabel}`);
  const updated = await browserApi(browser, '/api/admin/expenses-vendors');
  expect(updated.payload.data.expenses.find(item => item.id === fee.id).description).toBe(parcel.order_number);
  const corrected = await browserApi(browser, correctionPath, 'PATCH', {
    description: 'Courier fee', category: 'transport', amount: '1250.00', reason: 'Corrected receipt',
  });
  expect(corrected.status).toBe(200);
  await app.open(`/admin/daily-log?date=${date}&section=sales`);
  await search.fill(parcel.order_number);
  await expect(main.getByRole('table', 'البيع والمرتجعات')).toContainText('دفعنا للمندوب: $1,250');
  await expect(main.getByRole('table')).not.toContainText('$1,250.00');
  await expect(main.getByText('المبيعات $0')).toBeVisible();
  await expect(main.getByText('المرتجعات $0')).toBeVisible();
  await app.screenshot('admin-log-corrected-courier');
  await app.open(`/admin/daily-log${query}`);
  await search.fill(parcel.order_number);
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(total('1,250')).toBeVisible();
  await expect(table).toContainText('Courier fee');
});
