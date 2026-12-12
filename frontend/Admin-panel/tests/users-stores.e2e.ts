import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Seeded by backend/database/seeders: customer2 is Omar Khaled, and both
// seeded stores start active.
const SEED = {
  customerEmail: 'customer2@example.com',
  onlineManagerEmail: 'online.manager@example.com',
  store: 'Damascene Art Coast',
};

async function expectRtlViewport(browser, width) {
  const viewport = await browser.evaluate(() => ({
    direction: document.documentElement.dir,
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));

  expect(viewport.direction).toBe('rtl');
  expect(viewport.width).toBe(width);
  expect(viewport.documentWidth).toBeLessThanOrEqual(width);
}

test('an admin lists and creates users, then changes a store status', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const email = `e2e-user-${stamp}@example.com`;
  const main = screen.getByRole('main');
  const nav = screen.getByRole('navigation');

  await browser.setViewport({ width: 1440, height: 900 });
  // Restore the admin session saved by the test setup.
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expectRtlViewport(browser, 1440);

  // Users list: GET /api/admin/users.
  await nav.getByRole('button', 'إدارة المستخدمين').tap();
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible();
  await expect(main.getByText(SEED.customerEmail)).toBeVisible({ timeout: 10_000 });

  // Create: POST /api/admin/users, then the list reloads.
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const userDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await userDialog.getByLabel('الاسم الأول').fill('Hala');
  await userDialog.getByLabel('اسم العائلة').fill(`Tester ${stamp}`);
  await userDialog.getByLabel('البريد الإلكتروني').fill(email);
  await userDialog.getByLabel('كلمة المرور').fill('password123');
  await userDialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  await userDialog.getByLabel('الدور').selectOption('عميل');
  await userDialog.getByRole('button', 'إنشاء المستخدم').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  const newUserRow = main.getByRole('row').filter({ hasText: email });
  await expect(newUserRow).toBeVisible({ timeout: 10_000 });
  await expect(newUserRow).toContainText('عميل');
  await expect(newUserRow).toContainText('نشط');

  await browser.setViewport({ width: 390, height: 844 });
  const onlineManagerRow = main.getByRole('row').filter({ hasText: SEED.onlineManagerEmail });
  await expect(onlineManagerRow).toBeVisible({ timeout: 10_000 });
  await expect(onlineManagerRow).toContainText('مدير المتجر الإلكتروني');
  await expect(onlineManagerRow).toContainText('المتجر الإلكتروني');

  // The seeded online manager owns the one online-store assignment. A second
  // unique account must be rejected without replacing that existing manager.
  const attemptedOnlineManagerEmail = `e2e-online-manager-${stamp}@example.com`;
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const onlineManagerDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await onlineManagerDialog.getByLabel('الاسم الأول').fill('Samar');
  await onlineManagerDialog.getByLabel('اسم العائلة').fill(`Online ${stamp}`);
  await onlineManagerDialog.getByLabel('البريد الإلكتروني').fill(attemptedOnlineManagerEmail);
  await onlineManagerDialog.getByLabel('كلمة المرور').fill('password123');
  await onlineManagerDialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  await onlineManagerDialog.getByLabel('الدور').selectOption('مدير أونلاين');
  await expect(onlineManagerDialog.getByText('سيُربط هذا الحساب تلقائياً بالمتجر الإلكتروني.')).toBeVisible();
  await expectRtlViewport(browser, 390);
  const duplicateManagerResponse = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await onlineManagerDialog.getByRole('button', 'إنشاء المستخدم').tap();
  expect((await duplicateManagerResponse).status).toBe(422);
  await expect(screen.getByRole('alert').filter({ hasText: 'تعذّرت إضافة المستخدم' }))
    .toContainText('تعذّرت إضافة المستخدم');
  await expect(onlineManagerDialog).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: attemptedOnlineManagerEmail })).toHaveCount(0);
  await expect(onlineManagerRow).toContainText('مدير المتجر الإلكتروني');
  await onlineManagerDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  await browser.setViewport({ width: 1440, height: 900 });
  // Stores list: GET /api/admin/stores.
  await nav.getByRole('button', 'إدارة المتاجر').tap();
  const storeCard = main.getByRole('article', SEED.store);
  await expect(storeCard.getByRole('heading', SEED.store)).toBeVisible({ timeout: 10_000 });
  await expect(storeCard.getByText('نشط')).toBeVisible();

  // Disable: POST /api/admin/stores/{store}/status.
  await storeCard.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعطيل المتجر').tap();
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });

  // Enable it again so later tests see the seeded state.
  await storeCard.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تفعيل المتجر').tap();
  await screen.getByRole('dialog', 'تفعيل المتجر').getByRole('button', 'تفعيل').tap();
  await expect(storeCard.getByText('نشط')).toBeVisible({ timeout: 10_000 });
});

