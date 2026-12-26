import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #179: what the Admin money screens promise while someone types, waits or loses the connection.
const inAddress = (browser, name) => browser.evaluate((key) => new URLSearchParams(location.search).get(key), name);

async function openTreasury(app, screen, address = '/treasury-management') {
  await app.open(address);
  await screen.getByRole('main').getByTestId(/^treasury-site-/).first().or(screen.getByRole('main').getByRole('tabpanel')).first().waitFor({ timeout: 15_000 });
}

// ADR 0013: the count is what the admin counted, so the field never starts from the calculated balance.
test('the withdrawal cash count opens empty and compares only a counted amount', { session: 'admin' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');
  await openTreasury(app, screen);
  await main.getByRole('button', 'سحب من متجر').tap();
  await dialog.getByTestId('toggle-count-disclosure').tap();
  const count = dialog.getByLabel('المبلغ المعدود فعلياً في الصندوق');
  const opened = { value: await count.inputValue(), verdicts: await dialog.getByRole('status').count(), calculated: await count.getAttribute('placeholder') };
  await count.fill('0');

  expect(opened).toMatchObject({ value: '', verdicts: 0 });
  expect(opened.calculated).toMatch(/المتوقع في الدفتر: .*\$\d/);
  await expect(dialog.getByRole('status')).toContainText('فرق نقص');
});

test('closing the withdrawal asks before a typed amount is lost', { session: 'admin' }, async ({ app, screen }) => {
  const opener = screen.getByRole('main').getByRole('button', 'سحب من متجر');
  const dialog = screen.getByRole('dialog').filter({ hasText: 'سحب نقد من متجر' });
  await openTreasury(app, screen);
  await opener.tap();
  await dialog.getByRole('button', /سحب جزئي/).tap();
  const amount = dialog.getByLabel(/المبلغ المسحوب/);
  await amount.fill('5');
  await amount.press('Escape');
  await screen.getByRole('button', 'متابعة التعديل').tap();
  const kept = await amount.inputValue();
  await amount.press('Escape');
  await screen.getByRole('button', 'تجاهل التغييرات').tap();

  expect(kept).toBe('5');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('a treasury amount with three decimals is refused under its field', { session: 'admin' }, async ({ app, screen }) => {
  const dialog = screen.getByRole('dialog');
  await openTreasury(app, screen);
  await screen.getByRole('main').getByRole('button', 'عمليات أخرى').tap();
  await screen.getByRole('menuitem', 'صرف').tap();
  const amount = dialog.getByLabel('المبلغ', { exact: true });
  await amount.fill('1.234');

  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('alert')).toHaveText('أدخل مبلغاً موجباً بمنزلتين عشريتين كحد أقصى.');
  await expect(dialog.getByRole('button', 'تأكيد الصرف')).toBeDisabled();
});

// #404: the wheel stepped a focused number field, so scrolling the window turned $50 into $49.99.
test('scrolling over a typed amount never changes it', { session: 'admin' }, async ({ app, browser, screen }) => {
  const dialog = screen.getByRole('dialog');
  await openTreasury(app, screen);
  await screen.getByRole('main').getByRole('button', 'عمليات أخرى').tap();
  await screen.getByRole('menuitem', 'صرف').tap();
  const amount = dialog.getByLabel('المبلغ', { exact: true });
  await amount.fill('50');
  await amount.hover();
  const scrolled = browser.evaluate(() => new Promise((done) => { document.addEventListener('wheel', () => setTimeout(done, 300), { once: true, passive: true }); }));
  await browser.mouse.wheel(0, 120);
  await scrolled;

  expect(await amount.inputValue()).toBe('50');
});

test('the treasury tabs follow the arrow keys and stay in the address', { session: 'admin' }, async ({ app, browser, screen }) => {
  const chosen = screen.getByRole('main').getByRole('tab', { selected: true });
  await openTreasury(app, screen, '/treasury-management?tab=nonsense');
  const fallback = await chosen.textContent();
  await chosen.press('ArrowLeft');
  await expect.poll(() => inAddress(browser, 'tab')).toBe('ledger');
  await chosen.press('End');
  await expect.poll(() => inAddress(browser, 'tab')).toBe('summary');
  await browser.reload();

  await expect(chosen).toHaveText('ملخص الصرف', { timeout: 15_000 });
  await expect(browser.locator('#spending-summary-panel')).toBeVisible();
  expect(fallback).toContain('خزائن المتاجر');
});

test('the expense sections and the coupon filter stay in the address', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const section = main.getByRole('tab', { selected: true });
  await app.open('/expenses-vendors?section=nonsense');
  await section.waitFor({ timeout: 15_000 });
  const firstSection = await section.textContent();
  await section.press('ArrowLeft');
  await expect.poll(() => inAddress(browser, 'section')).toBe('expenses');
  await browser.reload();
  await section.waitFor({ timeout: 15_000 });
  const reloaded = await section.textContent();

  const filter = main.getByRole('group', 'عرض الكوبونات').getByRole('button', { pressed: true });
  await app.open('/coupons?audience=vip');
  await expect(filter).toContainText('VIP', { timeout: 15_000 });
  expect(firstSection).toContain('فواتير');
  expect(reloaded).toContain('المصاريف');
});

