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
  await expect(screen.getByRole('alert')).toContainText('لوحة دورك غير متاحة حالياً.', { timeout: 10_000 });
  await expect(screen.getByText(/تم تسجيل الدخول باسم/)).toBeVisible();
  expect(new URL(await browser.url()).pathname).toBe('/staff/login');

  const authStatuses = await browser.evaluate(async () => {
    const [identity, adminProfile] = await Promise.all([
      fetch('/api/staff/me', { credentials: 'include' }),
      fetch('/api/admin/profile', { credentials: 'include' }),
    ]);
    return { identity: identity.status, adminProfile: adminProfile.status };
  });
  expect(authStatuses).toEqual({ identity: 200, adminProfile: 403 });

  await app.open('/');
  await expect(screen.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  expect((await browser.cookies()).some((cookie) => cookie.name === 'damascene_staff_session' && cookie.httpOnly)).toBe(true);
  await browser.reload();
  await expect(screen.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  await browser.evaluate(async () => {
    const xsrf = document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length);
    if (!xsrf) throw new Error('Staff CSRF cookie is unavailable.');
    const response = await fetch('/api/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent(xsrf) } });
    if (!response.ok) throw new Error(`Staff fixture logout failed (${response.status}).`);
  });
});

test('an admin replies to a review using the staff session', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await screen.getByRole('navigation').getByRole('button').filter({ hasText: 'إدارة التقييمات' }).tap();
  const review = screen.getByRole('article').filter({ hasText: 'Very nice customer support.' });
  await review.getByRole('button', 'رد بالبريد').tap();
  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel('نص الرد').fill('شكراً جزيلاً على تقييمك الكريم');
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/admin/reviews/*/*/reply'),
    dialog.getByRole('button', 'إرسال الرد').tap(),
  ]);
  expect(response.status).toBe(200);
  await expect(screen.getByText('تم إرسال الرد إلى العميل')).toBeVisible();
});
