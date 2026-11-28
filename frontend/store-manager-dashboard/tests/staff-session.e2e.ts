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

test('avatar upload uses a staff cookie without a bearer token', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'الملف الشخصي').tap();
  await expect(screen.getByRole('button', 'تغيير الصورة')).toBeVisible();
  let authorization: string | undefined;
  let csrf: string | undefined;
  await browser.route('**/api/store-manager/profile/avatar', async (route) => {
    authorization = route.request.headers.authorization;
    csrf = route.request.headers['x-xsrf-token'];
    await route.fulfill({ status: 200, json: { data: {} } });
  });
  await browser.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    const transfer = new DataTransfer();
    transfer.items.add(new File(['image'], 'avatar.png', { type: 'image/png' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(screen.getByText('تم تحديث الصورة الشخصية')).toBeVisible();
  expect(authorization).toBeUndefined();
  expect(Boolean(csrf)).toBe(true);
});
