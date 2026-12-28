import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #179: what the manager money screens promise while someone types, waits or loses the connection.
const popupOf = (screen) => screen.getByTestId('centered-popup-dialog');

async function openHome(app, screen, address = '/store/') {
  await app.open(address);
  await screen.getByRole('main').getByRole('heading', /الرئيسية/, { level: 1 }).waitFor({ timeout: 15_000 });
}

// ADR 0013: the count is what the manager counted, so the field never starts from the calculated balance.
for (const { role, calculated } of [{ role: 'store-manager', calculated: '$200' }, { role: 'online-manager', calculated: '$1,000' }]) {
  test(`the ${role} cash count opens empty and saves only a counted amount`, { session: role }, async ({ app, screen }) => {
    await openHome(app, screen);
    await screen.getByRole('main').getByTestId('open-treasury-popup').tap();
    const till = screen.getByTestId('till-panel');
    const count = till.getByRole('spinbutton');
    const save = till.getByRole('button', 'حفظ العدّ الفعلي');
    await count.waitFor();
    const opened = { value: await count.inputValue(), canSave: await save.isEnabled(), verdicts: await till.getByText(/^مطابق تماماً|^فرق قبل الحفظ/).count() };
    // The calculated balance stays written beside the empty field.
    const balance = await till.textContent();

    await count.fill('-3');
    const negative = { canSave: await save.isEnabled(), invalid: await count.getAttribute('aria-invalid') };
    await count.fill('0');

    expect(opened).toEqual({ value: '', canSave: false, verdicts: 0 });
    expect(balance).toMatch(new RegExp(`(الرصيد|الناتج)[^$]*\\${calculated}(?![\\d,.])`));
    expect(negative).toEqual({ canSave: false, invalid: 'true' });
    await expect(save).toBeEnabled();
  });
}

test('a balance that is not known shows a dash, never zero, and nothing is compared with it', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.route(/\/api\/store-manager\/dashboard$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.workbench.site.treasury.calculated_balance = null;
    await route.fulfill({ status: response.status, json: body });
  });
  await openHome(app, screen);
  const rail = await screen.getByRole('main').getByTestId('rail-calculated-treasury').textContent();
  await screen.getByRole('main').getByTestId('open-cash-count-popup').tap();
  const count = popupOf(screen).getByRole('spinbutton');
  const opened = { value: await count.inputValue(), text: await popupOf(screen).textContent() };
  await count.fill('0');

  expect(rail).toBe('—');
  expect(opened.value).toBe('');
  expect(opened.text).toMatch(/في الخزينة الآن\s*—/);
  await expect(popupOf(screen).getByText(/مطابق تماماً|فرق قبل الحفظ/)).toHaveCount(0);
  await expect(popupOf(screen).getByRole('button', 'حفظ العدّ الفعلي')).toBeDisabled();
});

test('the branch count popup keeps its save button in the footer', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await openHome(app, screen);
  await screen.getByRole('main').getByTestId('open-cash-count-popup').tap();
  await expect(browser.locator('[data-testid="centered-popup-dialog"] [data-staff-dialog-footer]').getByRole('button', 'حفظ العدّ الفعلي')).toBeVisible();
});

test('closing the count popup asks before a typed count is lost', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await openHome(app, screen);
  await screen.getByRole('main').getByTestId('open-cash-count-popup').tap();
  const count = popupOf(screen).getByRole('spinbutton');
  await count.fill('12.5');
  await count.press('Escape');
  await screen.getByRole('button', 'متابعة التعديل').tap();
  const kept = await count.inputValue();
  await count.press('Escape');
  await screen.getByRole('button', 'تجاهل التغييرات').tap();

  expect(kept).toBe('12.5');
  await expect(popupOf(screen)).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => document.activeElement?.getAttribute('data-testid')))
    .toBe('open-cash-count-popup');
});

test('a count that fails after its popup was closed says so on the page, not in the next popup', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const address = /\/treasury\/counts$/;
  let answer = () => {};
  const closed = new Promise<void>((resolve) => { answer = resolve; });
  await browser.route(address, async (route) => {
    await closed;
    await route.fulfill({ status: 503, json: { message: 'down' } });
  });
  await openHome(app, screen);
  await main.getByTestId('open-cash-count-popup').tap();
  const count = popupOf(screen).getByRole('spinbutton');
  await count.fill('12.5');
  await popupOf(screen).getByRole('button', 'حفظ العدّ الفعلي').tap();
  await browser.keyboard.press('Escape');
  await screen.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(popupOf(screen)).toHaveCount(0);
  answer();

  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert')).toBeVisible({ timeout: 5_000 });
  await main.getByTestId('open-cash-count-popup').tap();
  await expect(count).toBeVisible();
  await expect(popupOf(screen).getByRole('alert')).toHaveCount(0);
  await browser.unroute(address);
});

