import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { growingNoteProblems } from '../../tests/support/growingNote.mjs';
import { signedMoney } from '../../tests/support/signedMoney.mjs';

/** The colour the page lies on: the first solid background around its content. */
const pageGround = (browser) => browser.evaluate(() => {
  let node = document.querySelector('[data-page-body]');
  while (node && getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)') node = node.parentElement;
  return node ? getComputedStyle(node).backgroundColor : 'none';
});

/** Each operation is a button beside the balance that it changes (#404). */
async function openOperation(screen, name) {
  await screen.getByRole('main').getByRole('button', name, { exact: true }).tap();
}

test('admin records counted cash before withdrawing and can record a zero count without a transfer', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const counts = [];
  const withdrawals = [];
  const branch = { id: 41, name: 'Damascus branch', kind: 'physical', cash_type: 'cash' };
  const online = { id: 42, name: 'Online store', kind: 'online', cash_type: 'cod' };

  await browser.route(/\/api\/admin\/treasury\/(management|counts|withdrawals)/, async (route) => {
    const request = route.request;
    const { pathname } = new URL(request.url);

    if (pathname === '/api/admin/treasury/management' && request.method === 'GET') {
      const transferred = withdrawals.length > 0;
      await route.fulfill({ status: 200, json: { message: 'Management treasury', data: {
        management: { id: 1, name: 'Management treasury', balance: transferred ? '80.00' : '0.00' },
        sites: [
          { store: branch, balance: transferred ? '20.00' : '100.00' },
          { store: online, balance: '40.00' },
        ],
        movements: transferred ? [{
          id: 7, type: 'treasury_withdrawal', reference: 'TW-00000007', amount: '80.00', signed_amount: '80.00', store: branch,
          balance_after: '80.00', recorded_by: 'Admin User', posted_at: '2026-12-03T10:00:00+03:00', movement_id: 9, reversed_by: null,
        }] : [],
      } } });
      return;
    }

    if (pathname === '/api/admin/treasury/counts' && request.method === 'POST') {
      const payload = JSON.parse(request.postData || '{}');
      counts.push(payload);
      const id = counts.length;
      await route.fulfill({ status: 201, json: { message: 'Count recorded', data: {
        count: {
          id, store: payload.store_id === branch.id ? branch : online,
          actual_amount: payload.actual_amount,
          calculated_amount: payload.expected_balance,
          variance_amount: (Number(payload.actual_amount) - Number(payload.expected_balance)).toFixed(2),
          counted_at: '2026-12-03T10:00:00+03:00', counted_by: 'Admin User',
        }, replayed: false,
      } } });
      return;
    }

    if (pathname === '/api/admin/treasury/withdrawals' && request.method === 'POST') {
      withdrawals.push(JSON.parse(request.postData || '{}'));
      await route.fulfill({ status: 201, json: { message: 'Withdrawal recorded', data: { withdrawal: { id: 7 } } } });
      return;
    }

    await route.continue();
  });

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('navigation').getByRole('link', 'إدارة الخزائن').tap();
  await expect(main.getByRole('heading', 'إدارة الخزائن', { level: 1 })).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: online.name })).toContainText('نقد الدفع عند الاستلام (COD)');
  await expect(main.getByText('$0', { exact: true })).toBeVisible();
  await expect.poll(() => pageGround(browser)).toBe('rgb(232, 227, 220)');

  const branchRow = main.getByRole('row').filter({ hasText: branch.name });
  await branchRow.getByRole('button', 'سحب نقد').tap();
  const dialog = screen.getByRole('dialog');
  expect(await dialog.getAttribute('lang')).toBe('ar');
  expect(await dialog.getAttribute('dir')).toBe('rtl');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).direction)).toBe('rtl');
  await expect(dialog.getByLabel('المتجر', { exact: true })).toHaveValue('41');
  await expect.poll(() => browser.evaluate(() => {
    const cards = [...document.querySelectorAll('[data-testid="withdraw-preset-cards"] button')];
    return cards.length >= 2 && Math.abs(cards[0].getBoundingClientRect().top - cards[1].getBoundingClientRect().top) < 1;
  })).toBe(true);
  await expect(dialog.getByTestId('withdraw-site-calculated')).toHaveText('$100');
  await dialog.getByRole('button', /سحب جزئي/).tap();
  const partial = dialog.getByLabel('المبلغ المسحوب (الحد الأقصى $100)');
  await partial.fill('100.01');
  await expect(dialog.getByTestId('confirm-withdraw-btn')).toBeDisabled();
  await partial.fill('17.25');
  await expect(dialog.getByTestId('withdraw-preview-site')).toHaveText('$82.75');
  await expect(dialog.getByTestId('withdraw-preview-mgmt')).toHaveText('$17.25');
  await dialog.getByTestId('full-reset-btn').tap();
  await expect(dialog.getByText('أقر باستلام المبلغ المعروض')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('treasury-withdrawal-arabic-light-modal');
  await dialog.getByText('+ تسجيل عدّ فعلي أو فرق جرد', { exact: true }).tap();
  await dialog.getByLabel('المبلغ المعدود فعلياً في الصندوق').fill('80');
  await expect(dialog.getByTestId('withdraw-preview-site')).toHaveText('$0');
  await expect(dialog.getByRole('status')).toContainText('فرق نقص $20 عن المحسوب ($100)');
  await expect(dialog.getByTestId('withdraw-preview-mgmt')).toHaveText('$80');
  await dialog.getByRole('button', 'تأكيد سحب $80 من Damascus branch').tap();

  await expect(main.getByText('تم سحب $80 من Damascus branch إلى خزينة الإدارة.', { exact: true })).toBeVisible();
  await expect(main.getByRole('region', 'إدارة الخزائن').getByText('$80', { exact: true })).toBeVisible();
  expect(counts).toHaveLength(1);
  expect(counts[0]).toMatchObject({ store_id: branch.id, actual_amount: '80.00', expected_balance: '100.00' });
  expect(withdrawals).toHaveLength(1);
  expect(withdrawals[0]).toMatchObject({ store_id: branch.id, mode: 'full', expected_balance: '100.00', cash_count_id: 1 });
  expect(withdrawals[0]).not.toHaveProperty('actual_amount');

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await app.restart();
  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'Open menu').tap();
  await screen.getByRole('navigation').getByRole('link', 'Treasury Management').tap();
  await expect(main.getByRole('heading', 'Treasury Management', { level: 1 })).toBeVisible();
  await expect.poll(() => browser.evaluate(() => document.body.dataset.adminTheme)).toBe('dark');
  await expect.poll(() => pageGround(browser)).toBe('rgb(38, 20, 20)');
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  const onlineRow = main.getByRole('row').filter({ hasText: online.name });
  await onlineRow.getByRole('button', 'Withdraw cash').tap();
  const onlineDialog = screen.getByRole('dialog');
  expect(await onlineDialog.getAttribute('lang')).toBe('en');
  expect(await onlineDialog.getAttribute('dir')).toBe('ltr');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).direction)).toBe('ltr');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[data-testid="withdraw-preset-cards"]')).gridTemplateColumns.trim().split(/\s+/).length)).toBe(1);
  await expect(onlineDialog.getByText('I received the amount shown')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).opacity)).toBe('1');
  await app.screenshot('treasury-withdrawal-english-dark-mobile-modal');
  await onlineDialog.getByText('+ Record cash count or variance', { exact: true }).tap();
  await onlineDialog.getByLabel('Actual Cash Counted in Drawer').fill('0');
  await onlineDialog.getByRole('button', 'Record count only').tap();

  await expect(main.getByText('Cash count recorded. No withdrawal was made.', { exact: true })).toBeVisible();
  expect(counts).toHaveLength(2);
  expect(counts[1]).toMatchObject({ store_id: online.id, actual_amount: '0.00', expected_balance: '40.00' });
  expect(withdrawals).toHaveLength(1);
  expect(await browser.evaluate(() => document.body.dataset.adminTheme)).toBe('dark');
});

