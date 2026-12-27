import { staffXsrfToken } from './support/staffSignIn.ts';
import { expectMobileDrawerClosed, openFromRail } from './support/staffShell.ts';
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

/** An open invoice stands beside its list. Its next step is a button, the rarer ones wait in a menu. */
const panelOf = (screen) => screen.getByTestId('invoice-panel');
const closePanel = (screen) => panelOf(screen).getByRole('button', 'إغلاق').tap();
async function fromMenu(screen, name: string) {
  await panelOf(screen).getByRole('button', 'إجراءات أخرى').tap();
  await screen.getByRole('menuitem', name).tap();
}

test('a branch records expenses and vendor invoices in its treasury', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const supplier = `E2E مورد ${Date.now()}`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('link', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await openFromRail(screen, 'المصاريف والدفعات');
  await expect(main.getByRole('heading', 'المصاريف والدفعات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('مستحق للتجار')).toBeVisible();
  await expectRtlViewport(browser, 1440);
  await app.screenshot('expenses-vendors-desktop');

  await main.getByRole('button', 'فاتورة تاجر جديدة').first().tap();
  const invoiceDialog = screen.getByRole('dialog');
  const vendorName = invoiceDialog.getByLabel('اسم التاجر');
  await vendorName.fill(supplier);
  // Escape closes the list of known vendors. The next one asks about the typed text, and neither empties the field.
  await vendorName.press('Escape');
  await expect(vendorName).toHaveValue(supplier);
  await vendorName.press('Escape');
  await screen.getByRole('button', 'متابعة التعديل').tap();
  await expect(vendorName).toHaveValue(supplier);
  await invoiceDialog.getByLabel('إجمالي الفاتورة').fill('1000000');
  await invoiceDialog.getByLabel('ملاحظة الاستلام').fill('استلام نصف البضاعة');
  await invoiceDialog.getByRole('button', 'حفظ الفاتورة').tap();

  // The new invoice opens by itself, with everything that was written.
  const panel = panelOf(screen);
  await expect(panel.getByRole('heading', `فاتورة ${supplier}`)).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByRole('group', 'المتبقي للتاجر').getByText('$1,000,000', { exact: true })).toBeVisible();
  await expect(panel.getByRole('group', 'إجمالي الفاتورة').getByText('$1,000,000', { exact: true })).toBeVisible();
  await expect(panel.getByText('استلام نصف البضاعة', { exact: true })).toBeVisible();
  await closePanel(screen);

  // A vendor's row shows that vendor's invoices.
  await main.getByRole('tab', /سجل التجار/).tap();
  await expect(main.getByRole('row').filter({ hasText: supplier })).toContainText('$1,000,000');
  await app.screenshot('expenses-vendor-ledger-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  await expectRtlViewport(browser, 390);
  await app.screenshot('expenses-vendor-ledger-mobile');
  await main.getByRole('button', `فواتير ${supplier}`).tap();
  await main.getByRole('button', new RegExp(`فتح فاتورة ${supplier}`)).tap();
  await expect(panel.getByRole('group', 'المتبقي للتاجر')).toContainText('$1,000,000');
  await browser.setViewport({ width: 1440, height: 900 });

  await panel.getByRole('button', 'تسجيل دفعة').tap();
  const paymentDialog = screen.getByRole('dialog');
  await paymentDialog.getByLabel('مبلغ الدفعة').fill('900000');
  await paymentDialog.getByLabel('ملاحظة الدفعة').fill('دفعة أولى');
  await paymentDialog.getByRole('button', 'تسجيل دفعة $900,000').tap();
  await expect(panel.getByRole('group', 'مدفوع للتاجر').getByText('$900,000', { exact: true })).toBeVisible();
  await expect(panel.getByRole('group', 'المتبقي للتاجر').getByText('$100,000', { exact: true })).toBeVisible();

  await fromMenu(screen, 'تسجيل حسم');
  const discountDialog = screen.getByRole('dialog');
  await discountDialog.getByLabel('مبلغ الحسم').fill('100000');
  await discountDialog.getByLabel('سبب الحسم').fill('تعويض عن القطع الناقصة');
  await discountDialog.getByRole('button', 'حفظ الحسم').tap();
  await expect(panel.getByRole('group', 'المتبقي للتاجر').getByText('$0', { exact: true })).toBeVisible();
  await expect(panel.getByRole('listitem').filter({ hasText: 'تعويض عن القطع الناقصة' })).toBeVisible();

  await panel.getByRole('button', 'إضافة ملاحظة').tap();
  const noteDialog = screen.getByRole('dialog');
  await noteDialog.getByLabel('ملاحظة الفاتورة').fill('وصلت بقية القطع');
  await noteDialog.getByRole('button', 'حفظ الملاحظة').tap();
  await expect(panel.getByText('وصلت بقية القطع', { exact: true })).toBeVisible();
  await closePanel(screen);

  await main.getByRole('button', 'تسجيل مصروف').tap();
  const expenseDialog = screen.getByRole('dialog');
  await expenseDialog.getByLabel('وصف المصروف').fill('مواد تغليف E2E');
  await expenseDialog.getByLabel('التصنيف').selectOption({ value: 'supplies' });
  await expenseDialog.getByLabel('المبلغ المدفوع').fill('85000');
  // The server records it and its answer is lost. Pressed again, the same form is the same expense: the rows and the sum below hold it once.
  const expensesUrl = /\/api\/store-manager\/expenses$/;
  await browser.route(expensesUrl, async (route) => {
    await route.fetch();
    await route.fulfill({ status: 503, json: {} });
  });
  await expenseDialog.getByRole('button', 'حفظ المصروف').tap();
  await expect(expenseDialog.getByRole('alert')).toContainText('تعذّر حفظ التغيير');
  await browser.unroute(expensesUrl);
  await expenseDialog.getByRole('button', 'حفظ المصروف').tap();
  await expect(expenseDialog).toHaveCount(0);

  await main.getByRole('tab', 'حركة الخزينة').tap();
  // The search still names this vendor, and the total is of all the rows.
  await expect(main.getByRole('rowheader', 'إجمالي الخروج النقدي')).toHaveCount(0);
  await main.getByRole('searchbox', 'بحث في السجلات').fill('');
  await expect(main.getByRole('cell', 'دفعة تاجر')).toBeVisible();
  await expect(main.getByRole('cell', 'مصروف')).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: 'إجمالي الخروج النقدي' })).toContainText('$985,000');
  const treasuryRows = main.getByRole('table').getByRole('row');
  await expect(treasuryRows.filter({ hasText: 'مواد تغليف E2E' })).toHaveCount(1);
  await expect(treasuryRows.filter({ hasText: supplier })).toHaveCount(1);

  await browser.setViewport({ width: 390, height: 844 });
  await expectRtlViewport(browser, 390);
  await app.screenshot('expenses-vendors-mobile');
});

