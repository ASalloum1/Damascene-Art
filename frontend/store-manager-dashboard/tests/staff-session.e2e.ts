import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('store manager session survives reload and ends on logout', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('button', 'تسجيل الخروج')).toBeVisible({ timeout: 10_000 });
  const [themes] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/themes'),
    screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'مشهد تسويقي').tap(),
  ]);
  expect(themes.status).toBe(200);
  expect((await browser.cookies()).some((cookie) => cookie.name === 'damascene_staff_session' && cookie.httpOnly)).toBe(true);
  await browser.reload();
  await expect(screen.getByRole('button', 'تسجيل الخروج')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
});

test('online manager opens the online dashboard with a staff session', async ({ app, screen }) => {
  const online = credentials.user('online');
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(online.username);
  await screen.getByLabel('كلمة المرور').fill(online.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('heading', 'لوحة الأونلاين')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
});