// #243: «بدون متجر» and a cleared phone are saved, and the old value does not come back on reload.
test('an admin clears a store phone, then a manager phone and store, and both stay cleared after a reload', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const email = `e2e-clearing-manager-${stamp}@example.com`;
  const storeName = `E2E Clearing Branch ${stamp}`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });

  // This test's own manager and store, so the seeded managers keep theirs.
  await browser.evaluate(async ([managerEmail, branchName]) => {
    const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const send = async (url, body) => {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${url} ${response.status}`);
      return (await response.json()).data;
    };
    const { user } = await send('/api/admin/users', {
      first_name: 'Clearing',
      last_name: 'Manager',
      email: managerEmail,
      phone: '0944111222',
      password: 'password123',
      password_confirmation: 'password123',
      role: 'store-manager',
      status: 'active',
    });
    await send('/api/admin/stores', { name: branchName, manager_id: user.store_manager_id, phone: '0113334444', status: 'active' });
  }, [email, storeName]);

  // The store's phone, cleared while the store still has its manager (the form requires one).
  await app.open('/stores');
  const storeCard = main.getByRole('article', storeName);
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await storeCard.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل البيانات').tap();
  const storeDialog = screen.getByRole('dialog', `تعديل بيانات "${storeName}"`);
  await expect(storeDialog.getByLabel('رقم الهاتف')).toHaveValue('0113334444');
  await storeDialog.getByLabel('رقم الهاتف').fill('');
  await storeDialog.getByRole('button', 'حفظ التغييرات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await app.open('/stores');
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await storeCard.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل البيانات').tap();
  await expect.soft(storeDialog.getByLabel('رقم الهاتف')).toHaveValue('');
  await storeDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // The manager's phone and «بدون متجر».
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const userRow = main.getByRole('row').filter({ hasText: email });
  await expect(userRow).toContainText(storeName, { timeout: 10_000 });
  await userRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل').tap();
  const userDialog = screen.getByRole('dialog', 'تعديل بيانات المستخدم');
  await expect(userDialog.getByLabel('رقم الهاتف')).toHaveValue('0944111222');
  await userDialog.getByLabel('رقم الهاتف').fill('');
  await userDialog.getByLabel('المتجر').selectOption('بدون متجر');
  await userDialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(userRow).toBeVisible({ timeout: 10_000 });
  await expect.soft(userRow).not.toContainText(storeName);
  await userRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل').tap();
  await expect.soft(userDialog.getByLabel('رقم الهاتف')).toHaveValue('');
  await expect.soft(userDialog.getByLabel('المتجر')).toHaveValue('');
  await userDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // The store lost its manager.
  await app.open('/stores');
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText('المدير: —');

  // Owner decision 16.10: the store waits without a manager until one is assigned from the users page,
  // and that assignment works: a new store manager created there with this store.
  const nextEmail = `e2e-next-manager-${stamp}@example.com`;
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const nextDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await nextDialog.getByLabel('الاسم الأول').fill('Next');
  await nextDialog.getByLabel('اسم العائلة').fill(`Manager ${stamp}`);
  await nextDialog.getByLabel('البريد الإلكتروني').fill(nextEmail);
  await nextDialog.getByLabel('كلمة المرور').fill('password123');
  await nextDialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  await nextDialog.getByLabel('الدور').selectOption('مدير متجر');
  await nextDialog.getByLabel('المتجر').selectOption(storeName);
  const [created] = await Promise.all([
    browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/),
    nextDialog.getByRole('button', 'إنشاء المستخدم').tap(),
  ]);
  expect(created.status).toBe(201);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await app.open('/users');
  const nextRow = main.getByRole('row').filter({ hasText: nextEmail });
  await expect(nextRow).toContainText(storeName, { timeout: 10_000 });
  await expect(userRow).not.toContainText(storeName);
  await app.open('/stores');
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText(`المدير: Next Manager ${stamp}`);

  // Disable the store so later tests see only the seeded active locations.
  await storeCard.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعطيل المتجر').tap();
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
});
