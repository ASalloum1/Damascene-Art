import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function signIn(app, screen, account, expectedTitle) {
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(account.username);
  await main.getByLabel('كلمة المرور').fill(account.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', expectedTitle, { level: 1 })).toBeVisible({ timeout: 15_000 });
}

test('branch dashboard keeps branch tasks scoped and opens the selected allocation detail', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await signIn(app, screen, credentials.user('manager'), 'لوحة الفرع');

  const dashboardTask = main.getByTestId('dashboard-task-order_allocations_awaiting_handoff');
  await expect(dashboardTask).toBeVisible();
  await expect(main.getByTestId('dashboard-task-incoming_allocations_awaiting_receipt')).toHaveCount(0);
  const allocation = dashboardTask.getByRole('button', 'DA-E2E-70-001');
  await expect(allocation).toBeVisible();
  await allocation.tap();

  await expect(main.getByRole('heading', 'تجهيز طلبات الأونلاين', { level: 1 })).toBeVisible();
  const selectedTask = main.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await expect(selectedTask).toContainText('Fulfillment Test Bowl');
});

test('online dashboard opens its incoming allocation and omits branch-only dispatch tasks', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await signIn(app, screen, credentials.user('online'), 'لوحة الأونلاين');

  const incomingTask = main.getByTestId('dashboard-task-incoming_allocations_awaiting_receipt');
  await expect(incomingTask).toBeVisible();
  await expect(main.getByTestId('dashboard-task-outgoing_transfers_awaiting_dispatch')).toHaveCount(0);
  const allocation = incomingTask.getByRole('button', 'DA-E2E-70-001');
  await expect(allocation).toBeVisible();
  await allocation.tap();

  await expect(main.getByText('طلب رقم DA-E2E-70-001')).toBeVisible();
  await expect(main.getByText('Fulfillment Test Bowl')).toBeVisible();
});
