import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { growingNoteProblems } from '../../tests/support/growingNote.mjs';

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

test('an admin reviews and corrects expenses and vendor ledgers across stores', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  const navigation = screen.getByRole('navigation');
  await navigation.getByRole('link', 'المصاريف والدفعات').tap();
  await expect(main.getByRole('heading', 'المصاريف والدفعات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const downtownInvoice = main.getByRole('button', /E2E Cedar Supplier.*Damascene Art Downtown/);
  const coastInvoice = main.getByRole('button', /E2E Cedar Supplier.*Damascene Art Coast/);
  await expect(downtownInvoice).toBeVisible();
  await expect(coastInvoice).toBeVisible();
  await expect(main.getByText('$1,150,000', { exact: true })).toBeVisible();
  await expectRtlViewport(browser, 1440);
  await app.screenshot('admin-expenses-vendors-desktop');

  await downtownInvoice.tap();
  const panel = screen.getByTestId('invoice-panel');
  await expect(panel.getByRole('heading', 'فاتورة E2E Cedar Supplier')).toBeVisible();
  const paymentEntry = panel.getByRole('listitem').filter({ hasText: 'E2E payment before correction' });
  await expect(paymentEntry).toBeVisible();
  await expect(panel.getByText('E2E note before correction', { exact: true })).toBeVisible();

  await paymentEntry.getByRole('button', 'تصحيح دفعة').tap();
  const paymentDialog = screen.getByRole('dialog');
  await expect(paymentDialog.getByText('المتبقي للتاجر من دون هذه الدفعة: $1,000,000')).toBeVisible();
  await paymentDialog.getByLabel('المبلغ المصحح').fill('250000');
  const paymentNote = paymentDialog.getByLabel('ملاحظة الدفعة المصححة');
  const paymentReason = paymentDialog.getByLabel('سبب التصحيح');
  expect.soft(await growingNoteProblems(browser, paymentNote)).toEqual([]);
  expect.soft(await growingNoteProblems(browser, paymentReason)).toEqual([]);
  await paymentNote.fill('E2E payment corrected');
  await paymentReason.fill('E2E payment amount verified');
  await paymentDialog.getByRole('button', 'حفظ التصحيح').tap();
  const correctedPaymentEntry = panel.getByRole('listitem').filter({ hasText: 'E2E payment amount verified' });
  await expect(correctedPaymentEntry).toBeVisible({ timeout: 10_000 });
  await expect(correctedPaymentEntry).toHaveText(/E2E payment corrected/);
  await expect(correctedPaymentEntry).toHaveText(/Admin User/);
  await expect(correctedPaymentEntry).toHaveText(/E2E payment before correction.*E2E payment corrected/s);

  const noteEntry = panel.getByRole('listitem').filter({ hasText: 'E2E note before correction' });
  await noteEntry.getByRole('button', 'تصحيح ملاحظة').tap();
  const noteDialog = screen.getByRole('dialog');
  expect.soft(await growingNoteProblems(browser, noteDialog.getByLabel('نص الملاحظة المصحح'))).toEqual([]);
  await noteDialog.getByLabel('نص الملاحظة المصحح').fill('E2E note corrected');
  await noteDialog.getByLabel('سبب التصحيح').fill('E2E delivery count verified');
  await noteDialog.getByRole('button', 'حفظ التصحيح').tap();
  const correctedNoteEntry = panel.getByRole('listitem').filter({ hasText: 'E2E delivery count verified' });
  await expect(correctedNoteEntry).toBeVisible({ timeout: 10_000 });
  await expect(correctedNoteEntry).toHaveText(/E2E note corrected/);
  await expect(correctedNoteEntry).toHaveText(/Admin User/);
  await expect(correctedNoteEntry).toHaveText(/E2E note before correction.*E2E note corrected/s);

  await panel.getByRole('button', 'إغلاق').tap();
  await main.getByRole('tab', /المصاريف/).tap();
  const expenseRow = main.getByRole('row').filter({ hasText: 'E2E packing before correction' });
  await expect(expenseRow).toBeVisible();
  await expenseRow.getByRole('button', 'تصحيح المصروف').tap();
  const expenseDialog = screen.getByRole('dialog');
  await expenseDialog.getByLabel('وصف المصروف المصحح').fill('E2E packing corrected');
  await expenseDialog.getByLabel('التصنيف').selectOption({ value: 'misc' });
  await expenseDialog.getByLabel('المبلغ المصحح').fill('80000');
  expect.soft(await growingNoteProblems(browser, expenseDialog.getByLabel('سبب التصحيح'))).toEqual([]);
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
  await expect(paymentMovement.getByText('$250,000', { exact: true })).toBeVisible();
  await expect(expenseMovement.getByText('$80,000', { exact: true })).toBeVisible();
  await expect(main.getByText(/حركة واحدة فقط لكل قيد/)).toBeVisible();

  await browser.setViewport({ width: 390, height: 844 });
  await expectRtlViewport(browser, 390);
  await app.screenshot('admin-expenses-vendors-mobile');
});

// #62: a search survives a reload, and typing it adds no step for the Back button.
test('the search of the expenses page stays in the address', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/expenses-vendors');
  const search = main.getByRole('searchbox', 'بحث في السجلات');
  const invoices = main.getByRole('button', /^فتح فاتورة/);
  await expect(invoices.first()).toBeVisible({ timeout: 15_000 });
  const before = await browser.evaluate(() => history.length);

  await search.pressSequentially('Damascene');
  await expect(search).toHaveValue('Damascene');
  await search.fill('Damascene Art Coast');
  await expect(invoices).toHaveCount(1);
  expect(await browser.evaluate(() => history.length)).toBe(before);
  await browser.reload();
  await expect(search).toHaveValue('Damascene Art Coast');
  await expect(invoices).toHaveCount(1);

  // The store joins the search in the address.
  await main.getByLabel('المتجر', { exact: true }).selectOption('Damascene Art Coast');
  await expect.poll(() => browser.evaluate(() => [...new URLSearchParams(location.search).keys()].sort().join())).toBe('q,store_id');
  await search.fill('');
  await expect.poll(() => browser.evaluate(() => [...new URLSearchParams(location.search).keys()].join())).toBe('store_id');
});