test('admin manages spending, direct deposits, and store funding from the three treasury tabs', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const sites = [
    { id: 41, name: 'Damascus branch', kind: 'physical', cash_type: 'cash' },
    { id: 42, name: 'Online store', kind: 'online', cash_type: 'cod' },
    { id: 43, name: 'Aleppo branch', kind: 'physical', cash_type: 'cash' },
    { id: 44, name: 'Homs branch', kind: 'physical', cash_type: 'cash' },
  ];
  const state = { managementBalance: 100, siteBalances: new Map(sites.map((site) => [site.id, 50])), movements: [], spendings: [] };
  const posted = [];
  let dialog;

  await browser.route(/\/api\/admin\/treasury\/(management|spending|deposits|funding)/, async (route) => {
    const { pathname } = new URL(route.request.url);
    const method = route.request.method;
    if (pathname === '/api/admin/treasury/management' && method === 'GET') {
      await route.fulfill({ status: 200, json: { message: 'Management treasury', data: {
        management: { id: 1, name: 'Management treasury', balance: state.managementBalance.toFixed(2) },
        sites: sites.map((store) => ({ store, balance: state.siteBalances.get(store.id).toFixed(2) })),
        movements: state.movements,
        spending_summary: {
          by_category: Object.fromEntries(['salaries', 'owner_draw', 'general_admin', 'other'].map((category) => [
            category,
            state.spendings.filter((spending) => spending.category === category).reduce((sum, spending) => sum + Number(spending.amount), 0).toFixed(2),
          ])),
          total: state.spendings.reduce((sum, spending) => sum + Number(spending.amount), 0).toFixed(2),
        },
      } } });
      return;
    }

    if (method === 'POST' && ['/api/admin/treasury/spending', '/api/admin/treasury/deposits', '/api/admin/treasury/funding'].includes(pathname)) {
      const payload = JSON.parse(route.request.postData || '{}');
      posted.push({ pathname, payload });
      const id = posted.length;
      const amount = Number(payload.amount);
      const before = state.managementBalance;
      let result;
      if (pathname.endsWith('/spending')) {
        state.managementBalance -= amount;
        const spending = { id, reference: `MS-${String(id).padStart(8, '0')}`, amount: amount.toFixed(2), category: payload.category, note: payload.note || null };
        state.spendings.push(spending);
        result = { spending: { ...spending, management_balance_before: before.toFixed(2), management_balance_after: state.managementBalance.toFixed(2) } };
        state.movements.unshift({ ...spending, type: 'management_treasury_spending', signed_amount: `-${amount.toFixed(2)}`, direction: 'outgoing', balance_after: state.managementBalance.toFixed(2), recorded_by: 'Admin User', posted_at: '2026-12-03T10:00:00+03:00' });
      } else if (pathname.endsWith('/deposits')) {
        state.managementBalance += amount;
        const deposit = { id, reference: `MD-${String(id).padStart(8, '0')}`, amount: amount.toFixed(2), note: payload.note };
        result = { deposit: { ...deposit, management_balance_before: before.toFixed(2), management_balance_after: state.managementBalance.toFixed(2) } };
        state.movements.unshift({ ...deposit, type: 'management_treasury_deposit', signed_amount: amount.toFixed(2), direction: 'incoming', balance_after: state.managementBalance.toFixed(2), recorded_by: 'Admin User', posted_at: '2026-12-03T10:00:00+03:00' });
      } else {
        state.managementBalance -= amount;
        state.siteBalances.set(payload.store_id, state.siteBalances.get(payload.store_id) + amount);
        const destination = sites.find((site) => site.id === payload.store_id);
        const funding = { id, reference: `SF-${String(id).padStart(8, '0')}`, amount: amount.toFixed(2), note: payload.note || null, destination_store: destination };
        result = { funding: { ...funding, management_balance_before: before.toFixed(2), management_balance_after: state.managementBalance.toFixed(2), store_balance_before: '50.00', store_balance_after: state.siteBalances.get(payload.store_id).toFixed(2) } };
        state.movements.unshift({ ...funding, type: 'site_cash_funding', signed_amount: `-${amount.toFixed(2)}`, direction: 'outgoing', balance_after: state.managementBalance.toFixed(2), store: destination, recorded_by: 'Admin User', posted_at: '2026-12-03T10:00:00+03:00' });
      }
      await route.fulfill({ status: 201, json: { message: 'Treasury operation recorded', data: { ...result, replayed: false } } });
      return;
    }
    await route.continue();
  });

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('navigation').getByRole('link', 'إدارة الخزائن').tap();
  await expect(main.getByRole('heading', 'إدارة الخزائن', { level: 1 })).toBeVisible();
  await expect(main.getByRole('row')).toHaveCount(5);
  await expect(main.getByText('Online store', { exact: true })).toBeVisible();
  await expect(main.getByText('Central warehouse', { exact: true })).toHaveCount(0);
  const treasuryCard = main.getByRole('region', 'إدارة الخزائن');

  await openOperation(screen, 'صرف');
  dialog = screen.getByRole('dialog');
  // The category is a choice, never a guess: nothing is chosen, and nothing is spent without one.
  await expect(dialog.getByLabel('فئة الصرف')).toHaveValue('');
  await dialog.getByLabel('المبلغ').fill('10');
  await expect(dialog.getByRole('button', 'تأكيد الصرف')).toBeDisabled();
  await dialog.getByLabel('فئة الصرف').selectOption({ value: 'other' });
  await expect(dialog.getByRole('button', 'تأكيد الصرف')).toBeDisabled();
  expect.soft(await growingNoteProblems(browser, dialog.getByLabel('ملاحظة الصرف (اختيارية، إلزامية لفئة أخرى)'))).toEqual([]);
  await dialog.getByLabel('ملاحظة الصرف (اختيارية، إلزامية لفئة أخرى)').fill('Replacement part');
  await dialog.getByRole('button', 'تأكيد صرف $10').tap();
  await expect(main.getByText('تم صرف $10 من خزينة الإدارة.', { exact: true })).toBeVisible();
  expect(posted[0]).toMatchObject({ pathname: '/api/admin/treasury/spending', payload: { amount: '10.00', category: 'other', note: 'Replacement part', expected_balance: '100.00' } });

  await openOperation(screen, 'إيداع مباشر');
  dialog = screen.getByRole('dialog');
  await dialog.getByLabel('المبلغ').fill('5');
  await expect(dialog.getByRole('button', 'تأكيد الإيداع')).toBeDisabled();
  await dialog.getByLabel('ملاحظة الإيداع (إلزامية)').fill('Cash added after office close');
  await dialog.getByRole('button', 'تأكيد إيداع $5').tap();
  await expect(main.getByText('تم إيداع $5 في خزينة الإدارة.', { exact: true })).toBeVisible();
  expect(posted[1]).toMatchObject({ pathname: '/api/admin/treasury/deposits', payload: { amount: '5.00', note: 'Cash added after office close', expected_balance: '90.00' } });
  await expect(treasuryCard).toContainText('$95');

  await openOperation(screen, 'تغذية متجر');
  dialog = screen.getByRole('dialog');
  await dialog.getByLabel('المتجر', { exact: true }).selectOption({ value: '41' });
  await expect(dialog.getByLabel('المتجر', { exact: true })).toHaveValue('41');
  await dialog.getByLabel('المبلغ').fill('25');
  await dialog.getByRole('button', 'تأكيد تغذية Damascus branch بمبلغ $25').tap();
  await expect(main.getByText('تمت تغذية Damascus branch بمبلغ $25 من خزينة الإدارة.', { exact: true })).toBeVisible();
  expect(posted[2]).toMatchObject({ pathname: '/api/admin/treasury/funding', payload: { store_id: 41, amount: '25.00', management_expected_balance: '95.00', store_expected_balance: '50.00' } });

  await main.getByRole('tab', 'سجل خزينة الإدارة').tap();
  const managementLedger = main.getByRole('tabpanel', 'سجل خزينة الإدارة');
  await expect(managementLedger.getByText('MS-00000001')).toBeVisible();
  await expect(managementLedger.getByText('MD-00000002')).toBeVisible();
  await expect(managementLedger.getByText('SF-00000003')).toBeVisible();
  await main.getByRole('tab', 'ملخص الصرف').tap();
  await expect(main.getByRole('tabpanel', 'ملخص الصرف')).toContainText('$10');

  await main.getByRole('button', 'سحب من متجر').tap();
  let withdrawalDialog = screen.getByRole('dialog');
  expect(await withdrawalDialog.getAttribute('lang')).toBe('ar');
  expect(await withdrawalDialog.getAttribute('dir')).toBe('rtl');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).direction)).toBe('rtl');
  await withdrawalDialog.getByLabel('المتجر', { exact: true }).selectOption({ value: '41' });
  await expect(withdrawalDialog.getByTestId('withdraw-preview-mgmt')).toHaveText('$145');
  await withdrawalDialog.getByRole('button', 'إغلاق النافذة المنبثقة').tap();

  // In Arabic every negative balance in the treasury dialogs draws its minus before the $, on the left
  // (ADR 0037), measured on screen rather than read from the text.
  state.managementBalance = -20;
  state.siteBalances.set(43, -4);
  await browser.reload();
  await openOperation(screen, 'تغذية متجر');
  dialog = screen.getByRole('dialog');
  await dialog.getByLabel('المتجر', { exact: true }).selectOption({ value: '43' });
  await dialog.getByLabel('المبلغ').fill('10');
  await expect(dialog).toContainText('−$30');
  expect.soft(await browser.evaluate(signedMoney, '[role="dialog"]'), 'store funding dialog').toEqual([
    { text: '−$20', sign: 'left' }, { text: '−$4', sign: 'left' }, { text: '−$30', sign: 'left' },
  ]);
  // The browser draws the options itself, so their amount is isolated inside the text (ADR 0039).
  expect.soft(await browser.evaluate(() => document.querySelector('[role="dialog"] option[value="43"]')!.textContent))
    .toBe('Aleppo branch (\u2068−$4\u2069)');
  await dialog.getByRole('button', 'إلغاء').tap();
  await screen.getByRole('button', 'تجاهل التغييرات').tap();

  await main.getByRole('button', 'سحب من متجر').tap();
  withdrawalDialog = screen.getByRole('dialog');
  await withdrawalDialog.getByLabel('المتجر', { exact: true }).selectOption({ value: '43' });
  await withdrawalDialog.getByText('+ تسجيل عدّ فعلي أو فرق جرد', { exact: true }).tap();
  await withdrawalDialog.getByLabel('المبلغ المعدود فعلياً في الصندوق').fill('10');
  await expect(withdrawalDialog.getByText('فرق زيادة $14 عن المحسوب (−$4).', { exact: true })).toBeVisible();
  // The store's balance, the management's before and after, the surplus notice and the close-difference checkbox.
  expect.soft(await browser.evaluate(signedMoney, '[role="dialog"]'), 'withdrawal dialog').toEqual([
    { text: '−$4', sign: 'left' }, { text: '−$20', sign: 'left' }, { text: '−$20', sign: 'left' }, { text: '−$4', sign: 'left' }, { text: '+$14', sign: 'left' },
  ]);
  await withdrawalDialog.getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  await screen.getByRole('button', 'تجاهل التغييرات').tap();
  state.managementBalance = 70;
  state.siteBalances.set(43, 50);

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await browser.reload();
  await browser.setViewport({ width: 390, height: 844 });
  await screen.getByRole('button', 'Open menu').tap();
  await screen.getByRole('navigation').getByRole('link', 'Treasury Management').tap();
  await expect(main.getByRole('heading', 'Treasury Management', { level: 1 })).toBeVisible();
  await main.getByRole('tab', 'Spending Summary').tap();
  await expect(main.getByRole('tabpanel', 'Spending Summary')).toContainText('$10');

  await main.getByRole('button', 'Withdraw from Store').tap();
  withdrawalDialog = screen.getByRole('dialog');
  expect(await withdrawalDialog.getAttribute('lang')).toBe('en');
  expect(await withdrawalDialog.getAttribute('dir')).toBe('ltr');
  await withdrawalDialog.getByLabel('Store', { exact: true }).selectOption({ value: '42' });
  await expect(withdrawalDialog.getByTestId('withdraw-preview-mgmt')).toHaveText('$120');
  await expect.poll(() => browser.evaluate(() => {
    const cards = [...document.querySelectorAll('[data-testid="withdraw-preset-cards"] button')];
    return cards.length === 2 && cards[1].getBoundingClientRect().top > cards[0].getBoundingClientRect().bottom;
  })).toBe(true);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect.poll(() => browser.evaluate(() => document.body.dataset.adminTheme)).toBe('dark');
});