// #243, owner decision 16.13 (both roles, coordinator 2026-12-12): the expense category starts
// empty, so nothing is filed under «مستلزمات» by mistake; saving without one says so under the
// field and sends nothing, and the expense is recorded in the category the manager chose.
for (const persona of [
  { session: 'store-manager', role: 'branch manager' },
  { session: 'online-manager', role: 'online manager' },
] as const) {
  test(`a ${persona.role} must choose an expense category before saving`, { session: persona.session }, async ({ app, browser, screen }) => {
    const description = `مصروف بتصنيف مختار ${persona.session} ${Date.now()}`;
    const main = screen.getByRole('main');
    const posted: string[] = [];
    await browser.route('**/expenses', async (route) => {
      if (route.request.method === 'POST') posted.push(route.request.url);
      await route.continue();
    });

    await app.open('/store/expenses-vendors');
    await expect(main.getByRole('heading', 'المصاريف والدفعات', { level: 1 })).toBeVisible({ timeout: 15_000 });
    await main.getByRole('button', 'تسجيل مصروف').tap();
    const dialog = screen.getByRole('dialog');
    const category = dialog.getByLabel('التصنيف');
    await expect(category).toHaveValue('');
    await dialog.getByLabel('وصف المصروف').fill(description);
    await dialog.getByLabel('المبلغ المدفوع').fill('1200');
    await dialog.getByRole('button', 'حفظ المصروف').tap();

    await expect(dialog.getByRole('alert')).toHaveText('اختر تصنيف المصروف.');
    await expect(category).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog).toBeVisible();
    expect(posted).toEqual([]);

    await category.selectOption('نقل');
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await dialog.getByRole('button', 'حفظ المصروف').tap();
    const row = main.getByRole('table').getByRole('row').filter({ hasText: description });
    await expect(row).toHaveCount(1, { timeout: 10_000 });
    await expect(row.getByRole('cell').first()).toHaveText('نقل');
    await expect(screen.getByRole('dialog')).toBeHidden();
    expect(posted).toHaveLength(1);
  });
}

