import { test } from '@e2e-dev/web';
import { afterEach, credentials, expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { asksBeforeUnload } from '../../tests/support/unsavedText.mjs';

// A password change revokes every session of that account (#91), so this test
// works on an admin it creates itself and never touches the seeded admin's
// saved session.
const INITIAL_PASSWORD = 'password123';
const NEW_PASSWORD = 'NewPassword456';
// backend/app/Services/customers/ProfilePhotoService.php: MAX_KILOBYTES.
const MAX_PHOTO_BYTES = laravelMaxBytes(5120);
const PHOTO = 'tests/fixtures/gallery-landscape.png';

afterEach(removeRealSizePhotos);

async function signIn(app, screen, email: string, password: string) {
  await app.open('/');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('البريد الإلكتروني').fill(email);
  await screen.getByLabel('كلمة المرور').fill(password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('heading', 'الرئيسية', { level: 1 })).toBeVisible({ timeout: 10_000 });
}

async function signOut(screen) {
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
}

/** The seeded admin creates an account for this test alone through the real API, and that account signs in and opens its profile. */
async function ownAccount({ app, browser, screen }) {
  const email = `e2e-profile-admin-${Date.now()}@example.com`;
  const admin = credentials.user('admin');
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
  await openProfile(screen);
  return email;
}

async function openProfile(screen) {
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('link', 'الملف الشخصي').tap();
}

test('an admin edits their own profile and changes their password', async ({ app, browser, screen }) => {
  const email = await ownAccount({ app, browser, screen });
  const main = screen.getByRole('main');

  // The page shows the signed-in account, not placeholder data.
  await expect(main.getByRole('heading', 'Rana Profile')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('Rana');
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveValue(email);

  // #179: a reload or a closed tab asks only while typed text would be lost.
  expect(await asksBeforeUnload(browser)).toBe(false);
  await main.getByLabel('اسم العائلة').fill('Saved');
  await expect.poll(() => asksBeforeUnload(browser), { message: 'typed text asks' }).toBe(true);
  await main.getByLabel('اسم العائلة').fill('Profile');
  await expect.poll(() => asksBeforeUnload(browser), { message: 'the text put back does not ask' }).toBe(false);
  // #404: what was typed can be taken back at once, and a new email says what it changes before it is saved.
  await main.getByLabel('البريد الإلكتروني').fill('new@example.com');
  await expect(main.getByText('بعد الحفظ تسجّل الدخول بهذا البريد الجديد.')).toBeVisible();
  await main.getByRole('button', 'تراجع عن التعديلات').tap();
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveValue(email);
  await expect(main.getByText('تسجّل الدخول بهذا البريد.')).toBeVisible();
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

  // #404: an emptied phone stays empty. The page said so before, and the server kept the old number.
  await main.getByLabel('رقم الهاتف').fill('');
  await main.getByRole('button', 'حفظ التعديلات').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'تم حفظ المعلومات الشخصية' }).first()).toBeVisible({ timeout: 10_000 });
  await browser.reload();
  await expect(main.getByLabel('اسم العائلة')).toHaveValue('Saved', { timeout: 10_000 });
  await expect(main.getByLabel('رقم الهاتف')).toHaveValue('');

  // A wrong current password is refused and keeps the session.
  await main.getByLabel('كلمة المرور الحالية').fill('not-the-password');
  await main.getByLabel('كلمة المرور الجديدة').fill(NEW_PASSWORD);
  await main.getByLabel('تأكيد كلمة المرور').fill(NEW_PASSWORD);
  await main.getByRole('button', 'تحديث كلمة المرور').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'كلمة المرور الحالية غير صحيحة' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('heading', 'Rana Saved')).toBeVisible();

  // Changing it leaves the page, so a name that is typed and not saved is asked about first (#404).
  await main.getByLabel('كلمة المرور الحالية').fill(INITIAL_PASSWORD);
  await main.getByLabel('الاسم الأول').fill('Unsaved');
  await main.getByRole('button', 'تحديث كلمة المرور').tap();
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('Unsaved');
  await expect(main.getByLabel('كلمة المرور الحالية')).toHaveValue(INITIAL_PASSWORD);
  await main.getByRole('button', 'تراجع عن التعديلات').tap();

  // The right one changes it, ends every session and returns to sign-in.
  await main.getByRole('button', 'تحديث كلمة المرور').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });

  await signIn(app, screen, email, NEW_PASSWORD);
});