// A page that could not load says why. It shows dashes, never zeros or "nothing here".
for (const page of [
  { name: 'treasury management', address: '/treasury-management', api: /\/api\/admin\/treasury\/management(\?|$)/, title: 'تعذّر تحميل أرصدة الخزائن', back: /نقد المتاجر/ },
  { name: 'expenses', address: '/expenses-vendors', api: /\/api\/admin\/expenses-vendors(\?|$)/, title: 'تعذّر تحميل سجل المصاريف وفواتير التجار', back: /E2E Cedar Supplier/ },
  { name: 'coupons', address: '/coupons', api: /\/api\/admin\/coupons$/, title: 'تعذّر تحميل الكوبونات', back: /WELCOME10/ },
  { name: 'daily log', address: '/daily-log', api: /\/api\/admin\/daily-log(\?|$)/, title: 'تعذّر تحميل السجل اليومي', back: /المبيعات \$/ },
]) {
  test(`${page.name}: a failed load says why and shows no zeros`, { session: 'admin' }, async ({ app, browser, screen }) => {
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

test('the treasury forms wait until the balances are known', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let release!: () => void;
  const held = new Promise<void>((done) => { release = done; });
  const api = /\/api\/admin\/treasury\/management(\?|$)/;
  await browser.route(api, async (route) => { await held; await route.continue(); });
  await app.open('/treasury-management');
  await main.getByRole('tab').first().waitFor({ timeout: 15_000 });
  const waiting = { text: await main.textContent(), canWithdraw: await main.getByRole('button', 'سحب من متجر').isEnabled() };
  release();

  await expect(main.getByRole('button', 'سحب من متجر')).toBeEnabled();
  expect(waiting.canWithdraw).toBe(false);
  expect(waiting.text).toContain('نقد المتاجر (—)');
  expect(waiting.text).not.toContain('$0');
});

// The server has the last word: a field it refuses takes the focus, like one that is empty.
for (const correction of [
  { name: 'expense', section: 'expenses', open: 'تصحيح المصروف' },
  { name: 'vendor payment', section: 'invoices', invoice: /E2E Cedar Supplier.*Damascene Art Downtown/, open: 'تصحيح دفعة' },
  { name: 'vendor discount', section: 'invoices', invoice: /E2E Cedar Supplier.*Damascene Art Coast/, open: 'تصحيح حسم' },
]) {
  test(`a corrected ${correction.name} amount the server refuses gets the focus back`, { session: 'admin' }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const dialog = screen.getByRole('dialog');
    await browser.route(/\/api\/admin\/expenses-vendors\/.*\/correction$/, (route) => route.fulfill({ status: 422, json: { message: 'refused', errors: { amount: ['refused'] } } }));
    await app.open(`/expenses-vendors?section=${correction.section}`);
    if (correction.invoice) await main.getByRole('button', correction.invoice).tap({ timeout: 15_000 });
    const place = correction.invoice ? screen.getByTestId('invoice-panel') : main;
    await place.getByRole('button', correction.open).first().tap({ timeout: 15_000 });
    const amount = dialog.getByLabel('المبلغ المصحح');
    await amount.fill('12');
    await dialog.getByLabel('سبب التصحيح').fill('Counted again');
    await dialog.getByRole('button', 'حفظ التصحيح').tap();

    await expect(amount).toHaveAttribute('aria-invalid', 'true');
    await expect(amount).toBeFocused();
  });
}
