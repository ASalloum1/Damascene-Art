import { choosePreference } from './support/account.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

/** The management treasury keeps its actions behind one button beside its figure (#404). */
async function openManagementAction(main, screen, name) {
  await main.getByTestId('management-treasury-rail-card').getByRole('button', 'إجراءات خزينة الإدارة').tap();
  await screen.getByRole('menuitem', name).tap();
}

// Spec #132 owner decision 2: the Admin home carries the management treasury card and the "سحب نقد من متجر"
// action. Since #404 it stands in the card's actions, beside each site row and in the site audit popup.
// Sites and the workbench come from the seeded backend; the management balance, today's
// totals and the funding write are a double so the shared seed stays untouched.
test('admin home shows the management treasury card and withdraws or funds from every entry point', { session: 'admin', tags: ['treasury'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const state = { balance: 80, opening: 100, incoming: 15, outgoing: 35 };
  const fundings: any[] = [];
  // When set, the first store has no cash and the second does.
  let firstStoreEmpty: number | undefined;

  await browser.route(/\/api\/admin\/treasury\/(management|funding)(\?|$)/, async (route) => {
    const { pathname } = new URL(route.request.url);
    const method = route.request.method;
    if (method === 'GET' && pathname === '/api/admin/treasury/management') {
      const upstream = await route.fetch();
      const payload = await upstream.json();
      payload.data.management = {
        ...payload.data.management,
        balance: state.balance.toFixed(2),
        today: {
          business_date: '2026-12-03',
          opening_balance: state.opening.toFixed(2),
          incoming_amount: state.incoming.toFixed(2),
          outgoing_amount: state.outgoing.toFixed(2),
        },
      };
      if (firstStoreEmpty !== undefined) {
        payload.data.sites[0].balance = '0.00';
        payload.data.sites[1].balance = '50.00';
        firstStoreEmpty = payload.data.sites[1].store.id;
      }
      await route.fulfill({ status: upstream.status, json: payload });
      return;
    }
    if (method === 'POST' && pathname === '/api/admin/treasury/funding') {
      const payload = JSON.parse(route.request.postData || '{}');
      fundings.push(payload);
      const before = state.balance;
      state.balance -= Number(payload.amount);
      state.outgoing += Number(payload.amount);
      await route.fulfill({ status: 201, json: { message: 'Treasury operation recorded', data: { replayed: false, funding: {
        id: fundings.length, reference: `SF-${String(fundings.length).padStart(8, '0')}`, amount: payload.amount,
        management_balance_before: before.toFixed(2), management_balance_after: state.balance.toFixed(2),
      } } } });
      return;
    }
    await route.continue();
  });

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });

  const card = main.getByTestId('management-treasury-rail-card');
  await expect(card).toContainText('خزينة الإدارة');
  await expect(card.getByTestId('mgmt-treasury-balance')).toHaveText('$80');
  await expect(card.getByTestId('mgmt-treasury-opening-in')).toHaveText('$115');
  await expect(card.getByTestId('mgmt-treasury-out')).toHaveText('−$35');

  const site = await browser.evaluate(async () => {
    const response = await fetch('/api/admin/dashboard', { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Dashboard request failed: ${response.status}`);
    const sites = (await response.json()).data.workbench.sites;
    const funded = sites.find((candidate: any) => Number(candidate.treasury?.calculated_balance) > 0);
    return funded ? { id: funded.store_id, name: funded.store_name } : null;
  });
  expect(site).not.toBeNull();
  const storeSelect = (dialog: any) => dialog.getByLabel('المتجر', { exact: true });

  // R-TRS opens the complete form at the first positive management ledger balance.
  const firstAvailable = await browser.evaluate(async () => {
    const response = await fetch('/api/admin/treasury/management', { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Management request failed: ${response.status}`);
    const sites = (await response.json()).data.sites;
    return sites.find((item: any) => Number(item.balance) > 0)?.store.id;
  });
  expect(firstAvailable).toBeDefined();
  await openManagementAction(main, screen, 'سحب نقد من متجر');
  let dialog = screen.getByRole('dialog');
  await expect(dialog.getByRole('heading', 'سحب نقد من متجر')).toBeVisible();
  await expect(storeSelect(dialog)).toHaveValue(String(firstAvailable));
  await expect(dialog.getByText('تحويل فوري إلى خزينة الإدارة.', { exact: true })).toBeVisible();
  await expect(dialog.getByTestId('full-reset-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByTestId('toggle-count-disclosure')).toHaveAttribute('aria-expanded', 'false');
  await expect(dialog.getByTestId('withdraw-preview-site')).toHaveText('$0');
  await expect(dialog.getByTestId('confirm-withdraw-btn')).toBeEnabled();
  await dialog.getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('إجراءات خزينة الإدارة');

  // The card's action skips a store with no cash, even when it is listed first.
  firstStoreEmpty = 0;
  await app.open('/');
  await expect(card.getByTestId('mgmt-treasury-balance')).toHaveText('$80');
  await openManagementAction(main, screen, 'سحب نقد من متجر');
  await expect.poll(() => firstStoreEmpty).toBeGreaterThan(0);
  await expect(storeSelect(screen.getByRole('dialog'))).toHaveValue(String(firstStoreEmpty));
  await screen.getByRole('dialog').getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  firstStoreEmpty = undefined;
  await app.open('/');
  await expect(card.getByTestId('mgmt-treasury-balance')).toHaveText('$80');

  // Dark theme reaches the withdrawal dialog's fields, not only its frame.
  await choosePreference(screen, 'المظهر', 'داكن');
  await openManagementAction(main, screen, 'سحب نقد من متجر');
  const fieldLuminance = () => browser.evaluate(() => {
    const select = document.querySelector('[role="dialog"] select') as HTMLElement;
    const [r, g, b] = getComputedStyle(select).color.match(/\d+(\.\d+)?/g)!.map(Number);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  });
  await expect.poll(fieldLuminance, { message: 'the dark dialog field text should be light' }).toBeGreaterThan(0.6);
  await screen.getByRole('dialog').getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  await choosePreference(screen, 'المظهر', 'فاتح');
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.colorMode)).toBe('light');

  // Site row action: the dialog opens on that site.
  await main.getByTestId(`withdraw-site-${site!.id}`).tap();
  dialog = screen.getByRole('dialog');
  await expect(dialog.getByRole('heading', 'سحب نقد من متجر')).toBeVisible();
  await expect(storeSelect(dialog)).toHaveValue(String(site!.id));
  await dialog.getByRole('button', 'إغلاق النافذة المنبثقة').tap();

  // The till's own action withdraws from the till that is open.
  await main.getByTestId(`audit-site-${site!.id}`).tap();
  const popup = screen.getByTestId('till-panel');
  await popup.getByTestId('audit-modal-withdraw-btn').tap();
  await expect(popup).toHaveCount(0);
  dialog = screen.getByRole('dialog');
  await expect(dialog.getByRole('heading', 'سحب نقد من متجر')).toBeVisible();
  await expect(storeSelect(dialog)).toHaveValue(String(site!.id));
  await dialog.getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  // Funding from the card posts against the card's balance and refreshes it.
  await openManagementAction(main, screen, 'تغذية متجر');
  dialog = screen.getByRole('dialog');
  await expect(dialog.getByRole('heading', 'تغذية خزينة متجر')).toBeVisible();
  await storeSelect(dialog).selectOption({ value: String(site!.id) });
  await dialog.getByLabel('المبلغ').fill('25');
  await dialog.getByLabel('ملاحظة التغذية (اختيارية)').fill('Home card funding');
  await dialog.getByRole('button', /^تأكيد تغذية .+ بمبلغ \$25$/).tap();
  await expect(screen.getByText(/^تمت تغذية .+ بمبلغ \$25 من خزينة الإدارة\.$/)).toBeVisible();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect(fundings[0]).toMatchObject({ store_id: site!.id, amount: '25.00', management_expected_balance: '80.00', note: 'Home card funding' });
  await expect(card.getByTestId('mgmt-treasury-balance')).toHaveText('$55');
  await expect(card.getByTestId('mgmt-treasury-out')).toHaveText('−$60');

  // English and mobile: the card follows the workbench language and stays inside 390px.
  await choosePreference(screen, 'اللغة', 'English');
  await expect(card).toContainText('Management treasury');
  await card.getByRole('button', 'Management treasury actions').tap();
  await expect(screen.getByRole('menuitem', 'Fund a store')).toBeVisible();
  await screen.getByRole('menu').press('Escape');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= 390)).toBe(true);
  await choosePreference(screen, 'Language', 'العربية');
  await browser.setViewport({ width: 1280, height: 720 });

  // The ledger shortcut lands on the management ledger tab.
  await openManagementAction(main, screen, 'فتح السجل');
  await expect(main.getByRole('heading', 'إدارة الخزائن', { level: 1 })).toBeVisible();
  await expect(main.getByRole('tab', 'سجل خزينة الإدارة')).toHaveAttribute('aria-selected', 'true');
});

