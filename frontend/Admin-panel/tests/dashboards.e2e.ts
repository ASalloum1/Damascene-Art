import { choosePreference } from './support/account.ts';
import { asksBeforeUnload, discardTyped } from '../../tests/support/unsavedText.mjs';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

async function assertWesternDigitsOnly(browser) {
  const hasArabicIndic = await browser.evaluate(() => {
    const root = document.querySelector('[data-testid="daily-workbench"]');
    return /[\u0660-\u0669]/.test(root?.textContent || '');
  });
  expect(hasArabicIndic).toBe(false);
}

async function assertAuditTableAlignment(browser) {
  await expect.poll(() => browser.evaluate(() => {
    const table = document.querySelector<HTMLTableElement>('[data-testid="admin-sites-table"]');
    if (!table?.tBodies[0]?.rows.length) return false;
    // One table for all staff pages: a cell stands under its own column head, so figures line up at their last digit.
    const side = (cell) => { const { textAlign, direction } = getComputedStyle(cell); return textAlign === 'start' ? (direction === 'rtl' ? 'right' : 'left') : textAlign; };
    const heads = [...table.tHead.rows[0].cells].map(side);
    // The last column holds the actions: its head is for screen readers only.
    const aligned = [...table.tBodies[0].rows].every((row) => [...row.cells].every((cell, index) => (
      (index === heads.length - 1 || side(cell) === heads[index]) && getComputedStyle(cell).verticalAlign === 'middle')));
    return aligned && [...table.tBodies[0].rows].every((row) => {
      const cell = row.cells[row.cells.length - 1];
      const withdraw = cell.querySelector('[data-testid^="withdraw-site-"]')?.getBoundingClientRect();
      const audit = cell.querySelector('[data-testid^="audit-site-"]')?.getBoundingClientRect();
      if (!withdraw || !audit) return false;
      const box = cell.getBoundingClientRect();
      return withdraw.width > 0 && withdraw.height > 0
        && withdraw.height === audit.height && withdraw.top === audit.top
        && (withdraw.right <= audit.left || audit.right <= withdraw.left)
        && Math.min(withdraw.left, audit.left) >= box.left && Math.max(withdraw.right, audit.right) <= box.right
        && Math.abs((withdraw.top + withdraw.bottom) / 2 - (box.top + box.height / 2)) <= 1;
    });
  }), { message: 'cells stand under their heads, and the two actions of a store stand on its own line' }).toBe(true);
}