// #243: a store's name opens its till. It shows that the till is loading, says when it failed, and opens on the next press.
test('a till shows loading and failure and works again after a failure', { session: 'admin', tags: ['treasury', 'issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let releaseHeld!: () => void;
  const held = new Promise<void>((done) => { releaseHeld = done; });
  const gate = { fail: true };
  await browser.route(/\/api\/admin\/dashboard(\?|$)/, async (route) => {
    await held;
    if (gate.fail) {
      await route.fulfill({ status: 500, json: { message: 'Server Error' } });
      return;
    }
    await route.continue();
  });

  try {
    await app.open('/treasury-management');
    await expect(main.getByRole('heading', 'إدارة الخزائن', { level: 1 })).toBeVisible({ timeout: 15_000 });
    const site = main.getByTestId(/^treasury-site-/).first();
    const siteName = (await site.getByRole('rowheader').getByRole('button').textContent())!.trim();
    const statement = site.getByRole('rowheader').getByRole('button');
    await statement.tap();
    await expect.soft(statement, 'the till shows it is loading').toHaveAttribute('aria-busy', 'true');
    releaseHeld();
    const failure = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل كشف' });
    await expect.soft(failure, 'the failed statement says so').toBeVisible();
    await expect.soft(failure).not.toContainText('Server Error');
    // A load failure stays in place as a card like the page's other cards (17.3, Q52): their surface, not a red strip.
    await expect(failure.getByRole('button', 'إعادة المحاولة')).toBeVisible();
    await expect.poll(() => browser.evaluate(() => {
      const card = [...document.querySelectorAll('[role="alert"]')].find((node) => node.textContent?.includes('تعذّر تحميل كشف'));
      const panel = document.getElementById('treasury-sites-panel');
      if (!card || !panel) return 'missing';
      return getComputedStyle(card).backgroundColor === getComputedStyle(panel).backgroundColor ? 'card surface' : getComputedStyle(card).backgroundColor;
    }), { message: 'the statement failure uses the card surface' }).toBe('card surface');

    gate.fail = false;
    await statement.tap();
    const popup = screen.getByTestId('till-panel');
    await expect(popup).toBeVisible({ timeout: 10_000 });
    await expect(popup).toContainText(siteName);
    await expect(failure).toHaveCount(0);
  } finally {
    releaseHeld();
  }
});

test('the steps in the till panel follow the order of the table', { session: 'admin', tags: ['treasury', 'issue-404'] }, async ({ app, screen }) => {
  await app.open('/treasury-management');
  const openers = screen.getByRole('main').getByTestId(/^treasury-site-/).getByRole('rowheader').getByRole('button');
  await openers.first().waitFor();
  const names = (await openers.allTextContents()).map((name) => name.trim());
  await openers.first().tap();
  const panel = screen.getByTestId('till-panel');
  expect(names.length).toBeGreaterThan(2);
  for (const [index, name] of names.entries()) {
    if (index) await panel.getByRole('button', 'الخزينة التالية').tap();
    await expect(panel.getByRole('heading', `خزينة: ${name}`)).toBeVisible();
  }
});

// #243 13b: an English treasury page names the online store by its kind, in the sites table and in the
// dialogs' store lists; a branch keeps its stored name.
test('the English treasury page names the online store by kind', { session: 'admin', tags: ['treasury', 'issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/treasury-management');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  try {
    await browser.reload();
    await expect(main.getByRole('heading', 'Treasury Management', { level: 1 })).toBeVisible({ timeout: 15_000 });
    const sitesTable = main.getByRole('tabpanel', /Store treasuries/);
    await expect.soft(sitesTable.getByRole('rowheader').getByRole('button', 'Online Store')).toHaveCount(1);
    await expect.soft(sitesTable).not.toContainText('المتجر الإلكتروني');

    await openOperation(screen, 'Fund Store');
    const funding = screen.getByRole('dialog');
    await expect(funding).toBeVisible();
    const options = await browser.evaluate(() => [...document.querySelectorAll('[role="dialog"] select option')].map((option) => option.textContent ?? ''));
    expect.soft(options.some((text) => text.startsWith('Online Store ('))).toBe(true);
    expect.soft(options.some((text) => text.includes('المتجر الإلكتروني'))).toBe(false);
    await funding.getByRole('button', 'Cancel').tap();
  } finally {
    await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'ar'));
  }
});

