import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('admin standalone staff session survives reload and ends on logout', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  await app.open('/');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('heading', 'لوحة الإدارة')).toBeVisible({ timeout: 10_000 });
  expect((await browser.cookies()).some((cookie) => cookie.name === 'damascene_staff_session' && cookie.httpOnly)).toBe(true);
  await browser.reload();
  await expect(screen.getByRole('heading', 'لوحة الإدارة')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await browser.reload();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
});

test('a staff member without admin access keeps their session on 403', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  expect((await browser.cookies()).some((cookie) => cookie.name === 'damascene_staff_session' && cookie.httpOnly)).toBe(true);
  await browser.reload();
  await expect(screen.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
});
