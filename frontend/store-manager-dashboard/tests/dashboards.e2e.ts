import { choosePreference, expectMobileDrawerClosed, openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

async function assertNoHorizontalOverflow(browser) {
  const overflow = await browser.evaluate(() => (
    document.documentElement.scrollWidth - window.innerWidth
  ));
  expect(overflow).toBeLessThanOrEqual(2);
}

async function assertWesternDigitsOnly(browser) {
  const hasArabicIndic = await browser.evaluate(() => {
    const root = document.querySelector('[data-testid="daily-workbench"]');
    return /[\u0660-\u0669]/.test(root?.textContent || '');
  });
  expect(hasArabicIndic).toBe(false);
}

async function captureMobileDashboard(app, browser, screen, screenshotName) {
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => window.innerWidth)).toBe(390);
  await expectMobileDrawerClosed(screen);
  await expect(screen.getByRole('banner').getByRole('button', 'فتح القائمة')).toBeVisible();
  await assertNoHorizontalOverflow(browser);
  await app.screenshot(screenshotName);
  await browser.setViewport({ width: 1280, height: 720 });
}

/** The first branch that can be paid now: one with nothing to pay has its button turned off. */
const payButton = (browser) => browser.locator('[data-testid^="pay-branch-"]:not(:disabled)').first();

// B165-04 (R-HOME §3): a centred popup traps focus, and Escape, × and a click outside it
// each close it, returning focus to the button that opened it.
async function assertPopupDismissals(browser, screen, opener) {
  const dialog = screen.getByTestId('centered-popup-dialog');
  const focusInsideDialog = () => browser.evaluate(() => Boolean(
    document.querySelector('[data-testid="centered-popup-dialog"]')?.contains(document.activeElement),
  ));
  const focusOnOpener = (testId) => browser.evaluate((id) => document.activeElement?.getAttribute('data-testid') === id, testId);
  const openerId = await opener.getAttribute('data-testid');

  await opener.tap();
  await expect(dialog).toBeVisible();
  await expect.poll(focusInsideDialog, { message: 'opening the popup moves focus into it' }).toBe(true);
  // Shift+Tab from the first control (×) wraps to the popup's last control instead of leaving it.
  await dialog.getByRole('button', 'إغلاق النافذة المنبثقة').press('Shift+Tab');
  await expect.poll(focusInsideDialog, { message: 'focus stays trapped inside the popup' }).toBe(true);
  await dialog.getByRole('button', 'إغلاق النافذة المنبثقة').press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => focusOnOpener(openerId), { message: 'closing returns focus to the opener' }).toBe(true);

  await opener.tap();
  await expect(dialog).toBeVisible();
  await screen.getByTestId('centered-popup-backdrop').tap({ position: { x: 4, y: 4 } });
  await expect(dialog).toHaveCount(0);

  await opener.tap();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  await expect(dialog).toHaveCount(0);
}