// #243 13b: the English management ledger names the online store of a funding by kind.
test('the English management ledger names the online store by kind', { session: 'admin', tags: ['treasury', 'issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const online = { id: 42, name: 'المتجر الإلكتروني', kind: 'online', cash_type: 'cod' };
  await browser.route(/\/api\/admin\/treasury\/management(\?|$)/, (route) => route.fulfill({ status: 200, json: { message: 'Management treasury', data: {
    management: { id: 1, name: 'Management treasury', balance: '90.00' },
    sites: [{ store: online, balance: '60.00' }],
    movements: [{
      id: 1, reference: 'SF-00000001', type: 'site_cash_funding', amount: '10.00', signed_amount: '-10.00', direction: 'outgoing',
      balance_after: '90.00', store: online, destination_store: online, note: null, recorded_by: 'Admin User', posted_at: '2026-12-03T10:00:00+03:00',
    }],
    spending_summary: { by_category: { salaries: '0.00', owner_draw: '0.00', general_admin: '0.00', other: '0.00' }, total: '0.00' },
  } } }));
  await app.open('/treasury-management');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  try {
    await browser.reload();
    await expect(main.getByRole('heading', 'Treasury Management', { level: 1 })).toBeVisible({ timeout: 15_000 });
    await main.getByRole('tab', 'Management treasury ledger').tap();
    const row = main.getByTestId('ledger-row-SF-00000001');
    await expect(row).toBeVisible();
    await expect.soft(row).toContainText('Online Store');
    await expect.soft(row).not.toContainText('المتجر الإلكتروني');
  } finally {
    await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'ar'));
  }
});