// B165-04 (R-HOME §3): a till's panel traps focus, and Escape, × and a click outside it
// each close it, returning focus to the button that opened it.
async function assertPopupDismissals(browser, screen, opener) {
  const dialog = screen.getByTestId('till-panel');
  const focusInsideDialog = () => browser.evaluate(() => Boolean(
    document.querySelector('[data-testid="till-panel"]')?.contains(document.activeElement),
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
  // The panel stands at the end of the line, so the page's start is outside it.
  await browser.locator('[data-staff-modal]').tap({ position: { x: 1200, y: 360 } });
  await expect(dialog).toHaveCount(0);

  await opener.tap();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  await expect(dialog).toHaveCount(0);
}

test('admin dashboard renders Design B, excludes warehouse from sales sites, audits popups, and opens shortfall detail', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await assertWesternDigitsOnly(browser);
  await app.screenshot('admin-dashboard-desktop');

  // #132 unified the term to "متجر / فرع": the home says "المتاجر", never "مواقع البيع".
  const workbench = main.getByTestId('daily-workbench');
  await expect(main.getByRole('heading', 'الرئيسية', { level: 1 })).toBeVisible();
  // The home opens with today's money, then what needs the admin, then the stores (#404).
  await expect(main.getByRole('heading', 'صافي المبيعات اليوم', { level: 2 })).toBeVisible();
  await expect(main.getByRole('heading', /بحاجة لمتابعتك$/, { level: 2 })).toBeVisible();
  await expect(main.getByRole('heading', /^المتاجر اليوم \(\d+\)$/, { level: 2 })).toBeVisible();
  await expect(main.getByTestId('admin-sites-table').getByRole('columnheader', 'المتجر', { exact: true })).toBeVisible();
  await assertAuditTableAlignment(browser);
  await expect(workbench).not.toContainText('مواقع البيع');

  // The workbench follows the language and appearance selected in the account menu.
  await choosePreference(screen, 'اللغة', 'English');
  await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'ltr');
  await expect(main.getByRole('heading', 'Home', { level: 1 })).toBeVisible();
  await expect(main.getByRole('heading', 'Net sales today', { level: 2 })).toBeVisible();
  await expect(main.getByRole('heading', /^Stores today \(\d+\)$/, { level: 2 })).toBeVisible();
  await expect(main.getByTestId('admin-sites-table').getByRole('columnheader', 'Store', { exact: true })).toBeVisible();
  await assertAuditTableAlignment(browser);
  await expect(workbench).not.toContainText(/Sales Locations|Audit a Location/);
  // #243 (13b): the stored Arabic name of the online store reads "Online Store" in English; branches keep theirs.
  const englishSites = main.getByTestId('admin-sites-table');
  await expect(englishSites.getByRole('row').filter({ hasText: 'Online Store' })).toHaveCount(1);
  await expect(englishSites).not.toContainText('المتجر الإلكتروني');
  await choosePreference(screen, 'Appearance', 'Dark');
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.colorMode)).toBe('dark');
  await choosePreference(screen, 'Appearance', 'Light');
  await expect.poll(() => browser.evaluate(() => document.documentElement.dataset.colorMode)).toBe('light');
  await choosePreference(screen, 'Language', 'العربية');
  await expect(main.getByTestId('daily-workbench')).toHaveAttribute('dir', 'rtl');

  // Mobile 390x844 layout check
  await browser.setViewport({ width: 390, height: 844 });
  await expect(screen.getByRole('button', 'فتح القائمة')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => {
    const sidebar = document.querySelector('nav');
    const bounds = sidebar?.getBoundingClientRect();
    const drawerClosed = !bounds || bounds.right <= 0 || bounds.left >= window.innerWidth;
    return window.innerWidth === 390 && drawerClosed && document.documentElement.scrollWidth <= 390;
  }), { message: 'the Admin sidebar drawer should be closed off-canvas with no horizontal overflow at mobile width' }).toBe(true);
  await app.screenshot('admin-dashboard-mobile');
  await browser.setViewport({ width: 1280, height: 720 });

  // Sales-site table strictly excludes Central Warehouse
  const sitesTable = main.getByTestId('admin-sites-table');
  await expect(sitesTable).toBeVisible();
  await expect(sitesTable).not.toContainText('Central Warehouse');
  await expect(sitesTable).not.toContainText('المستودع المركزي');

  // Each store has its own statement; the switcher inside it goes to the others.
  const audit = main.getByTestId(/^audit-site-/).first();
  await assertPopupDismissals(browser, screen, audit);

  const tills = await main.getByTestId(/^audit-site-/).count();
  // A till opens beside the list with its movements in sight, and ‹ › step through the tills without the warehouse.
  await audit.tap();
  const till = screen.getByTestId('till-panel');
  await expect(till).toBeVisible();
  await expect(till.getByTestId('cash-movements-list')).toBeVisible();
  const heads = [await till.getByRole('heading', { level: 2 }).textContent()];
  for (let step = 1; step < tills; step += 1) {
    await till.getByRole('button', 'الخزينة التالية').tap();
    heads.push(await till.getByRole('heading', { level: 2 }).textContent());
  }
  await expect(till.getByRole('button', 'الخزينة التالية')).toHaveAttribute('aria-disabled', 'true');
  expect(new Set(heads).size).toBe(tills);
  expect(heads.join()).not.toMatch(/Central Warehouse|المستودع المركزي/);
  await till.getByRole('button', 'إغلاق النافذة المنبثقة').tap();
  await expect(till).toHaveCount(0);

  // The name of the seeded settlement shortfall (BS-0002) opens its record
  const task = main.getByTestId('dashboard-task-settlements_with_shortfalls').filter({ hasText: 'BS-0002' });
  await expect(task).toBeVisible();
  await task.getByTestId(/^open-task-detail-/).tap();

  const selectedSettlement = screen.getByRole('dialog', 'BS-0002');
  await expect(selectedSettlement).toContainText('Damascene Art Coast');
  await expect(selectedSettlement).toContainText('نقص قيد المتابعة');
  await expect(selectedSettlement).toContainText('نقص لن يصل');
  await selectedSettlement.getByRole('button', 'إغلاق التفاصيل').tap();
  await expect(selectedSettlement).toHaveCount(0);

  await screen.getByRole('navigation').getByRole('link', 'الرئيسية').tap();
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible();
  const businessDate = await browser.evaluate(async () => {
    const response = await fetch('/api/admin/dashboard', { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Dashboard date request failed: ${response.status}`);
    return (await response.json()).data.workbench.business_date;
  });
  await main.getByTestId('dashboard-metric-today_online_sales').tap();
  await expect(main.getByRole('heading', 'لوحة المبيعات', { level: 2 })).toBeVisible();
  await expect(main.getByRole('tablist', 'أقسام التقارير والإحصائيات').getByRole('tab', 'المبيعات')).toHaveAttribute('aria-selected', 'true');
  expect(businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(new URL(await browser.url()).searchParams.get('date')).toBe(businessDate);
  // The server's business date can differ from the viewer's day around midnight, so open the custom dates to read it.
  await main.getByRole('button', 'فترة أخرى').tap();
  await expect(screen.getByLabel('من', { exact: true })).toHaveValue(businessDate);
  await expect(screen.getByLabel('إلى', { exact: true })).toHaveValue(businessDate);
});

test('open admin workbench automatically reflects external financial movement without clicking refresh', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let externalMovementPosted = false;

  await browser.route(/\/api\/admin\/dashboard$/, async (route) => {
    const upstream = await route.fetch();
    const payload = await upstream.json();
    const sites = payload?.data?.workbench?.sites || [];
    if (sites.length > 0) {
      const balance = String(sites[0]?.treasury?.calculated_balance ?? '780.00');
      sites[0].latest_count = {
        id: 901,
        actual_amount: balance,
        calculated_amount: balance,
        variance_amount: '0.00',
        counted_at: '2026-11-26T12:00:00+03:00',
        counted_by: 'Online Manager',
      };
      if (!externalMovementPosted) {
        sites[0].cash_count_status = {
          state: 'matched',
          current_diff: '0.00',
          variance_at_count: '0.00',
          change_since_count: '0.00',
          balance_changed_since_count: false,
          has_alert: false,
        };
      } else {
        sites[0].cash_count_status = {
          state: 'stale',
          current_diff: '-25.00',
          variance_at_count: '0.00',
          change_since_count: '25.00',
          balance_changed_since_count: true,
          has_alert: false,
        };
      }
    }
    await route.fulfill({ status: upstream.status, json: payload });
  });

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const sitesTable = main.getByTestId('admin-sites-table');
  await expect(sitesTable).toContainText('مطابق');
  // The figure over the table counts the tills whose count was right.
  const matching = main.getByText(/^العدّ مطابق في \d+ من \d+$/);
  const figure = (await matching.textContent())!;

  // External movement arrives while workbench stays open; do NOT click Refresh. It refreshes on its own every 30 s.
  externalMovementPosted = true;
  await expect(sitesTable).toContainText('مطابق وقت العدّ · بعده +$25', { timeout: 40_000 });
  await expect(matching).toHaveText(figure);
});

// Owner 2026-12-18: «له عند الأونلاين» is what the online store still owes a branch, the receivable less the money
// already on its way; an under-review shortfall stays owed and is named under it. The seed has no
// payout in transit, so the payload gives one branch $247 receivable with $50 in transit and $20 under review.
test('the Admin stores table shows a branch as owed its receivable less the payout in transit', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let branchId: number | null = null;
  await browser.route(/\/api\/admin\/dashboard$/, async (route) => {
    const upstream = await route.fetch();
    const payload = await upstream.json();
    const branch = (payload?.data?.workbench?.sites || []).find((site) => site.kind === 'branch');
    if (branch) {
      branchId = branch.store_id;
      branch.receivables = { ...branch.receivables, receivable_amount: '247.00', available_amount: '177.00', in_transit_amount: '50.00', under_review_amount: '20.00' };
    }
    await route.fulfill({ status: upstream.status, json: payload });
  });

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => branchId, { message: 'the dashboard lists a branch' }).not.toBeNull();
  const owedCell = () => browser.evaluate((id) => {
    const table = document.querySelector<HTMLTableElement>('[data-testid="admin-sites-table"]');
    const column = [...(table?.tHead?.rows[0]?.cells || [])].findIndex((cell) => cell.textContent?.trim() === 'له عند الأونلاين');
    const cell = document.querySelector<HTMLTableRowElement>(`[data-testid="admin-site-row-${id}"]`)?.cells[column];
    return { owed: cell?.querySelector(':scope > bdi')?.textContent?.trim(), verify: cell?.querySelector('small bdi')?.textContent?.trim() };
  }, branchId);
  await expect.poll(owedCell, { message: 'the branch is owed $247 less the $50 in transit, and the $20 stays under review' })
    .toEqual({ owed: '$197', verify: '$20' });
});

// #243: a failed workbench action shows Arabic copy chosen by its status, never the server's English text.
test('a failed workbench action on the Admin home explains itself in Arabic, never in the server text', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const serverText = 'Unable to record the settlement receipt right now.';
  const receiptRoute = /\/api\/admin\/branch-settlements\/\d+\/receipts$/;
  await browser.route(receiptRoute, (route) => route.fulfill({ status: 503, json: { message: serverText } }));

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const task = main.getByTestId('dashboard-task-settlements_with_shortfalls').filter({ hasText: 'BS-0002' });
  await task.getByTestId(/^dashboard-task-item-/).tap();
  const [receipt] = await Promise.all([
    browser.waitForResponse(receiptRoute),
    task.getByRole('button', /^تأكيد وصول/).tap(),
  ]);
  expect(receipt.status).toBe(503);
  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert')).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(screen.getByText(serverText)).toHaveCount(0);
  await browser.unroute(receiptRoute);
});

test('#179 folding a home task keeps what was typed in it, and leaving the page asks', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  const task = main.getByTestId('dashboard-task-settlements_with_shortfalls').filter({ hasText: 'BS-0002' });
  const row = task.getByTestId(/^dashboard-task-item-/);
  const reason = task.getByLabel(/^لن يصل، والسبب/);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.tap();
  await reason.fill('ثبت النقص بعد المراجعة');
  await row.tap();
  await expect(reason).toHaveCount(0);
  await expect.poll(() => asksBeforeUnload(browser), { message: 'the folded text still asks' }).toBe(true);

  // A filter that hides the task keeps it too.
  const tasks = main.getByRole('group', 'تصفية الأعمال');
  await tasks.getByRole('button', /^طلبات منتجات/).tap();
  await expect(task).toHaveCount(0);
  await tasks.getByRole('button', /^الكل/).tap();
  await row.tap();
  await expect(reason).toHaveValue('ثبت النقص بعد المراجعة');

  // Emptied again, there is nothing to ask about.
  await reason.fill('');
  await expect.poll(() => asksBeforeUnload(browser)).toBe(false);
  await reason.fill('ثبت النقص');
  await row.tap();
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'التصنيفات').tap();
  await discardTyped(screen);
  await expect(browser).toHaveURL(/\/categories$/);
});

// #165 / #179: the home names a counted difference as a shortage or a surplus, not a signed number.
test('admin home words a cash count difference as a shortage or a surplus', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(main.getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });
  const site = await browser.evaluate(async () => {
    const response = await fetch('/api/admin/treasury/management', { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Management request failed: ${response.status}`);
    return (await response.json()).data.sites.find((item) => Number(item.balance) >= 10);
  });
  expect(site).toBeDefined();
  const recordCount = (actual: number) => browser.evaluate(async ({ storeId, amount, expected }) => {
    const token = decodeURIComponent(document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const response = await fetch('/api/admin/treasury/counts', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify({ store_id: storeId, actual_amount: amount, expected_balance: expected, idempotency_key: crypto.randomUUID() }),
    });
    return response.status;
  }, { storeId: site.store.id, amount: actual.toFixed(2), expected: site.balance });

  expect(await recordCount(Number(site.balance) - 10)).toBe(201);
  await app.open('/');
  await expect(main.getByTestId('daily-workbench')).toContainText('نقص $10 في العدّ الفعلي', { timeout: 15_000 });

  expect(await recordCount(Number(site.balance) + 10)).toBe(201);
  await app.open('/');
  await expect(main.getByTestId('daily-workbench')).toContainText('زيادة $10 في العدّ الفعلي', { timeout: 15_000 });

  // A matching count closes the task, so later tests meet the seeded balances with no open difference.
  expect(await recordCount(Number(site.balance))).toBe(201);
  await app.open('/');
  await expect(main.getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByTestId('daily-workbench')).not.toContainText('$10 في العدّ الفعلي');
});