test('branch dashboard renders Design B, 3-section treasury, persisted cash count, and task navigation', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  // The management treasury card and withdraw actions are Admin only (spec #132).
  await expect(main.getByTestId('daily-workbench')).toBeVisible();
  await expect(main.getByTestId('management-treasury-rail-card')).toHaveCount(0);
  await expect(main.getByTestId('open-withdraw-dialog')).toHaveCount(0);
  // #132 unified the term to "متجر / فرع" on every home.
  await expect(main.getByTestId('daily-workbench')).not.toContainText(/مواقع البيع|موقع بيع/);

  const initialPageModules = await browser.evaluate(() => performance.getEntriesByType('resource')
    .map((entry) => new URL(entry.name).pathname)
    .filter((pathname) => pathname.includes('/src/pages/') || pathname.includes('/shared/reports/')));
  expect(initialPageModules.some((pathname) => pathname.endsWith('/SalesReport.jsx'))).toBe(false);
  expect(initialPageModules.some((pathname) => pathname.endsWith('/OnlineOrdersPage.jsx'))).toBe(false);

  await assertWesternDigitsOnly(browser);
  await app.screenshot('branch-dashboard-desktop');

  // The workbench follows the language and appearance selected in the account menu.
  await choosePreference(screen, 'اللغة', 'English');
  await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'ltr');
  await expect(main.getByRole('heading', /Home/, { level: 1 })).toBeVisible();
  await choosePreference(screen, 'Appearance', 'Dark');
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  await choosePreference(screen, 'Appearance', 'Light');
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.colorMode)).toBe('light');
  await choosePreference(screen, 'Language', 'العربية');
  await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'rtl');

  await captureMobileDashboard(app, browser, screen, 'branch-dashboard-mobile');

  await assertPopupDismissals(browser, screen, main.getByTestId('open-cash-count-popup'));

  // Open centered Branch Treasury popup and verify 3 sections + collapsed chronological cash movements
  await main.getByTestId('open-treasury-popup').tap();
  await expect(screen.getByTestId('centered-popup-dialog')).toBeVisible();
  await expect(screen.getByTestId('branch-treasury-section-1')).toBeVisible();
  await expect(screen.getByTestId('branch-treasury-section-2')).toBeVisible();
  await expect(screen.getByTestId('branch-treasury-section-3')).toBeVisible();
  await expect(screen.getByTestId('conditional-admin-section')).toHaveCount(0);
  const movementsToggle = screen.getByTestId('cash-movements-toggle');
  await expect(movementsToggle).toHaveAttribute('aria-expanded', 'false');
  await movementsToggle.tap();
  await expect(movementsToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(screen.getByTestId('cash-movements-list')).toBeVisible();

  // Save a persisted cash count from inside the popup and verify live status update persists after reload
  const countInput = screen.getByTestId('centered-popup-dialog').getByRole('spinbutton');
  await countInput.fill('0');
  const saveCountBtn = screen.getByTestId('centered-popup-dialog').getByRole('button', 'حفظ العدّ الفعلي');
  await saveCountBtn.tap();
  await expect(screen.getByTestId('centered-popup-dialog')).toHaveCount(0);
  await expect(main.getByTestId('rail-cash-count-pill')).toContainText(/مطابق|فرق/);

  // Reload to confirm persistence from server
  await app.open('/store/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByTestId('rail-cash-count-pill')).not.toContainText('بلا عدّ');
  // The browser keeps the first 250 files of a page; the pages below load more before the report does.
  await browser.evaluate(() => performance.setResourceTimingBufferSize(2000));

  // The product's name opens the fulfillment task
  const dashboardTask = main.getByTestId('dashboard-task-order_allocations_awaiting_handoff');
  await expect(dashboardTask).toBeVisible();
  await expect(main.getByTestId('dashboard-task-incoming_allocations_awaiting_receipt')).toHaveCount(0);
  await dashboardTask.filter({ hasText: 'DA-E2E-70-001' }).getByTestId(/^open-task-detail-/).tap();

  // The approved D desk drops its h1: the shell header names the page (4cb96681).
  await expect(browser).toHaveURL(/\/store\/fulfillment-tasks/);
  await expect(main.getByRole('navigation', 'قائمة الطلبات')).toBeVisible();
  const selectedTask = main.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await expect(selectedTask).toContainText('Fulfillment Test Bowl');

  await openFromRail(screen, 'الرئيسية');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible();
  const businessDate = await browser.evaluate(async () => {
    const response = await fetch('/api/store-manager/dashboard', { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Dashboard date request failed: ${response.status}`);
    return (await response.json()).data.workbench.business_date;
  });
  await main.getByTestId('dashboard-metric-today_pos_sales').tap();
  await expect(main.getByRole('heading', 'لوحة المبيعات', { level: 2 })).toBeVisible();
  await expect.poll(() => browser.evaluate(() => performance.getEntriesByType('resource')
    .some((entry) => new URL(entry.name).pathname.endsWith('/SalesReport.jsx')))).toBe(true);
  await expect(main.getByRole('tablist', 'أقسام التقارير والإحصائيات').getByRole('tab', 'المبيعات')).toHaveAttribute('aria-selected', 'true');
  expect(businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(new URL(await browser.url()).searchParams.get('date')).toBe(businessDate);
  // The server's business date can differ from the viewer's day around midnight, so open the custom dates to read it.
  await main.getByRole('group', 'الفترة').getByRole('button', 'فترة أخرى').tap();
  await expect(main.getByLabel('من', { exact: true })).toHaveValue(businessDate);
  await expect(main.getByLabel('إلى', { exact: true })).toHaveValue(businessDate);
});

test('online dashboard renders 3-section treasury, separate receivables, and incoming allocation flow', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  // The management treasury card and withdraw actions are Admin only (spec #132).
  await expect(main.getByTestId('daily-workbench')).toBeVisible();
  await expect(main.getByTestId('management-treasury-rail-card')).toHaveCount(0);
  await expect(main.getByTestId('open-withdraw-dialog')).toHaveCount(0);
  // #132 unified the term to "متجر / فرع" on every home.
  await expect(main.getByTestId('daily-workbench')).not.toContainText(/مواقع البيع|موقع بيع/);

  // #243 (13b): in English the home names the online store by its kind, not by its stored Arabic name.
  await choosePreference(screen, 'اللغة', 'English');
  await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'ltr');
  await expect(main.getByRole('heading', 'Home', { level: 1 })).toBeVisible();
  await expect(main.getByTestId('daily-workbench')).not.toContainText('المتجر الإلكتروني');
  await choosePreference(screen, 'Language', 'العربية');
  await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'rtl');

  const initialPageModules = await browser.evaluate(() => performance.getEntriesByType('resource')
    .map((entry) => new URL(entry.name).pathname)
    .filter((pathname) => pathname.includes('/src/pages/')));
  expect(initialPageModules.some((pathname) => pathname.endsWith('/InventoryPage.jsx'))).toBe(false);
  expect(initialPageModules.some((pathname) => pathname.endsWith('/OnlineOrdersPage.jsx'))).toBe(false);

  await assertWesternDigitsOnly(browser);
  await app.screenshot('online-dashboard-desktop');
  await captureMobileDashboard(app, browser, screen, 'online-dashboard-mobile');

  // Verify separate Branch Receivables table is visible on Online dashboard
  await expect(main.getByTestId('branch-receivables-table')).toBeVisible();

  await assertPopupDismissals(browser, screen, payButton(browser));

  // Open centered Online Treasury popup and verify 3 sections + collapsed movements
  await main.getByTestId('open-treasury-popup').tap();
  await expect(screen.getByTestId('centered-popup-dialog')).toBeVisible();
  await expect(screen.getByTestId('online-treasury-section-1')).toBeVisible();
  await expect(screen.getByTestId('online-treasury-section-2')).toBeVisible();
  await expect(screen.getByTestId('online-treasury-section-3')).toBeVisible();
  const movementsToggle = screen.getByTestId('cash-movements-toggle');
  await expect(movementsToggle).toHaveAttribute('aria-expanded', 'false');
  await movementsToggle.tap();
  await expect(movementsToggle).toHaveAttribute('aria-expanded', 'true');
  await screen.getByTestId('centered-popup-dialog').getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  await expect(screen.getByTestId('centered-popup-dialog')).toHaveCount(0);

  // The product's name opens its order
  const incomingTask = main.getByTestId('dashboard-task-incoming_allocations_awaiting_receipt');
  await expect(incomingTask).toBeVisible();
  await expect(main.getByTestId('dashboard-task-outgoing_transfers_awaiting_dispatch')).toHaveCount(0);
  await incomingTask.filter({ hasText: 'DA-E2E-70-001' }).getByTestId(/^open-task-detail-/).tap();

  await expect.poll(() => browser.evaluate(() => performance.getEntriesByType('resource')
    .some((entry) => new URL(entry.name).pathname.endsWith('/OnlineOrdersPage.jsx')))).toBe(true);
  // The order opens beside its list (#404).
  const opened = screen.getByRole('dialog', 'الطلب DA-E2E-70-001');
  await expect(opened.getByRole('heading', 'DA-E2E-70-001', { level: 2 })).toBeVisible();
  await expect(opened.getByRole('image', 'Fulfillment Test Bowl')).toBeVisible();
  await opened.press('Escape');
  await expect(opened).toHaveCount(0);

  await openFromRail(screen, 'الرئيسية');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible();
  await main.getByTestId('dashboard-metric-today_online_sales').tap();
  await expect(main.getByRole('heading', 'لوحة المبيعات', { level: 2 })).toBeVisible();
  await expect(main.getByRole('tablist', 'أقسام التقارير والإحصائيات').getByRole('tab', 'المبيعات')).toHaveAttribute('aria-selected', 'true');
  const businessDate = await browser.evaluate(async () => {
    const response = await fetch('/api/online-manager/dashboard', { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Dashboard date request failed: ${response.status}`);
    return (await response.json()).data.workbench.business_date;
  });
  expect(businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(new URL(await browser.url()).searchParams.get('date')).toBe(businessDate);
  // The server's business date can differ from the viewer's day around midnight, so open the custom dates to read it.
  await main.getByRole('group', 'الفترة').getByRole('button', 'فترة أخرى').tap();
  await expect(main.getByLabel('من', { exact: true })).toHaveValue(businessDate);
  await expect(main.getByLabel('إلى', { exact: true })).toHaveValue(businessDate);
});

test('open online workbench automatically updates balance and stale count status after external expense without manual refresh', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });

  const cookies = await browser.cookies();
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  const xsrfCookie = cookies.find((c) => c.name === 'XSRF-STAFF');
  const xsrfToken = xsrfCookie ? decodeURIComponent(xsrfCookie.value) : '';
  const appOrigin = new URL(app.baseUrl).origin;
  const api = (path, init = {}) => fetch(new URL(path, app.baseUrl), {
    ...init,
    headers: {
      cookie: cookieHeader,
      origin: appOrigin,
      referer: `${appOrigin}/store/`,
      accept: 'application/json',
      'content-type': 'application/json',
      ...(xsrfToken ? { 'X-XSRF-TOKEN': xsrfToken } : {}),
      ...(init.headers || {}),
    },
  });

  // Read current calculated balance from an independent session request and save a matching cash count.
  const initialDashRes = await api('/api/online-manager/dashboard');
  expect(initialDashRes.ok).toBe(true);
  const initialDash = await initialDashRes.json();
  const currentBalance = initialDash.data.workbench.site.treasury.calculated_balance;

  const countRes = await api('/api/online-manager/treasury/counts', {
    method: 'POST',
    body: JSON.stringify({
      actual_amount: String(currentBalance),
      expected_balance: String(currentBalance),
    }),
  });
  expect(countRes.status).toBe(201);

  // Coming back to the tab refreshes the open workbench at once, without clicking Refresh.
  await browser.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(main.getByTestId('rail-cash-count-pill')).toContainText('مطابق', { timeout: 12_000 });

  await main.getByTestId('open-treasury-popup').tap();
  const draftCount = screen.getByTestId('centered-popup-dialog').getByRole('spinbutton');
  await draftCount.fill('123.45');

  // External session posts a store expense of 15.00; do NOT click Refresh.
  const expenseRes = await api('/api/online-manager/expenses', {
    method: 'POST',
    body: JSON.stringify({
      request_key: crypto.randomUUID(),
      description: 'External tab utility expense',
      category: 'supplies',
      amount: 15,
    }),
  });
  expect(expenseRes.status).toBe(201);

  // The open workbench refreshes on its own every 30 s and says what left the till since the count ("تغيّر الرصيد (−$15)").
  await expect(main.getByTestId('rail-cash-count-pill')).toContainText('تغيّر الرصيد (−$15)', { timeout: 40_000 });
  await expect(draftCount).toHaveValue('123.45');
  expect(await browser.evaluate(() => document.activeElement?.getAttribute('type'))).toBe('number');
});