test('the open home asks the server again on return to the tab, not every few seconds', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const requests: string[] = [];
  const address = /\/api\/store-manager\/dashboard$/;
  await browser.route(address, async (route) => {
    requests.push(route.request.url);
    await route.continue();
  });
  await openHome(app, screen);
  const opened = requests.length;
  await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 9_000)));
  const waiting = requests.length - opened;
  await browser.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect.poll(() => requests.length - opened - waiting).toBe(1);
  expect(waiting).toBe(0);
  await browser.unroute(address);
});

test('choosing a kind of work on the home keeps a typed amount and asks nothing', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // The seed has no payment on its way to this shop, so the answer gives it one.
  const address = /\/api\/store-manager\/dashboard$/;
  await browser.route(address, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const { workbench } = body.data;
    workbench.tasks.push({
      id: 'br-st-990', key: 'branch_settlements_awaiting_receipt', item_id: 990, ref: 'BS-0990', since: workbench.as_of,
      options: { settlementId: 990 }, action_type: 'confirm_settlement_receipt',
      action_payload: { settlement_id: 990, sent_amount: '40.00', outstanding_amount: '40.00', reported_short: false },
    });
    workbench.counts.branch_settlements_awaiting_receipt = 1;
    await route.fulfill({ status: response.status, json: body });
  });
  await openHome(app, screen);
  const kinds = main.getByRole('group', 'تصفية الأعمال');
  const payment = main.getByTestId('dashboard-task-branch_settlements_awaiting_receipt').first();
  await payment.getByTestId(/^dashboard-task-item-/).tap();
  const amount = payment.getByLabel('المبلغ الذي عددته');
  await amount.fill('12.5');
  await kinds.getByRole('button', /^للتجهيز/).tap();

  await expect(kinds.getByRole('button', /^للتجهيز/)).toHaveAttribute('aria-pressed', 'true');
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await kinds.getByRole('button', /^الكل/).tap();
  await expect(amount).toHaveValue('12.5');
  await browser.unroute(address);
});

test('a home that fails to load says why and shows no amounts', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const address = /\/api\/online-manager\/dashboard$/;
  await browser.route(address, (route) => route.fulfill({ status: 500, json: { message: 'SQLSTATE' } }));
  await app.open('/store/');
  await main.getByRole('alert').waitFor({ timeout: 15_000 });
  const failed = await main.textContent();
  await browser.unroute(address);
  await main.getByRole('alert').getByRole('button', 'إعادة المحاولة').tap();

  await expect(main.getByTestId('open-treasury-popup')).toBeVisible();
  expect(failed).toContain('حدث خطأ في الخادم');
  expect(failed).not.toMatch(/SQLSTATE|\$0/);
});

const inAddress = (browser, name) => browser.evaluate((key) => new URLSearchParams(location.search).get(key), name);

test('the coupon filter stays in the address and an unknown one shows every coupon', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const filters = screen.getByRole('main').getByRole('group', 'عرض الكوبونات');
  const chosen = filters.getByRole('button', { pressed: true });
  await app.open('/store/coupons?audience=nonsense');
  await chosen.waitFor({ timeout: 15_000 });
  const fallback = await chosen.textContent();
  await filters.getByRole('button', /^VIP/).tap();
  await expect.poll(() => inAddress(browser, 'audience')).toBe('vip');
  await browser.reload();

  await expect(chosen).toContainText('VIP', { timeout: 15_000 });
  expect(fallback).toContain('الكل');
});

test('saving an empty coupon names the first wrong field, and closing asks before a typed one is lost', { session: 'online-manager' }, async ({ app, screen }) => {
  const dialog = screen.getByRole('dialog');
  await app.open('/store/coupons');
  await screen.getByRole('main').getByRole('button', 'إضافة كوبون جديد').tap();
  await dialog.getByRole('button', 'إضافة الكوبون').tap();
  const name = dialog.getByLabel('اسم الكوبون');
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');

  await name.fill('Loyal customer');
  await name.press('Escape');
  await screen.getByRole('button', 'متابعة التعديل').tap();
  await expect(name).toHaveValue('Loyal customer');
});

