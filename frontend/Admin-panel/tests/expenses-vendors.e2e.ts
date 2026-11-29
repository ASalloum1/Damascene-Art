import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function expectRtlViewport(browser, width: number) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
  }));

  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(width);
}

test('an admin reviews and corrects expenses and vendor ledgers across stores', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });

  const navigation = screen.getByRole('navigation');
  await navigation.getByRole('button', 'مراجعة المصروفات والتجار').tap();
  await expect(main.getByRole('heading', 'مراجعة المصروفات والتجار', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('heading', 'E2E Cedar Supplier')).toBeVisible();
  const downtownInvoice = main.getByRole('button', /E2E Cedar Supplier.*Damascene Art Downtown/);
  const coastInvoice = main.getByRole('button', /E2E Cedar Supplier.*Damascene Art Coast/);
  await expect(downtownInvoice).toBeVisible();
  await expect(coastInvoice).toBeVisible();
  await expect(main.getByText('١,٢٠٠,٠٠٠ $', { exact: true })).toBeVisible();
  await expectRtlViewport(browser, 1440);
  await app.screenshot('admin-expenses-vendors-desktop');

  await downtownInvoice.tap();
  const paymentEntry = main.getByRole('listitem').filter({ hasText: 'E2E payment before correction' });
  await expect(paymentEntry).toBeVisible();
  await expect(main.getByText('E2E note before correction', { exact: true })).toBeVisible();

  await paymentEntry.getByRole('button', 'تصحيح دفعة').tap();
  const paymentDialog = screen.getByRole('dialog');
  await paymentDialog.getByLabel('المبلغ المصحح').fill('250000');
  await paymentDialog.getByLabel('ملاحظة الدفعة المصححة').fill('E2E payment corrected');
  await paymentDialog.getByLabel('سبب التصحيح').fill('E2E payment amount verified');
  await paymentDialog.getByRole('button', 'حفظ التصحيح').tap();
  const correctedPaymentEntry = main.getByRole('listitem').filter({ hasText: 'E2E payment amount verified' });
  await expect(correctedPaymentEntry).toBeVisible({ timeout: 10_000 });
  await expect(correctedPaymentEntry).toHaveText(/E2E payment corrected/);
  await expect(correctedPaymentEntry).toHaveText(/Admin User/);
  await expect(correctedPaymentEntry).toHaveText(/E2E payment before correction.*E2E payment corrected/s);

  const noteEntry = main.getByRole('listitem').filter({ hasText: 'E2E note before correction' });
  await noteEntry.getByRole('button', 'تصحيح ملاحظة').tap();
  const noteDialog = screen.getByRole('dialog');
  await noteDialog.getByLabel('نص الملاحظة المصحح').fill('E2E note corrected');
  await noteDialog.getByLabel('سبب التصحيح').fill('E2E delivery count verified');
  await noteDialog.getByRole('button', 'حفظ التصحيح').tap();
  const correctedNoteEntry = main.getByRole('listitem').filter({ hasText: 'E2E delivery count verified' });
  await expect(correctedNoteEntry).toBeVisible({ timeout: 10_000 });
  await expect(correctedNoteEntry).toHaveText(/E2E note corrected/);
  await expect(correctedNoteEntry).toHaveText(/Admin User/);
  await expect(correctedNoteEntry).toHaveText(/E2E note before correction.*E2E note corrected/s);

  await main.getByRole('tab', /المصروفات/).tap();
  const expenseRow = main.getByRole('row').filter({ hasText: 'E2E packing before correction' });
  await expect(expenseRow).toBeVisible();
  await expenseRow.getByRole('button', 'تصحيح المصروف').tap();
  const expenseDialog = screen.getByRole('dialog');
  await expenseDialog.getByLabel('وصف المصروف المصحح').fill('E2E packing corrected');
  await expenseDialog.getByLabel('التصنيف').selectOption({ value: 'misc' });
  await expenseDialog.getByLabel('المبلغ المصحح').fill('80000');
  await expenseDialog.getByLabel('سبب التصحيح').fill('E2E receipt checked');
  await expenseDialog.getByRole('button', 'حفظ التصحيح').tap();
  const correctedExpenseRow = main.getByRole('row').filter({ hasText: 'E2E packing corrected' });
  await expect(correctedExpenseRow).toBeVisible({ timeout: 10_000 });
  await expect(correctedExpenseRow).toHaveText(/E2E receipt checked/);
  await expect(correctedExpenseRow).toHaveText(/Admin User/);
  await expect(correctedExpenseRow).toHaveText(/E2E packing before correction.*E2E packing corrected/s);
  await expect(correctedExpenseRow).toHaveText(/مستلزمات.*متفرقات/s);

  await main.getByRole('tab', 'حركة الخزينة').tap();
  const paymentMovement = main.getByRole('row').filter({ hasText: 'F-000001' });
  const expenseMovement = main.getByRole('row').filter({ hasText: 'E2E packing corrected' });
  await expect(paymentMovement.getByText('٢٥٠,٠٠٠ $', { exact: true })).toBeVisible();
  await expect(expenseMovement.getByText('٨٠,٠٠٠ $', { exact: true })).toBeVisible();
  await expect(main.getByText(/١ حركة فقط لكل قيد/)).toBeVisible();

  await browser.setViewport({ width: 390, height: 844 });
  await expectRtlViewport(browser, 390);
  await app.screenshot('admin-expenses-vendors-mobile');
});