async function openPage(app, main) {
  await app.open('/store/expenses-vendors');
  await expect(main.getByRole('heading', 'المصاريف والدفعات', { level: 1 })).toBeVisible({ timeout: 15_000 });
}

async function recordInvoice(main, screen, vendor: string, total: string) {
  await main.getByRole('button', 'فاتورة تاجر جديدة').first().tap();
  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel('اسم التاجر').fill(vendor);
  await dialog.getByLabel('إجمالي الفاتورة').fill(total);
  await dialog.getByRole('button', 'حفظ الفاتورة').tap();
  const panel = panelOf(screen);
  await expect(panel.getByRole('heading', `فاتورة ${vendor}`)).toBeVisible({ timeout: 10_000 });
  return panel;
}

/** Someone else records an entry on the newest invoice while this page still shows the old balance. */
async function recordElsewhere(browser, role: 'store-manager' | 'online-manager', vendor: string, entry: 'payments' | 'discounts' | 'notes', body: Record<string, unknown>) {
  const status = await browser.evaluate(async ({ csrf, role, vendor, entry, body }) => {
    const headers = { accept: 'application/json', 'content-type': 'application/json', 'X-XSRF-TOKEN': csrf };
    const ledger = await (await fetch(`/api/${role}/expenses-vendors`, { headers })).json();
    const invoice = ledger.data.invoices.find((row) => row.vendor.name === vendor);
    const response = await fetch(`/api/${role}/vendor-invoices/${invoice.id}/${entry}`, {
      method: 'POST', headers, body: JSON.stringify({ request_key: crypto.randomUUID(), ...body }),
    });
    return response.status;
  }, { csrf: await staffXsrfToken(browser), role, vendor, entry, body });
  expect(status).toBe(201);
}

