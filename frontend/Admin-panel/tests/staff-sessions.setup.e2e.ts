import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test.setup('save an admin session for business flows', { sessions: ['admin'] }, async ({ app, browser, screen, session }) => {
  const admin = credentials.user('admin');
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });

  const cookies = await browser.cookies();
  expect(cookies.find((cookie) => cookie.name === 'damascene_staff_session')?.httpOnly).toBe(true);
  expect(cookies.find((cookie) => cookie.name === 'XSRF-STAFF')?.httpOnly).toBe(false);
  await session.save('admin');
});