/** Two stores with cash, and every withdrawal that the page asks the server for. */
async function watchWithdrawals(browser) {
  const branch = { id: 41, name: 'Damascus branch', kind: 'physical', cash_type: 'cash' };
  const online = { id: 42, name: 'Online store', kind: 'online', cash_type: 'cod' };
  const withdrawals: Record<string, unknown>[] = [];
  await browser.route(/\/api\/admin\/treasury\/(management|withdrawals)/, async (route) => {
    if (route.request.method === 'POST') {
      withdrawals.push(JSON.parse(route.request.postData || '{}'));
      await route.fulfill({ status: 201, json: { message: 'Withdrawal recorded', data: { withdrawal: { id: 7 } } } });
      return;
    }
    await route.fulfill({ status: 200, json: { message: 'Management treasury', data: {
      management: { id: 1, name: 'Management treasury', balance: '0.00' },
      sites_total: '140.00',
      sites: [{ store: online, balance: '40.00' }, { store: branch, balance: '100.00' }],
      movements: [], spending_summary: { by_category: {}, total: '0.00' },
    } } });
  });
  return withdrawals;
}

// The window opens on a store with its whole till chosen (owner, #99 and #165), so nothing but the confirm button may move
// money: Enter on the button that opened it, or in the note, used to withdraw the till at once (#404).
for (const opening of [
  { from: 'the page', store: { id: 42, name: 'Online store' }, sum: '$40', balance: '40.00', opener: (main) => main.getByRole('button', 'سحب من متجر') },
  { from: 'a store row', store: { id: 41, name: 'Damascus branch' }, sum: '$100', balance: '100.00', opener: (main) => main.getByRole('row').filter({ hasText: 'Damascus branch' }).getByRole('button', 'سحب نقد') },
]) {
  test(`opened from ${opening.from}, only the confirm button withdraws, and it names the store and the sum`, { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const withdrawals = await watchWithdrawals(browser);
    await app.open('/treasury-management');
    const opener = opening.opener(main);
    await opener.waitFor();
    await opener.focus();
    await browser.keyboard.press('Enter');
    const dialog = screen.getByRole('dialog');
    const confirm = dialog.getByTestId('confirm-withdraw-btn');
    await confirm.waitFor();

    await browser.keyboard.press('Enter');
    await browser.keyboard.press('Enter');
    await dialog.getByLabel('ملاحظة (اختياري)').focus();
    await browser.keyboard.press('Enter');
    const label = await confirm.textContent();
    const early = [...withdrawals];
    await confirm.tap();

    await expect(main.getByText(`تم سحب ${opening.sum} من ${opening.store.name} إلى خزينة الإدارة.`, { exact: true })).toBeVisible();
    expect(early, 'withdrawals before the confirm button was pressed').toEqual([]);
    expect(label).toBe(`تأكيد سحب ${opening.sum} من ${opening.store.name}`);
    expect(withdrawals).toHaveLength(1);
    expect(withdrawals[0]).toMatchObject({ store_id: opening.store.id, mode: 'full', expected_balance: opening.balance });
  });
}

