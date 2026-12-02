import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

async function waitForMobileSidebarToClose(browser) {
  await expect.poll(() => browser.evaluate(() => window.innerWidth)).toBe(390);
  await expect.poll(() => browser.evaluate(() => {
    const sidebar = document.querySelector('aside');
    if (!sidebar) return false;
    const bounds = sidebar.getBoundingClientRect();
    return bounds.right <= 0 || bounds.left >= window.innerWidth;
  }), { message: 'the mobile sidebar should finish moving offscreen' }).toBe(true);
}

async function captureMobileDashboard(app, browser, screen, screenshotName) {
  await browser.setViewport({ width: 390, height: 844 });
  await waitForMobileSidebarToClose(browser);
  await expect(screen.getByRole('banner').getByRole('button', 'فتح القائمة')).toBeVisible();
  await app.screenshot(screenshotName);
  await browser.setViewport({ width: 1280, height: 720 });
}

test('branch dashboard keeps branch tasks scoped and opens the selected allocation detail', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await expect(main.getByRole('heading', 'لوحة الفرع', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const initialPageModules = await browser.evaluate(() => performance.getEntriesByType('resource')
    .map((entry) => new URL(entry.name).pathname)
    .filter((pathname) => pathname.includes('/src/pages/')));
  expect(initialPageModules.some((pathname) => pathname.endsWith('/FinancialReportsPage.jsx'))).toBe(false);
  expect(initialPageModules.some((pathname) => pathname.endsWith('/OnlineOrdersPage.jsx'))).toBe(false);
  await app.screenshot('branch-dashboard-desktop');
  await captureMobileDashboard(app, browser, screen, 'branch-dashboard-mobile');

  const dashboardTask = main.getByTestId('dashboard-task-order_allocations_awaiting_handoff');
  await expect(dashboardTask).toBeVisible();
  await expect(main.getByTestId('dashboard-task-incoming_allocations_awaiting_receipt')).toHaveCount(0);
  const allocation = dashboardTask.getByRole('button', 'DA-E2E-70-001');
  await expect(allocation).toBeVisible();
  await allocation.tap();

  await expect(main.getByRole('heading', 'تجهيز طلبات الأونلاين', { level: 1 })).toBeVisible();
  const selectedTask = main.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await expect(selectedTask).toContainText('Fulfillment Test Bowl');

  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'لوحة التحكم').tap();
  await expect(main.getByRole('heading', 'لوحة الفرع', { level: 1 })).toBeVisible();
  await main.getByTestId('dashboard-metric-today_pos_sales').tap();
  await expect(main.getByRole('heading', 'تقارير المبيعات والخزينة', { level: 1 })).toBeVisible();
  await expect.poll(() => browser.evaluate(() => performance.getEntriesByType('resource')
    .some((entry) => new URL(entry.name).pathname.endsWith('/FinancialReportsPage.jsx')))).toBe(true);
  await expect(main.getByRole('tab', 'المبيعات')).toHaveAttribute('aria-selected', 'true');
  const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(new Date());
  await expect(main.getByLabel('من تاريخ')).toHaveValue(businessDate);
  await expect(main.getByLabel('إلى تاريخ')).toHaveValue(businessDate);
});

test('online dashboard opens its incoming allocation and omits branch-only dispatch tasks', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await expect(main.getByRole('heading', 'لوحة الأونلاين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const initialPageModules = await browser.evaluate(() => performance.getEntriesByType('resource')
    .map((entry) => new URL(entry.name).pathname)
    .filter((pathname) => pathname.includes('/src/pages/')));
  expect(initialPageModules.some((pathname) => pathname.endsWith('/InventoryPage.jsx'))).toBe(false);
  expect(initialPageModules.some((pathname) => pathname.endsWith('/OnlineOrdersPage.jsx'))).toBe(false);
  await app.screenshot('online-dashboard-desktop');
  await captureMobileDashboard(app, browser, screen, 'online-dashboard-mobile');

  const incomingTask = main.getByTestId('dashboard-task-incoming_allocations_awaiting_receipt');
  await expect(incomingTask).toBeVisible();
  await expect(main.getByTestId('dashboard-task-outgoing_transfers_awaiting_dispatch')).toHaveCount(0);
  const allocation = incomingTask.getByRole('button', 'DA-E2E-70-001');
  await expect(allocation).toBeVisible();
  await allocation.tap();

  await expect.poll(() => browser.evaluate(() => performance.getEntriesByType('resource')
    .some((entry) => new URL(entry.name).pathname.endsWith('/OnlineOrdersPage.jsx')))).toBe(true);
  await expect(main.getByText('طلب رقم DA-E2E-70-001')).toBeVisible();
  await expect(main.getByText('Fulfillment Test Bowl')).toBeVisible();

  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'لوحة الأونلاين').tap();
  await expect(main.getByRole('heading', 'لوحة الأونلاين', { level: 1 })).toBeVisible();
  await main.getByTestId('dashboard-metric-today_online_sales').tap();
  await expect(main.getByRole('heading', 'تقارير المبيعات والخزينة', { level: 1 })).toBeVisible();
  await expect(main.getByRole('tab', 'المبيعات')).toHaveAttribute('aria-selected', 'true');
  const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(new Date());
  await expect(main.getByLabel('من تاريخ')).toHaveValue(businessDate);
  await expect(main.getByLabel('إلى تاريخ')).toHaveValue(businessDate);
});