test('a stale withdrawal without a count tells the admin what to review on a phone', {
  session: 'admin', tags: ['treasury', 'live-model'],
}, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await browser.route('**/api/admin/treasury/withdrawals', route =>
    route.fulfill({ status: 409, json: { message: 'The site treasury balance changed.' } }));
  await app.open('/');
  await openManagementAction(screen.getByRole('main'), screen, 'سحب نقد من متجر');
  const dialog = screen.getByRole('dialog');
  await expect(dialog.getByTestId('toggle-count-disclosure')).toHaveAttribute('aria-expanded', 'false');
  await dialog.getByTestId('confirm-withdraw-btn').tap();
  await expect(dialog.getByText(/تغير رصيد/)).toBeVisible();
  await agent.assert(
    'In the Arabic withdrawal dialog the warning is legible beside the action. It directs the admin to review the balance and amount before confirming again. It does not imply a cash count was entered or saved.',
    { vision: 'only', timeout: 120_000 },
  );
});

// Modal inherits the shell language and direction unless a page passes its own (review item on #132).
test('a non-treasury Admin modal follows the shell language and direction', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const dialogDirection = () => browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement | null;
    return dialog ? { dir: getComputedStyle(dialog).direction, lang: dialog.closest('[lang]')?.getAttribute('lang') ?? '' } : null;
  });

  await app.open('/coupons');
  await expect(main.getByRole('heading', /الكوبونات/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', 'إضافة كوبون جديد').first().tap();
  await expect(screen.getByRole('dialog')).toBeVisible();
  await expect.poll(dialogDirection).toEqual({ dir: 'rtl', lang: 'ar' });
  await screen.getByRole('dialog').getByRole('button', 'إلغاء').tap();

  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await browser.reload();
  await expect(main.getByRole('heading', 'Coupons', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', 'Add coupon').first().tap();
  await expect(screen.getByRole('dialog')).toBeVisible();
  await expect.poll(dialogDirection).toEqual({ dir: 'ltr', lang: 'en' });
  await screen.getByRole('dialog').getByRole('button', 'Cancel').tap();
  await browser.evaluate(() => localStorage.removeItem('damascene.auth.staff.language.v1'));
});

// #243: a failed management treasury load keeps the card's place with a reason and a retry,
// and the retry brings back the card and the withdrawal action.
test('a failed management treasury load on the home page shows a message and a retry', { session: 'admin', tags: ['treasury', 'issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const gate = { fail: true };
  await browser.route(/\/api\/admin\/treasury\/management(\?|$)/, async (route) => {
    if (gate.fail) {
      await route.fulfill({ status: 500, json: { message: 'Server Error' } });
      return;
    }
    await route.continue();
  });

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });
  const card = main.getByTestId('management-treasury-rail-card');
  await expect(card.getByRole('alert')).toContainText('تعذّر تحميل خزينة الإدارة');
  await expect(card).not.toContainText('Server Error');
  await expect(card.getByRole('button', 'إجراءات خزينة الإدارة')).toHaveCount(0);

  gate.fail = false;
  await card.getByRole('button', 'إعادة المحاولة').tap();
  await expect(card.getByTestId('mgmt-treasury-balance')).toBeVisible({ timeout: 10_000 });
  await expect(card.getByRole('alert')).toHaveCount(0);
  await openManagementAction(main, screen, 'سحب نقد من متجر');
  await expect(screen.getByRole('dialog').getByRole('heading', 'سحب نقد من متجر')).toBeVisible();
});

// #243 13a (#165 review): «تغذية متجر» opened while the home page is still reloading after «إيداع مباشر»
// showed «خزينة الإدارة $0.00» and kept its confirm button disabled for good. The dialog must take the new
// balance when the reload lands. The management balance and both writes are doubles so the seed stays untouched;
// the reload after the deposit is held until the funding dialog is open.
test('the funding dialog opened during the reload after a deposit takes the new management balance', { session: 'admin', tags: ['treasury', 'issue-243'] }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const state = { balance: 0 };
  const fundings: any[] = [];
  let releaseReload = () => {};
  let reloadHeld: Promise<void> | null = null;

  await browser.route(/\/api\/admin\/treasury\/(management|deposits|funding)(\?|$)/, async (route) => {
    const { pathname } = new URL(route.request.url);
    const method = route.request.method;
    if (method === 'GET' && pathname === '/api/admin/treasury/management') {
      if (reloadHeld) await reloadHeld;
      const upstream = await route.fetch();
      const payload = await upstream.json();
      payload.data.management = { ...payload.data.management, balance: state.balance.toFixed(2) };
      await route.fulfill({ status: upstream.status, json: payload });
      return;
    }
    if (method === 'POST' && pathname === '/api/admin/treasury/deposits') {
      const payload = JSON.parse(route.request.postData || '{}');
      const before = state.balance;
      state.balance += Number(payload.amount);
      reloadHeld = new Promise<void>((done) => { releaseReload = done; });
      await route.fulfill({ status: 201, json: { message: 'Treasury operation recorded', data: { replayed: false, deposit: {
        id: 1, reference: 'MD-00000001', amount: payload.amount,
        management_balance_before: before.toFixed(2), management_balance_after: state.balance.toFixed(2),
      } } } });
      return;
    }
    if (method === 'POST' && pathname === '/api/admin/treasury/funding') {
      const payload = JSON.parse(route.request.postData || '{}');
      fundings.push(payload);
      const before = state.balance;
      state.balance -= Number(payload.amount);
      await route.fulfill({ status: 201, json: { message: 'Treasury operation recorded', data: { replayed: false, funding: {
        id: 1, reference: 'SF-00000001', amount: payload.amount,
        management_balance_before: before.toFixed(2), management_balance_after: state.balance.toFixed(2),
      } } } });
      return;
    }
    await route.continue();
  });

  try {
    await app.open('/');
    await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
    const card = main.getByTestId('management-treasury-rail-card');
    await expect(card.getByTestId('mgmt-treasury-balance')).toHaveText('$0', { timeout: 15_000 });

    await openManagementAction(main, screen, 'إيداع مباشر');
    let dialog = screen.getByRole('dialog');
    await dialog.getByLabel('المبلغ').fill('2000');
    await dialog.getByLabel('ملاحظة الإيداع (إلزامية)').fill('Bank cash for the stores');
    await dialog.getByRole('button', 'تأكيد إيداع $2,000').tap();
    await expect(screen.getByText('تم إيداع $2,000 في خزينة الإدارة.', { exact: true })).toBeVisible();
    await expect(screen.getByRole('dialog')).toHaveCount(0);

    // The reload after the deposit is still on its way when the funding dialog opens.
    await openManagementAction(main, screen, 'تغذية متجر');
    dialog = screen.getByRole('dialog');
    await expect(dialog.getByRole('heading', 'تغذية خزينة متجر')).toBeVisible();
    releaseReload();
    // The page under an open dialog has no roles for a reader, so its card is found by its own mark.
    await expect(screen.getByTestId('mgmt-treasury-balance')).not.toHaveText('$0', { timeout: 10_000 });
    await expect(dialog, 'the open dialog takes the reloaded balance').toContainText('$2,000', { timeout: 10_000 });

    const site = await browser.evaluate(async () => {
      const response = await fetch('/api/admin/treasury/management', { headers: { accept: 'application/json' } });
      return (await response.json()).data.sites[0].store.id;
    });
    await dialog.getByLabel('المتجر', { exact: true }).selectOption({ value: String(site) });
    await dialog.getByLabel('المبلغ').fill('25');
    await dialog.getByRole('button', /^تأكيد تغذية .+ بمبلغ \$25$/).tap();
    await expect(screen.getByText(/^تمت تغذية .+ بمبلغ \$25 من خزينة الإدارة\.$/)).toBeVisible();
    expect(fundings[0]).toMatchObject({ store_id: site, amount: '25.00', management_expected_balance: '2000.00' });
  } finally {
    releaseReload();
  }
});