test('a page of the log that does not come leaves the page before it, and the retry brings it', { session: 'admin', tags: ['treasury', 'issue-404'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const movement = (id: number) => ({
    id, type: 'direct_deposit', reference: `DD-${id}`, amount: '10.00', signed_amount: '10.00', store: null, balance_after: '10.00',
    recorded_by: 'Admin User', posted_at: '2026-12-03T10:00:00+03:00', movement_id: id, reversed_by: null,
  });
  let fails = true;
  await browser.route(/\/api\/admin\/treasury\/management(\?|$)/, async (route) => {
    const page = Number(new URL(route.request.url).searchParams.get('page') ?? 1);
    if (page === 2 && fails) {
      await route.fulfill({ status: 500, json: { message: 'Server Error' } });
      return;
    }
    await route.fulfill({ json: { message: 'Management treasury', data: {
      management: { id: 1, name: 'Management treasury', balance: '300.00' }, sites: [],
      movements: Array.from({ length: 20 }, (_, index) => movement((page - 1) * 20 + index + 1)),
      movements_page: { page, per_page: 20, total: 40 }, spending_summary: { by_category: {}, total: '0.00' },
    } } });
  });
  await app.open('/treasury-management?tab=ledger');
  await expect(main.getByText('DD-20')).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', /التالية/).tap();
  await expect(main.getByRole('alert')).toContainText('تعذّر تحميل أرصدة الخزائن', { timeout: 15_000 });
  await expect(main.getByText('DD-20')).toBeVisible();
  fails = false;
  await main.getByRole('alert').getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByText('DD-40')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('alert')).toHaveCount(0);
});