// #179, ADR 0058
test('a discount stops at what the invoice still owes', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const vendor = `تاجر الحسم ${Date.now()}`;
  const main = screen.getByRole('main');
  await openPage(app, main);
  const details = await recordInvoice(main, screen, vendor, '500');

  await fromMenu(screen, 'تسجيل حسم');
  const dialog = screen.getByRole('dialog');
  const amount = dialog.getByLabel('مبلغ الحسم');
  await expect(dialog.getByText('المتبقي للتاجر: $500')).toBeVisible();
  await amount.fill('500.01');
  await dialog.getByLabel('سبب الحسم').fill('قطع ناقصة');
  await dialog.getByRole('button', 'حفظ الحسم').tap();
  await expect(dialog.getByRole('alert')).toHaveText('المتبقي للتاجر $500 فقط. أدخل حسماً لا يتجاوزه.');
  await expect(amount).toHaveAttribute('aria-invalid', 'true');

  // The page still says 500, and the server knows that 100 is left.
  await recordElsewhere(browser, 'store-manager', vendor, 'payments', { amount: 400 });
  await amount.fill('300');
  await dialog.getByRole('button', 'حفظ الحسم').tap();
  await expect(dialog.getByRole('alert')).toHaveText('المتبقي للتاجر $100 فقط. أدخل حسماً لا يتجاوزه.');
  await expect(amount).toHaveValue('300');
  await expect(dialog.getByLabel('سبب الحسم')).toHaveValue('قطع ناقصة');

  await amount.fill('100');
  await expect(dialog.getByText('المتبقي للتاجر: $100')).toBeVisible();
  await dialog.getByRole('button', 'حفظ الحسم').tap();
  await expect(details.getByRole('group', 'المتبقي للتاجر').getByText('$0', { exact: true })).toBeVisible();

  await fromMenu(screen, 'تسجيل حسم');
  await amount.fill('1');
  await dialog.getByRole('button', 'حفظ الحسم').tap();
  await expect(dialog.getByRole('alert').first()).toHaveText('لم يبقَ على الفاتورة مبلغ لحسمه. يمكنك تسجيل السبب في ملاحظة.');
});

for (const role of ['store-manager', 'online-manager'] as const) {
  test(`a payment above the amount due needs its reason (${role})`, { session: role }, async ({ app, browser, screen }) => {
    const vendor = `تاجر الدفعة ${role} ${Date.now()}`;
    const main = screen.getByRole('main');
    await openPage(app, main);
    const details = await recordInvoice(main, screen, vendor, '500');
    const posted: string[] = [];
    await browser.route('**/payments', async (route) => {
      posted.push(route.request.url);
      await route.continue();
    });

    await details.getByRole('button', 'تسجيل دفعة').tap();
    const dialog = screen.getByRole('dialog');
    const amount = dialog.getByLabel('مبلغ الدفعة');
    const note = dialog.getByLabel('ملاحظة الدفعة');
    const save = dialog.getByRole('button', /^تسجيل دفعة/);
    const why = 'المبلغ أكبر من المتبقي للتاجر ($500). اكتب سبب الزيادة.';
    await expect(dialog.getByText('المتبقي للتاجر: $500')).toBeVisible();
    await amount.fill('500.01');
    await expect(dialog.getByText(why)).toBeVisible();
    await expect(note).toHaveAttribute('required', '');
    await note.fill('   ');
    await save.tap();
    await expect(dialog.getByRole('alert')).toHaveText(why);
    await expect(note).toHaveAttribute('aria-invalid', 'true');
    expect(posted).toEqual([]);

    // Up to the due it needs no reason, until someone else pays 400 of the same 500.
    await amount.fill('500');
    await note.fill('');
    await expect(dialog.getByText(/اكتب سبب/)).toHaveCount(0);
    await recordElsewhere(browser, role, vendor, 'payments', { amount: 400 });
    posted.length = 0;
    await save.tap();
    await expect(dialog.getByRole('alert')).toHaveText('المبلغ أكبر من المتبقي للتاجر ($100). اكتب سبب الزيادة.');
    await expect(amount).toHaveValue('500');
    expect(posted).toHaveLength(1);

    await note.fill('إكرامية للتاجر');
    await save.tap();
    await expect(details.getByRole('group', 'مدفوع للتاجر').getByText('$900', { exact: true })).toBeVisible();
    await expect(details.getByRole('group', 'المتبقي للتاجر').getByText('$0', { exact: true })).toBeVisible();
    await expect(details.getByRole('listitem').filter({ hasText: 'إكرامية للتاجر' })).toBeVisible();

    // Nothing is due, so the next step is closing the invoice, and a payment starts empty.
    await expect(details.getByRole('button', 'إغلاق الفاتورة')).toBeVisible();
    await fromMenu(screen, 'تسجيل دفعة');
    await expect(dialog.getByText('المتبقي للتاجر: $0')).toBeVisible();
    await expect(amount).toHaveValue('');
    await amount.fill('5');
    await expect(dialog.getByText('لم يبقَ للتاجر مبلغ مستحق على الفاتورة. اكتب سبب الدفعة.')).toBeVisible();
  });
}

