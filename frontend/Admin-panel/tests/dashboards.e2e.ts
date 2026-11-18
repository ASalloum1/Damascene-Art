import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('admin dashboard opens the settlement shortfall that needs review', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const admin = credentials.user('admin');
  await app.open('/');
  await main.getByLabel('البريد الإلكتروني').fill(admin.username);
  await main.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'دخول').tap();

  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const task = main.getByTestId('dashboard-task-settlements_with_shortfalls');
  await expect(task).toBeVisible();
  const settlement = task.getByRole('button', 'BS-0001');
  await expect(settlement).toBeVisible();
  await settlement.tap();

  await expect(main.getByRole('heading', 'متابعة تسويات الفروع', { level: 1 })).toBeVisible();
  const selectedSettlement = main.getByRole('article').filter({ hasText: 'BS-0001' });
  await expect(selectedSettlement).toContainText('فرق قيد التحقق');
  await expect(selectedSettlement).toContainText('المبلغ الذي لن يصل');
});