// A page that could not load says why. It shows dashes, never zeros or "nothing here".
for (const page of [
  { name: 'coupons', address: '/store/coupons', api: /\/api\/online-manager\/coupons$/, title: 'تعذّر تحميل الكوبونات', back: /WELCOME10/ },
  { name: 'expenses', address: '/store/expenses-vendors', api: /\/api\/online-manager\/expenses-vendors(\?|$)/, title: 'تعذّر تحميل سجل المصاريف وفواتير التجار', back: /مستحق للتجار/ },
  { name: 'daily log', address: '/store/daily-log', api: /\/api\/online-manager\/daily-log(\?|$)/, title: 'تعذّر تحميل السجل اليومي', back: /المبيعات \$/ },
]) {
  test(`${page.name}: a failed load says why and shows no zeros`, { session: 'online-manager' }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const card = main.getByRole('alert').filter({ hasText: page.title });
    await browser.route(page.api, (route) => route.fulfill({ status: 500, json: { message: 'SQLSTATE' } }));
    await app.open(page.address);
    await card.waitFor({ timeout: 15_000 });
    const failed = await main.textContent();
    await browser.unroute(page.api);
    await card.getByRole('button', 'إعادة المحاولة').tap();

    await expect(card).toHaveCount(0);
    await expect(main).toContainText(page.back);
    expect(failed).toContain('حدث خطأ');
    expect(failed).not.toMatch(/SQLSTATE|\$0|لا توجد|لا يوجد/);
  });
}

test('the expense sections follow the arrow keys and stay in the address', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const chosen = main.getByRole('tab', { selected: true });
  await app.open('/store/expenses-vendors?section=nonsense');
  await chosen.waitFor({ timeout: 15_000 });
  const fallback = await chosen.textContent();
  await chosen.press('ArrowLeft');
  await expect.poll(() => inAddress(browser, 'section')).toBe('expenses');
  await chosen.press('End');
  await expect.poll(() => inAddress(browser, 'section')).toBe('vendors');
  await browser.reload();

  await expect(chosen).toContainText('سجل التجار', { timeout: 15_000 });
  await expect(chosen).toHaveAttribute('aria-controls', 'expenses-panel-vendors');
  await expect(browser.locator('#expenses-panel-vendors')).toBeVisible();
  expect(fallback).toContain('فواتير');
});

test('an empty invoice says under each field what is missing, and closing asks before typed text is lost', { session: 'store-manager' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');
  // The first one stands over the list; the empty list has another.
  const opener = main.getByRole('button', 'فاتورة تاجر جديدة').first();
  await app.open('/store/expenses-vendors');
  await opener.tap({ timeout: 15_000 });
  await dialog.getByRole('button', 'حفظ الفاتورة').tap();
  const vendor = dialog.getByLabel('اسم التاجر');
  await expect(vendor).toBeFocused();
  await expect(dialog.getByRole('alert')).toHaveText(['أدخل اسم التاجر.', 'أدخل مبلغاً موجباً بمنزلتين عشريتين كحد أقصى.']);

  await vendor.fill('Cedar');
  await vendor.press('Escape');
  await screen.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

// The server has the last word: a field it refuses takes the focus, like one that is empty.
const refuse = (field) => (route) => (route.request.method === 'POST'
  ? route.fulfill({ status: 422, json: { message: 'refused', errors: { [field]: ['refused'] } } })
  : route.continue());

test('a coupon code that is taken gets the focus back', { session: 'online-manager' }, async ({ app, screen }) => {
  const dialog = screen.getByRole('dialog');
  await app.open('/store/coupons');
  await screen.getByRole('main').getByRole('button', 'إضافة كوبون جديد').tap();
  await dialog.getByLabel('اسم الكوبون').fill('Welcome again');
  const code = dialog.getByLabel('رمز الكوبون');
  await code.fill('WELCOME10');
  await dialog.getByRole('button', 'إضافة الكوبون').tap();

  await expect(code).toHaveAttribute('aria-invalid', 'true');
  await expect(code).toBeFocused();
});

test('an expense amount the server refuses gets the focus back', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const dialog = screen.getByRole('dialog');
  await browser.route(/\/api\/store-manager\/expenses$/, refuse('amount'));
  await app.open('/store/expenses-vendors');
  await screen.getByRole('main').getByRole('button', 'تسجيل مصروف').tap({ timeout: 15_000 });
  await dialog.getByLabel('وصف المصروف').fill('Gift boxes');
  await dialog.getByLabel('التصنيف').selectOption({ value: 'supplies' });
  const amount = dialog.getByLabel('المبلغ المدفوع');
  await amount.fill('12');
  await dialog.getByRole('button', 'حفظ المصروف').tap();

  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await expect(amount).toBeFocused();
});

test('a settlement amount the server refuses gets the focus back', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.route(/\/api\/online-manager\/settlements$/, refuse('sent_amount'));
  await app.open('/store/reports?tab=settlements');
  const payment = screen.getByRole('main').getByRole('region', 'دفعة جديدة');
  const amount = payment.getByLabel(/^مبلغ الدفعة إلى/);
  await amount.fill('1', { timeout: 15_000 });
  await payment.getByRole('button', 'إرسال الدفعة').tap();

  await expect(payment.getByRole('alert')).toContainText('المبلغ أكبر من المتاح الآن');
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await expect(amount).toBeFocused();
});