test('#404 an admin gives their account a photo, sees it on the account button and takes it away', async ({ app, browser, screen }) => {
  await ownAccount({ app, browser, screen });
  const main = screen.getByRole('main');
  const picker = main.getByLabel('إضافة صورة');
  // The photo has no name of its own, because the person's name stands beside it.
  const accountPhoto = () => browser.evaluate(() => {
    const photo = document.querySelector<HTMLImageElement>('[popovertarget="staff-account"] img');
    return Boolean(photo?.complete && photo.naturalWidth > 0);
  });
  await expect(main.getByRole('button', 'إضافة صورة')).toBeVisible({ timeout: 10_000 });
  expect(await accountPhoto()).toBe(false);

  // What the server would refuse is refused before it is sent, beside the button.
  await picker.setInputFiles(realSizePhoto(PHOTO, 'profile-too-large.png', MAX_PHOTO_BYTES + 1));
  await expect(main.getByRole('alert')).toContainText('لم تُقبل الصورة. اختر JPEG أو PNG أو WebP لا يتجاوز 5 MB.');
  expect(await accountPhoto()).toBe(false);

  const [uploaded] = await Promise.all([
    browser.waitForResponse('**/api/staff/profile/photo'),
    picker.setInputFiles(realSizePhoto(PHOTO, 'profile-largest.png', MAX_PHOTO_BYTES)),
  ]);
  expect(uploaded.status).toBe(200);
  await expect(main.getByRole('button', 'تغيير الصورة')).toBeVisible();
  await expect(main.getByRole('alert')).toHaveCount(0);
  await expect.poll(accountPhoto).toBe(true);
  // A saved name keeps the photo, and so does a reload.
  await main.getByLabel('اسم العائلة').fill('Photographed');
  await main.getByRole('button', 'حفظ التعديلات').tap();
  await expect(main.getByRole('heading', 'Rana Photographed')).toBeVisible({ timeout: 10_000 });
  expect(await accountPhoto()).toBe(true);
  await browser.reload();
  await expect(main.getByRole('button', 'إزالة الصورة')).toBeVisible({ timeout: 10_000 });
  await expect.poll(accountPhoto).toBe(true);

  // A name whose answer comes after a new photo was saved does not bring the old photo back.
  const photoAddress = () => browser.evaluate(() => document.querySelector<HTMLImageElement>('[popovertarget="staff-account"] img')?.src ?? '');
  const before = await photoAddress();
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await browser.route('**/api/admin/profile', async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  await main.getByLabel('اسم العائلة').fill('Between');
  await main.getByRole('button', 'حفظ التعديلات').tap();
  await main.getByLabel('تغيير الصورة').setInputFiles(PHOTO);
  await expect.poll(photoAddress, { timeout: 10_000 }).not.toBe(before);
  const after = await photoAddress();
  answer();
  await expect(main.getByRole('heading', 'Rana Between')).toBeVisible({ timeout: 10_000 });
  expect(await photoAddress()).toBe(after);
  await browser.unroute('**/api/admin/profile');

  await main.getByRole('button', 'إزالة الصورة').tap();
  await expect(main.getByRole('button', 'إضافة صورة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'إزالة الصورة')).toHaveCount(0);
  await expect.poll(accountPhoto).toBe(false);
});

test('#404 an admin sees where the account is open and signs out the other devices', async ({ app, browser, screen }) => {
  const email = await ownAccount({ app, browser, screen });
  const main = screen.getByRole('main');
  const devices = main.getByRole('list', 'الأجهزة').getByRole('listitem');
  await expect(devices).toHaveCount(1, { timeout: 10_000 });
  await expect(devices.first()).toContainText('هذا الجهاز');
  await expect(devices.first()).toContainText('Chrome');
  await expect(main.getByText('حسابك مفتوح على هذا الجهاز وحده.')).toBeVisible();

  // Without its cookies this browser is another device to the server, and the first session stays open there.
  await browser.clearCookies();
  await signIn(app, screen, email, INITIAL_PASSWORD);
  await openProfile(screen);
  await expect(devices).toHaveCount(2, { timeout: 10_000 });
  await expect(devices.first()).toContainText('هذا الجهاز');
  await expect(devices.nth(1)).toContainText('آخر استخدام: ');

  await main.getByRole('button', 'تسجيل الخروج من الأجهزة الأخرى').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تسجيل الخروج من جهاز واحد' })).toBeVisible({ timeout: 10_000 });
  await expect(devices).toHaveCount(1);
  await browser.reload();
  await expect(main.getByText('حسابك مفتوح على هذا الجهاز وحده.')).toBeVisible({ timeout: 10_000 });
  await expect(devices).toHaveCount(1);
});