// The owner, 2026-12-24: a note starts as one line and grows with its text, without a handle.
for (const [role, width] of [['store-manager', 1440], ['online-manager', 390]] as const) {
  test(`the notes of the expenses page start as one line and grow (${role})`, { session: role }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const dialog = screen.getByRole('dialog');
    await browser.setViewport({ width, height: 900 });
    await openPage(app, main);
    const panel = await recordInvoice(main, screen, `تاجر الملاحظات ${role} ${Date.now()}`, '70');
    const check = async (note: string) => {
      expect.soft({ note, problems: await growingNoteProblems(browser, dialog.getByLabel(note)) }).toEqual({ note, problems: [] });
      await dialog.getByRole('button', 'إلغاء').tap();
    };
    await panel.getByRole('button', 'تسجيل دفعة').tap();
    await check('ملاحظة الدفعة');
    await panel.getByRole('button', 'إضافة ملاحظة').tap();
    await check('ملاحظة الفاتورة');
    await fromMenu(screen, 'تسجيل حسم');
    await check('سبب الحسم');
    await fromMenu(screen, 'تعليق الفاتورة');
    await check('سبب التعليق');
    await closePanel(screen);
    await main.getByRole('button', 'فاتورة تاجر جديدة').first().tap();
    await check('ملاحظة الاستلام');
    await expect(dialog).toHaveCount(0);
  });
}

// #404: what is owed stands on top, and paying it takes the row's button and one that names the sum.
test('an owed invoice is paid from its row, with what is left filled in', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const vendor = `تاجر السطر ${Date.now()}`;
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');
  await openPage(app, main);
  await recordInvoice(main, screen, vendor, '640.5');
  await closePanel(screen);
  const row = main.getByRole('row').filter({ hasText: vendor });
  const posted: unknown[] = [];
  await browser.route('**/payments', async (route) => {
    posted.push(JSON.parse(route.request.postData ?? '{}').amount);
    await route.continue();
  });

  await row.getByRole('button', 'تسجيل دفعة').tap();
  await expect(dialog.getByLabel('مبلغ الدفعة')).toHaveValue('640.5');
  await expect(dialog.getByRole('heading', 'تسجيل دفعة للتاجر')).toBeVisible();
  await expect(dialog).toContainText(vendor);
  // Neither opening the window nor leaving it pays anything.
  await browser.keyboard.press('Enter');
  await dialog.getByRole('button', 'إلغاء').tap();
  await expect(dialog).toHaveCount(0);
  const untouched = [...posted];

  await row.getByRole('button', 'تسجيل دفعة').tap();
  await dialog.getByRole('button', 'تسجيل دفعة $640.50').tap();

  await expect(row).toContainText('$0', { timeout: 10_000 });
  await expect(row).toContainText('مدفوعة بالكامل');
  await expect(row.getByRole('button', 'تسجيل دفعة')).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  expect(untouched).toEqual([]);
  expect(posted).toEqual([640.5]);
});

