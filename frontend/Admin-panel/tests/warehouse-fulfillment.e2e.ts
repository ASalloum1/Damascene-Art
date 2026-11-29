import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('an admin hands off only the warehouse allocation for an online order', async ({ app, screen, browser }) => {
  const admin = credentials.user('admin');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await main.getByLabel('البريد الإلكتروني').fill(admin.username);
  await main.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });

  await screen.getByRole('navigation').getByRole('button', 'تجهيز حصص المستودع').tap();
  await expect(main.getByRole('heading', 'تجهيز حصص المستودع', { level: 1 })).toBeVisible();
  const task = main.getByRole('article').filter({ hasText: 'DA-E2E-70-001' });
  await expect(task).toContainText('Fulfillment Test Bowl');
  await expect(task).toContainText('المتجر الإلكتروني');
  await expect(main.getByText('customer1@example.com')).toHaveCount(0);
  await expect(main.getByText('Damascene Art Downtown')).toHaveCount(0);

  await task.getByRole('button', 'تسجيل التسليم إلى الأونلاين').tap();
  await expect(task.getByText('بالطريق إلى الأونلاين')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
});
