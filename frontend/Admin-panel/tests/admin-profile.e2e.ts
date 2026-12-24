import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { asksBeforeUnload } from '../../tests/support/unsavedText.mjs';

// A password change revokes every session of that account (#91), so this test
// works on an admin it creates itself and never touches the seeded admin's
// saved session.
const INITIAL_PASSWORD = 'password123';
const NEW_PASSWORD = 'NewPassword456';

async function signIn(app, screen, email: string, password: string) {
  await app.open('/');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('البريد الإلكتروني').fill(email);
  await screen.getByLabel('كلمة المرور').fill(password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('banner').getByText('الرئيسية', { visible: true })).toBeVisible({ timeout: 10_000 });
}

async function signOut(screen) {
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
}

test('an admin edits their own profile and changes their password', async ({ app, browser, screen }) => {
  const email = `e2e-profile-admin-${Date.now()}@example.com`;
  const admin = credentials.user('admin');

  // The seeded admin creates the dedicated account through the real API.
  await signIn(app, screen, admin.username, admin.password);
  const created = await browser.evaluate(async (newEmail) => {
    const token = decodeURIComponent(document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const response = await fetch('/api/admin/users', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify({
        first_name: 'Rana',
        last_name: 'Profile',
        email: newEmail,
        password: 'password123',
        password_confirmation: 'password123',
        role: 'admin',
        status: 'active',
      }),
    });
    return response.status;
  }, email);
  expect(created).toBe(201);
  await signOut(screen);

  await signIn(app, screen, email, INITIAL_PASSWORD);
  const main = screen.getByRole('main');
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('link', 'الملف الشخصي').tap();

  // The page shows the signed-in account, not placeholder data.
  await expect(main.getByRole('heading', 'Rana Profile')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(email).first()).toBeVisible();
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('Rana');
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveValue(email);

  // #179: a reload or a closed tab asks only while typed text would be lost.
  expect(await asksBeforeUnload(browser)).toBe(false);
  await main.getByLabel('اسم العائلة').fill('Saved');
  await expect.poll(() => asksBeforeUnload(browser), { message: 'typed text asks' }).toBe(true);
  await main.getByLabel('اسم العائلة').fill('Profile');
  await expect.poll(() => asksBeforeUnload(browser), { message: 'the text put back does not ask' }).toBe(false);
  await main.getByLabel('اسم العائلة').fill('Saved');
  await main.getByLabel('رقم الهاتف').fill('0944000111');
  await main.getByRole('button', 'حفظ التعديلات').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'تم حفظ المعلومات الشخصية' })).toBeVisible({ timeout: 10_000 });
  // The header names the account by its saved name at once, not after a reload.
  await expect(screen.getByRole('button', 'قائمة الحساب').getByText('Rana Saved', { exact: true })).toBeVisible();
  await expect.poll(() => asksBeforeUnload(browser), { message: 'a saved form does not ask' }).toBe(false);

  await browser.reload();
  await expect(main.getByRole('heading', 'Rana Saved')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByLabel('اسم العائلة')).toHaveValue('Saved');
  await expect(main.getByLabel('رقم الهاتف')).toHaveValue('0944000111');

  // A wrong current password is refused and keeps the session.
  await main.getByLabel('كلمة المرور الحالية').fill('not-the-password');
  await main.getByLabel('كلمة المرور الجديدة').fill(NEW_PASSWORD);
  await main.getByLabel('تأكيد كلمة المرور').fill(NEW_PASSWORD);
  await main.getByRole('button', 'تحديث كلمة المرور').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'كلمة المرور الحالية غير صحيحة' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('heading', 'Rana Saved')).toBeVisible();

  // The right one changes it, ends every session and returns to sign-in.
  await main.getByLabel('كلمة المرور الحالية').fill(INITIAL_PASSWORD);
  await main.getByRole('button', 'تحديث كلمة المرور').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });

  await signIn(app, screen, email, NEW_PASSWORD);
});