// #404: the reason of a hold stays readable after the invoice is open again.
test('an invoice keeps the history of its holds', { session: 'store-manager' }, async ({ app, screen }) => {
  const vendor = `تاجر التعليق ${Date.now()}`;
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog').filter({ hasText: 'سبب التعليق' });
  const panel = panelOf(screen);
  await openPage(app, main);
  await recordInvoice(main, screen, vendor, '80');
  await fromMenu(screen, 'تعليق الفاتورة');
  await dialog.getByLabel('سبب التعليق').fill('بضاعة ناقصة');
  await dialog.getByRole('button', 'تعليق الفاتورة').tap();
  await panel.getByText('عُلّقت الفاتورة').waitFor({ timeout: 10_000 });
  await panel.getByRole('button', 'إعادة فتح الفاتورة').tap();
  await screen.getByRole('dialog').filter({ hasText: 'أعد فتح الفاتورة لمتابعة' }).getByRole('button', 'إعادة فتح الفاتورة').tap();

  await expect(panel.getByText('أُعيد فتح الفاتورة')).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByRole('listitem').filter({ hasText: 'عُلّقت الفاتورة' })).toContainText('بضاعة ناقصة');
});

// #62: a search survives a reload, and typing it adds no step for the Back button.
test('the search of the expenses page stays in the address', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const vendor = `تاجر البحث ${Date.now()}`;
  const main = screen.getByRole('main');
  await openPage(app, main);
  await recordInvoice(main, screen, vendor, '70');
  await closePanel(screen);
  const search = main.getByRole('searchbox', 'بحث في السجلات');
  const steps = () => browser.evaluate(() => history.length);
  const asked = () => browser.evaluate(() => new URLSearchParams(location.search).get('q'));
  const before = await steps();

  await search.pressSequentially('تاجر');
  await expect(search).toHaveValue('تاجر');
  await search.fill(vendor);
  await expect.poll(asked).toBe(vendor);
  expect(await steps()).toBe(before);
  await browser.reload();
  await expect(search).toHaveValue(vendor);
  await expect(main.getByRole('button', /^فتح فاتورة/)).toHaveCount(1);

  // A vendor's row shows that vendor's invoices, and the search says so.
  await search.fill('');
  await main.getByRole('tab', /سجل التجار/).tap();
  await main.getByRole('button', `فواتير ${vendor}`).tap();
  await expect(search).toHaveValue(vendor);
  await main.getByRole('button', new RegExp(`فتح فاتورة ${vendor}`)).tap();
  await expect(panelOf(screen).getByRole('heading', `فاتورة ${vendor}`)).toBeVisible();
  expect(await browser.evaluate(() => [...new URLSearchParams(location.search).keys()].join())).toBe('q');
});

// Only the Stores Manager corrects (#74), so the two corrections are added to the server's answer here.
test('a branch sees what the Stores Manager corrected', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const vendor = `تاجر التصحيح ${Date.now()}`;
  const main = screen.getByRole('main');
  await openPage(app, main);
  await recordInvoice(main, screen, vendor, '500');
  await recordElsewhere(browser, 'store-manager', vendor, 'discounts', { amount: 40, reason: 'قطعة معيبة' });
  await recordElsewhere(browser, 'store-manager', vendor, 'notes', { body: 'وصل نصف الطلب' });
  await browser.route(/\/api\/store-manager\/expenses-vendors$/, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    const invoice = json.data.invoices.find((row) => row.vendor.name === vendor);
    invoice.discounts[0].corrections = [{ id: 1, reason: 'قطعة لا قطعتان', amount_before: 80, amount_after: 40 }];
    invoice.notes[0].corrections = [{ id: 1, reason: 'بعد العدّ', body_before: 'وصل الطلب', body_after: 'وصل نصف الطلب' }];
    await route.fulfill({ status: response.status, json });
  });
  await browser.reload();
  await main.getByRole('button', new RegExp(vendor)).tap({ timeout: 15_000 });

  const entries = panelOf(screen).getByRole('article').getByRole('listitem');
  await expect(entries.filter({ hasText: 'قطعة معيبة' })).toContainText('تصحيح بواسطة مدير المتاجر: قطعة لا قطعتان · $80 ← $40');
  const note = entries.filter({ hasText: 'وصل نصف الطلب' });
  await expect(note).toContainText('تصحيح بواسطة مدير المتاجر: بعد العدّ');
  await expect(note).not.toContainText('—');
});
