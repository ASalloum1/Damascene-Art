import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { asksBeforeUnload, discardTyped } from '../../tests/support/unsavedText.mjs';

// Seeded by backend/database/seeders/UserRoleSeeder.php and
// E2EOnlineManagerSeeder.php. The isolated runner gives this file its own
// stack, and the password change runs last, so no other test signs in with
// the online manager's old password afterwards.
const NEW_PASSWORD = 'NewPassword456';

async function signIn(app, screen, email: string, password: string) {
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('البريد الإلكتروني').fill(email);
  await screen.getByLabel('كلمة المرور').fill(password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('button', 'قائمة الحساب')).toBeVisible({ timeout: 10_000 });
}

async function openProfile(screen) {
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('link', 'الملف الشخصي').tap();
}

test('a branch manager sees and edits their own profile', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const main = screen.getByRole('main');
  await signIn(app, screen, manager.username, manager.password);
  await openProfile(screen);

  await expect(main.getByRole('heading', 'Store Manager One', { level: 2 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('مدير متجر')).toBeVisible();
  await expect(browser.locator('[data-page-body]').getByText('Damascene Art Downtown')).toBeVisible();
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveValue(manager.username);
  await expect(main.getByLabel('رقم الهاتف')).toHaveValue('0999000002');
  // #404: what a new password ends is said before the press, the paired phones of the till too.
  await expect(main.getByText('وتنفصل الهواتف المقترنة بصندوق البيع، ويلزم ربطها من جديد.', { exact: false })).toBeVisible();

  let restored: number | null = null;
  try {
    await main.getByLabel('العنوان').fill('Damascus, Old City');
    await main.getByLabel('اسم العائلة').fill('Manager Renamed');
    await main.getByRole('button', 'حفظ التعديلات').tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'تم حفظ المعلومات الشخصية' })).toBeVisible({ timeout: 10_000 });
    // The header names the manager by the saved name at once, not after a reload.
    const account = screen.getByRole('banner').getByRole('button', 'قائمة الحساب');
    await expect(account.getByText('Store Manager Renamed', { exact: true })).toBeVisible();

    await browser.reload();
    await expect(main.getByLabel('العنوان')).toHaveValue('Damascus, Old City', { timeout: 10_000 });
  } finally {
    // The seeded name goes back for the other tests, even when a step above failed.
    restored = await browser.evaluate(async () => {
      await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
      const cookie = document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='));
      if (!cookie) return null;
      const response = await fetch('/api/store-manager/profile', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-XSRF-TOKEN': decodeURIComponent(cookie.slice('XSRF-STAFF='.length)),
        },
        body: JSON.stringify({ last_name: 'Manager One' }),
      });
      return response.status;
    });
  }
  expect(restored).toBe(200);
});

test('#179 the browser asks before a reload drops typed text, and staying keeps it', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const main = screen.getByRole('main');
  await signIn(app, screen, manager.username, manager.password);
  await openProfile(screen);
  const address = main.getByLabel('العنوان');
  await expect(main.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const saved = await address.inputValue();
  await address.tap();
  await address.fill('Typed and not saved');

  const asked: string[] = [];
  const off = await browser.onDialog(async (dialog) => {
    asked.push(dialog.type);
    await dialog.dismiss();
  });
  // From inside the page: the runner's own reload would wait for a page that never loads.
  await browser.evaluate(() => { setTimeout(() => window.location.reload()); });
  await expect.poll(() => asked).toEqual(['beforeunload']);
  await off();
  await expect(address).toHaveValue('Typed and not saved');

  await address.fill(saved);
  await expect.poll(() => asksBeforeUnload(browser)).toBe(false);
  await browser.reload();
  await expect(address).toHaveValue(saved, { timeout: 10_000 });

  // Signing out reloads the page too: after the app's own question the browser must not ask again.
  await address.fill('Typed and not saved');
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
});

test('an online manager sees their store and role, then changes their password', async ({ app, screen }) => {
  const online = credentials.user('online');
  const main = screen.getByRole('main');
  await signIn(app, screen, online.username, online.password);
  await openProfile(screen);

  await expect(main.getByRole('heading', 'Online Manager', { level: 2 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('مدير متجر إلكتروني')).toBeVisible();
  await expect(main.getByText('المتجر الإلكتروني')).toBeVisible();
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveValue(online.username);

  await main.getByLabel('كلمة المرور الحالية').fill('not-the-password');
  await main.getByLabel('كلمة المرور الجديدة').fill(NEW_PASSWORD);
  await main.getByLabel('تأكيد كلمة المرور').fill(NEW_PASSWORD);
  await main.getByRole('button', 'تحديث كلمة المرور').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'كلمة المرور الحالية غير صحيحة' })).toBeVisible({ timeout: 10_000 });

  await main.getByLabel('كلمة المرور الحالية').fill(online.password);
  await main.getByRole('button', 'تحديث كلمة المرور').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });

  await signIn(app, screen, online.username, NEW_PASSWORD);
});