// #243: a failed workbench action shows Arabic copy chosen by its status, never the server's English text.
test('a failed cash count on the branch home explains itself in Arabic, never in the server text', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const serverText = 'Unable to record the cash count right now.';
  const countRoute = /\/api\/store-manager\/treasury\/counts$/;
  await browser.route(countRoute, (route) => route.fulfill({ status: 503, json: { message: serverText } }));

  await app.open('/store/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await main.getByTestId('open-treasury-popup').tap();
  const popup = screen.getByTestId('centered-popup-dialog');
  await popup.getByRole('spinbutton').fill('0');
  const [count] = await Promise.all([
    browser.waitForResponse(countRoute),
    popup.getByRole('button', 'حفظ العدّ الفعلي').tap(),
  ]);
  expect(count.status).toBe(503);
  // The reason stands in the window, beside the count that was not saved (#404).
  await expect(popup.getByRole('alert')).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(screen.getByText(serverText)).toHaveCount(0);
  await browser.unroute(countRoute);
});

test('branch settlement keeps payment below the scrolling fields in both staff themes', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  const popup = screen.getByTestId('centered-popup-dialog');
  for (const theme of ['فاتح', 'داكن']) {
    await choosePreference(screen, 'المظهر', theme);
    await payButton(browser).tap();
    await expect(popup.getByLabel('قيمة الدفعة المدفوعة')).toBeVisible();
    const footer = browser.locator('[data-testid="popup-modal-body"] + [data-staff-dialog-footer]');
    await expect(footer.getByRole('button', 'تأكيد الدفع والإرسال')).toBeVisible();
    // One calm surface from the title to the buttons, light or dark (#404).
    const colors = await browser.evaluate(() => {
      const dialog = document.querySelector('[data-testid="centered-popup-dialog"]')!;
      const own = getComputedStyle(dialog).backgroundColor;
      return ['[data-staff-dialog-header]', '[data-testid="popup-modal-body"]', '[data-staff-dialog-footer]'].map((part) => {
        const colour = getComputedStyle(dialog.querySelector(part)!).backgroundColor;
        return colour === 'rgba(0, 0, 0, 0)' ? own : colour;
      });
    });
    expect(colors).toEqual(Array(3).fill(theme === 'فاتح' ? 'rgb(253, 249, 244)' : 'rgb(60, 36, 36)'));
    if (theme === 'فاتح') await app.screenshot('branch-settlement-popup');
    await popup.press('Escape');
    await expect(popup).toHaveCount(0);
  }
});

