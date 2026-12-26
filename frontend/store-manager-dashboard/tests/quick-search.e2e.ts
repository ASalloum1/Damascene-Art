import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #404: the quick search opens pages and records from anywhere, and only what the role already has.
const searchOf = (screen) => screen.getByTestId('quick-search');
const fieldOf = (screen) => searchOf(screen).getByRole('combobox', 'بحث سريع');

async function openHome(app, screen) {
  await app.open('/store/');
  await expect(screen.getByRole('main').getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });
}

test('a branch manager finds a fulfillment task by its order number and opens it', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await openHome(app, screen);
  await browser.keyboard.press('Control+K');
  await fieldOf(screen).fill('DA-E2E-70-001');
  const task = searchOf(screen).getByTestId(/^quick-result-task-/);
  await expect(task).toHaveCount(1);
  await expect(task).toContainText('Fulfillment Test Bowl');
  await fieldOf(screen).press('Enter');

  await expect(browser).toHaveURL(/\/store\/fulfillment-tasks/);
  await expect(screen.getByRole('main').getByRole('article').filter({ hasText: 'DA-E2E-70-001' })).toContainText('Fulfillment Test Bowl');
});

test('a branch manager\'s search asks only for the lists of the shop and names no customer', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const asked: string[] = [];
  const lists = /\/api\/(admin|online-manager|store-manager)\//;
  await openHome(app, screen);
  await browser.route(lists, async (route) => {
    asked.push(new URL(route.request.url).pathname);
    await route.continue();
  });
  await screen.getByTestId('quick-search-open').tap();
  await fieldOf(screen).fill('customer1@example.com');
  await expect(searchOf(screen)).toContainText('لا نتائج لـ');
  await expect(searchOf(screen).getByTestId(/^quick-result-/)).toHaveCount(0);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.filter((path) => !path.startsWith('/api/store-manager/'))).toEqual([]);
  await browser.unroute(lists);
});

test('the online manager finds an order by its number, and a list that fails says which', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await openHome(app, screen);
  const orders = /\/api\/online-manager\/orders(\?|$)/;
  await browser.route(orders, (route) => route.fulfill({ status: 500, json: { message: 'SQLSTATE' } }));
  await browser.keyboard.press('Control+K');
  await fieldOf(screen).fill('DA-E2E-70-001');
  const failure = searchOf(screen).getByRole('alert');
  await expect(failure).toContainText('تعذّر البحث في الطلبات');
  await expect(searchOf(screen)).not.toContainText('SQLSTATE');

  await browser.unroute(orders);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(searchOf(screen).getByTestId(/^quick-result-order-/)).toHaveCount(1);
  await fieldOf(screen).press('Enter');
  await expect(screen.getByRole('main').getByRole('region', 'معالجة السجل').getByRole('heading', 'DA-E2E-70-001', { level: 2 })).toBeVisible();
});