// ADR 0058: a wrong discount is corrected like a wrong payment.
test('an admin corrects a vendor discount', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');
  await app.open('/expenses-vendors');
  await main.getByRole('button', /E2E Cedar Supplier.*Damascene Art Coast/).tap({ timeout: 15_000 });
  const panel = screen.getByTestId('invoice-panel');
  const entry = panel.getByRole('listitem').filter({ hasText: 'E2E discount before correction' });
  await expect(entry).toContainText('$50,000');

  await entry.getByRole('button', 'تصحيح حسم').tap();
  const amount = dialog.getByLabel('المبلغ المصحح');
  const save = dialog.getByRole('button', 'حفظ التصحيح');
  await expect(dialog.getByRole('heading', 'تصحيح حسم الفاتورة')).toBeVisible();
  await expect(amount).toHaveValue('50000');
  await expect(dialog.getByText('المتبقي للتاجر من دون هذا الحسم: $500,000')).toBeVisible();
  await amount.fill('500000.01');
  expect.soft(await growingNoteProblems(browser, dialog.getByLabel('سبب الحسم المصحح'))).toEqual([]);
  await dialog.getByLabel('سبب الحسم المصحح').fill('E2E discount corrected');
  await dialog.getByLabel('سبب التصحيح').fill('E2E two pieces, not three');
  await save.tap();
  await expect(dialog.getByRole('alert')).toHaveText('المتبقي للتاجر من دون هذا الحسم $500,000 فقط. أدخل حسماً لا يتجاوزه.');

  // Someone paid the rest since this page loaded, so the server allows only the present amount or less.
  const correction = /vendor-discounts\/\d+\/correction$/;
  await browser.route(correction, (route) => route.fulfill({ status: 422, json: { message: 'refused', errors: { amount: ['refused'] }, amount_due: 0, amount_max: 50000 } }));
  await amount.fill('60000');
  await save.tap();
  await expect(dialog.getByRole('alert')).toHaveText('لا يمكن رفع هذا الحسم فوق قيمته الحالية ($50,000).');
  await browser.unroute(correction);

  await amount.fill('40000.5');
  await expect(dialog.getByText('المتبقي للتاجر من دون هذا الحسم: $0')).toBeVisible();
  await save.tap();
  const corrected = panel.getByRole('listitem').filter({ hasText: 'E2E two pieces, not three' });
  await expect(corrected).toBeVisible({ timeout: 10_000 });
  await expect(corrected).toHaveText(/\$40,000\.50.*E2E discount corrected.*Admin User.*\$50,000.*\$40,000\.50.*E2E discount before correction.*E2E discount corrected/s);
  await expect(panel.getByRole('group', 'المتبقي للتاجر')).toContainText('$459,999.50');
  await expect(dialog.getByRole('heading', 'تصحيح حسم الفاتورة')).toHaveCount(0);

  // The reason alone can be corrected too: the amount stays as the server sent it.
  await corrected.getByRole('button', 'تصحيح حسم').tap();
  await dialog.getByLabel('سبب الحسم المصحح').fill('E2E two chipped pieces');
  await dialog.getByLabel('سبب التصحيح').fill('E2E clearer words');
  await save.tap();
  await expect(corrected).toContainText('E2E clearer words', { timeout: 10_000 });
  await expect(corrected).toHaveText(/\$40,000\.50.*E2E two chipped pieces/s);
});