// #165 / #179: each branch is paid from its own line, one with nothing to pay cannot be pressed,
// and the payment is sent from the home itself.
test('online home settlement opens on the pressed branch and sends a payment', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await expect(main.getByTestId('branch-receivables-table')).toBeVisible({ timeout: 15_000 });
  const receivables = () => browser.evaluate(async () => {
    const response = await fetch('/api/online-manager/dashboard', { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Dashboard request failed: ${response.status}`);
    return (await response.json()).data.workbench.receivables;
  });
  const before = await receivables();
  expect(Number(before[0].available_amount)).toBe(0);
  await expect(main.getByTestId(`pay-branch-${before[0].store_id}`)).toBeDisabled();
  const payable = before.find((branch) => Number(branch.available_amount) > 0);
  expect(payable).toBeDefined();

  await main.getByTestId(`pay-branch-${payable.store_id}`).tap();
  const popup = screen.getByTestId('centered-popup-dialog');
  await expect(popup.getByLabel('الفرع المستلم')).toHaveValue(String(payable.store_id));
  await expect(popup.getByLabel('قيمة الدفعة المدفوعة')).toHaveValue(String(payable.available_amount));

  await popup.getByLabel('قيمة الدفعة المدفوعة').fill('25');
  const settlementRoute = /\/api\/online-manager\/settlements(?:\?|$)/;
  const [sent] = await Promise.all([
    browser.waitForResponse(settlementRoute),
    popup.getByRole('button', 'تأكيد الدفع والإرسال').tap(),
  ]);
  expect(sent.status).toBe(201);
  await expect(popup).toHaveCount(0);
  await expect(screen.getByRole('region', 'الإشعارات')).toContainText('تم دفع وإرسال دفعة تسديد بقيمة $25 وتحديث كشف الخزينة.');

  const after = (await receivables()).find((branch) => branch.store_id === payable.store_id);
  expect(Number(after.available_amount)).toBe(Number(payable.available_amount) - 25);
  expect(Number(after.in_transit_amount)).toBe(Number(payable.in_transit_amount) + 25);
});
