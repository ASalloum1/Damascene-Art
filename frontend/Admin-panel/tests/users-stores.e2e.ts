import { choosePreference } from './support/account.ts';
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
  await nav.getByRole('link', 'إدارة المستخدمين').tap();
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
  await nav.getByRole('link', 'إدارة المتاجر').tap();
  const storeCard = main.getByRole('article', SEED.store);
  await expect(storeCard.getByRole('heading', SEED.store)).toBeVisible({ timeout: 10_000 });
  await expect(storeCard.getByText('نشط')).toBeVisible();

  // Disable: POST /api/admin/stores/{store}/status, from the card's power button (#281 design A).
  await storeCard.getByRole('button', `تعطيل المتجر ${SEED.store}`).tap();
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });

  // Enable it again so later tests see the seeded state.
  await storeCard.getByRole('button', `تشغيل المتجر ${SEED.store}`).tap();
  await screen.getByRole('dialog', 'تشغيل المتجر').getByRole('button', 'تشغيل').tap();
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
  // Design A: the card itself opens the edit form.
  await storeCard.getByRole('button', `تعديل بيانات متجر ${storeName}`).tap();
  const storeDialog = screen.getByRole('dialog', `تعديل بيانات ${storeName}`);
  await expect(storeDialog.getByLabel('رقم الهاتف')).toHaveValue('0113334444');
  await storeDialog.getByLabel('رقم الهاتف').fill('');
  await storeDialog.getByRole('button', 'حفظ التغييرات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await app.open('/stores');
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await storeCard.getByRole('button', `تعديل بيانات متجر ${storeName}`).tap();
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
  await storeCard.getByRole('button', `تعطيل المتجر ${storeName}`).tap();
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
});

// Creates this test's own store manager and branch through the admin API, so the seeded ones keep theirs.
async function seedBranch(browser, { managerEmail, managerLastName, branchName, branch }) {
  return browser.evaluate(async ([email, lastName, name, fields]) => {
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
      first_name: 'Card',
      last_name: lastName,
      email,
      password: 'password123',
      password_confirmation: 'password123',
      role: 'store-manager',
      status: 'active',
    });
    const { store } = await send('/api/admin/stores', { ...fields, name, manager_id: user.store_manager_id, status: 'active' });
    return { storeId: store.id, storeManagerId: user.store_manager_id };
  }, [managerEmail, managerLastName, branchName, branch]);
}

async function tapCenterOf(screen, locator) {
  const box = await locator.boundingBox();
  await screen.tapAt({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

// #331: the whole card opens its branch's edit form (name, stats, revenue, empty space, keyboard);
// the power button only asks to confirm the status; cancel saves nothing; a save survives a reload.
test('an admin opens a branch edit form from any part of its card, cancels without saving, then saves', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const storeName = `E2E Card Branch ${stamp}`;
  const managerName = `Card Keeper ${stamp}`;
  const main = screen.getByRole('main');
  const saved = {
    description: 'Mosaic boxes and brass lamps',
    email: `card-${stamp}@example.com`,
    phone: '0115556666',
    address: 'Bab Touma, Damascus',
  };

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const { storeManagerId } = await seedBranch(browser, {
    managerEmail: `e2e-card-manager-${stamp}@example.com`,
    managerLastName: `Keeper ${stamp}`,
    branchName: storeName,
    branch: saved,
  });

  const writes = [];
  await browser.route('**/api/admin/stores/**', async (route) => {
    if (route.request.method !== 'GET') writes.push(`${route.request.method} ${route.request.url}`);
    await route.continue();
  });

  await app.open('/stores');
  const storeCard = main.getByRole('article', storeName);
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText(`المدير: ${managerName}`);
  await expect(storeCard).toContainText('نشط');
  for (const label of ['المنتجات', 'الطلبات', 'الموظفون', 'إيرادات الشهر:']) {
    await expect(storeCard.getByText(label)).toBeVisible();
  }
  await expect(storeCard).toContainText(/إيرادات الشهر:\s*\$0(?![\d.,])/);

  const editDialog = screen.getByRole('dialog', `تعديل بيانات ${storeName}`);
  const expectSavedValues = async (values) => {
    await expect(editDialog.getByLabel('اسم المتجر')).toHaveValue(storeName);
    await expect(editDialog.getByLabel('وصف المتجر')).toHaveValue(values.description);
    await expect(editDialog.getByLabel('مدير المتجر')).toHaveValue(String(storeManagerId));
    await expect(editDialog.getByLabel('الحالة')).toHaveValue('active');
    await expect(editDialog.getByLabel('البريد الإلكتروني')).toHaveValue(values.email);
    await expect(editDialog.getByLabel('رقم الهاتف')).toHaveValue(values.phone);
    await expect(editDialog.getByLabel('العنوان الجغرافي')).toHaveValue(values.address);
  };
  const box = await storeCard.boundingBox();
  const areas = [
    ['the name', () => tapCenterOf(screen, storeCard.getByRole('heading', storeName))],
    ['the stats', () => tapCenterOf(screen, storeCard.getByText('الطلبات'))],
    ['the revenue', () => tapCenterOf(screen, storeCard.getByText('إيرادات الشهر:'))],
    // The card's bottom padding, below the revenue row.
    ['empty space', () => screen.tapAt({ x: box.x + box.width / 2, y: box.y + box.height - 8 })],
  ];
  for (const [, open] of areas) {
    await open();
    await expect(editDialog).toBeVisible();
    await expectSavedValues(saved);
    await editDialog.getByLabel('رقم الهاتف').fill('0990000000');
    await editDialog.getByRole('button', 'إلغاء').tap();
    await expect(screen.getByRole('dialog')).toHaveCount(0);
  }
  expect(writes).toEqual([]);

  // The power button opens one confirmation and no edit form; cancelling it sends nothing.
  await storeCard.getByRole('button', `تعطيل المتجر ${storeName}`).tap();
  await expect(screen.getByRole('dialog')).toHaveCount(1);
  const confirm = screen.getByRole('dialog', 'تعطيل المتجر');
  await expect(confirm).toContainText(storeName);
  await confirm.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect(writes).toEqual([]);
  await expect(storeCard).toContainText('نشط');

  // Keyboard: the card's edit control takes focus and Enter opens the same form.
  const editControl = storeCard.getByRole('button', `تعديل بيانات متجر ${storeName}`);
  await editControl.focus();
  await editControl.press('Enter');
  await expect(editDialog).toBeVisible();
  await expectSavedValues(saved);

  const edited = {
    description: 'Brass lamps only',
    email: `card-edited-${stamp}@example.com`,
    phone: '0117778888',
    address: 'Straight Street, Damascus',
  };
  await editDialog.getByLabel('وصف المتجر').fill(edited.description);
  await editDialog.getByLabel('البريد الإلكتروني').fill(edited.email);
  await editDialog.getByLabel('رقم الهاتف').fill(edited.phone);
  await editDialog.getByLabel('العنوان الجغرافي').fill(edited.address);
  const [update] = await Promise.all([
    browser.waitForResponse(/\/api\/admin\/stores\/\d+$/),
    editDialog.getByRole('button', 'حفظ التغييرات').tap(),
  ]);
  expect(update.status).toBe(200);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatch(/^PUT /);

  await app.open('/stores');
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await tapCenterOf(screen, storeCard.getByRole('heading', storeName));
  await expectSavedValues(edited);
  await editDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute('**/api/admin/stores/**');

  // Disable the branch so later tests see only the seeded active locations.
  await storeCard.getByRole('button', `تعطيل المتجر ${storeName}`).tap();
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
});

// #334: the power button's status requests to /api/admin/stores/{id}/status, as `POST <url> <body>`.
async function countStatusRequests(browser) {
  const requests = [];
  await browser.route('**/api/admin/stores/*/status', async (route) => {
    if (route.request.method === 'POST') requests.push(`${route.request.url} ${route.request.postData}`);
    await route.continue();
  });
  return requests;
}

// Two clicks in one task, before the page can re-render: the fastest repeated press a person can make.
async function clickTwiceAtOnce(browser, buttonName) {
  await browser.evaluate((name) => {
    const button = [...document.querySelectorAll('[role="dialog"] button')].find((item) => item.textContent.trim() === name);
    if (!button) throw new Error(`no dialog button ${name}`);
    button.click();
    button.click();
  }, buttonName);
}

// #334: cancel, close and Escape send nothing; each confirm sends one request for the right branch,
// even on repeated clicks; the badge and the next action follow, and stay after a reload.
test('an admin disables and re-enables a branch from its power button, once per confirm', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const storeName = `E2E Power Branch ${stamp}`;
  const otherName = `E2E Power Neighbour ${stamp}`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const { storeId } = await seedBranch(browser, {
    managerEmail: `e2e-power-manager-${stamp}@example.com`,
    managerLastName: `Power ${stamp}`,
    branchName: storeName,
    branch: { description: 'Inlaid boxes', phone: '0112223333' },
  });
  await seedBranch(browser, {
    managerEmail: `e2e-power-neighbour-${stamp}@example.com`,
    managerLastName: `Neighbour ${stamp}`,
    branchName: otherName,
    branch: {},
  });
  const requests = await countStatusRequests(browser);
  const statusUrl = new RegExp(`/api/admin/stores/${storeId}/status `);

  await app.open('/stores');
  const storeCard = main.getByRole('article', storeName);
  const otherCard = main.getByRole('article', otherName);
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText('نشط');
  const disableButton = storeCard.getByRole('button', `تعطيل المتجر ${storeName}`);
  const powerBox = await disableButton.boundingBox();
  expect([Math.round(powerBox.width), Math.round(powerBox.height)]).toEqual([32, 32]);

  const editDialog = screen.getByRole('dialog', `تعديل بيانات ${storeName}`);
  const disableDialog = screen.getByRole('dialog', 'تعطيل المتجر');
  const expectOnlyConfirm = async (confirm) => {
    await expect(screen.getByRole('dialog')).toHaveCount(1);
    await expect(confirm).toContainText(storeName);
    await expect(editDialog).toHaveCount(0);
  };

  // Cancel, the X and Escape each close the confirmation without a request.
  await disableButton.tap();
  await expectOnlyConfirm(disableDialog);
  await disableDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await disableButton.tap();
  await expectOnlyConfirm(disableDialog);
  await disableDialog.getByRole('button', 'إغلاق').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // Keyboard: Tab from the card's edit control reaches the power button with a visible focus ring.
  await storeCard.getByRole('button', `تعديل بيانات متجر ${storeName}`).focus();
  await browser.keyboard.press('Tab');
  const focused = await browser.evaluate(() => {
    const element = document.activeElement;
    const style = getComputedStyle(element);
    return { name: element.getAttribute('aria-label'), outline: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(focused.name).toBe(`تعطيل المتجر ${storeName}`);
  expect(focused.outline).not.toBe('none');
  expect(focused.width).toBeGreaterThan(0);
  await browser.keyboard.press('Enter');
  await expectOnlyConfirm(disableDialog);
  await browser.keyboard.press('Escape');
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect(requests).toEqual([]);
  await expect(storeCard).toContainText('نشط');

  // Disable: two clicks on «تعطيل» still send one request, for this branch only.
  await disableButton.tap();
  await expectOnlyConfirm(disableDialog);
  await Promise.all([
    browser.waitForResponse(/\/api\/admin\/stores\/\d+\/status$/),
    clickTwiceAtOnce(browser, 'تعطيل'),
  ]);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
  const enableButton = storeCard.getByRole('button', `تشغيل المتجر ${storeName}`);
  await expect(enableButton).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatch(statusUrl);
  expect(JSON.parse(requests[0].split(' ').slice(1).join(' '))).toEqual({ status: 'disabled' });
  await expect(otherCard).toContainText('نشط');

  await app.open('/stores');
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 15_000 });
  await expect(enableButton).toBeVisible();

  // Re-enable through «تشغيل المتجر»: again one request, and the result survives a reload.
  await enableButton.tap();
  const enableDialog = screen.getByRole('dialog', 'تشغيل المتجر');
  await expectOnlyConfirm(enableDialog);
  await Promise.all([
    browser.waitForResponse(/\/api\/admin\/stores\/\d+\/status$/),
    clickTwiceAtOnce(browser, 'تشغيل'),
  ]);
  await expect(storeCard.getByRole('button', `تعطيل المتجر ${storeName}`)).toBeVisible({ timeout: 10_000 });
  expect(requests).toHaveLength(2);
  expect(requests[1]).toMatch(statusUrl);
  expect(JSON.parse(requests[1].split(' ').slice(1).join(' '))).toEqual({ status: 'active' });

  await app.open('/stores');
  await expect(storeCard.getByRole('button', `تعطيل المتجر ${storeName}`)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText('نشط');
  await expect(otherCard).toContainText('نشط');
  expect(requests).toHaveLength(2);
  await browser.unroute('**/api/admin/stores/*/status');

  // Leave only the seeded branches active for later tests.
  for (const name of [storeName, otherName]) {
    await main.getByRole('article', name).getByRole('button', `تعطيل المتجر ${name}`).tap();
    await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
    await expect(main.getByRole('article', name).getByText('معطّل')).toBeVisible({ timeout: 10_000 });
  }
});

// #334, ADR 0034: a failed status save keeps the real status, says so in the staff language with no
// false success, and the same confirmation can try again.
test('a failed branch status save keeps the badge, shows an error and can be retried', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const storeName = `E2E Power Failure ${stamp}`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await seedBranch(browser, {
    managerEmail: `e2e-power-failure-${stamp}@example.com`,
    managerLastName: `Failure ${stamp}`,
    branchName: storeName,
    branch: {},
  });

  const requests = [];
  let failNext = true;
  await browser.route('**/api/admin/stores/*/status', async (route) => {
    if (route.request.method !== 'POST') {
      await route.continue();
      return;
    }
    requests.push(route.request.postData);
    if (failNext) {
      failNext = false;
      await route.fulfill({ status: 500, json: { message: 'Unable to update store status right now.' } });
      return;
    }
    await route.continue();
  });

  await app.open('/stores');
  const storeCard = main.getByRole('article', storeName);
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await storeCard.getByRole('button', `تعطيل المتجر ${storeName}`).tap();
  const confirm = screen.getByRole('dialog', 'تعطيل المتجر');
  await confirm.getByRole('button', 'تعطيل').tap();

  const failure = screen.getByRole('alert').filter({ hasText: 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.' });
  await expect(failure).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText('Unable to update store status right now.')).toHaveCount(0);
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تعطيل المتجر' })).toHaveCount(0);
  await expect(storeCard).toContainText('نشط');
  await expect(storeCard.getByText('معطّل')).toHaveCount(0);
  expect(requests).toHaveLength(1);

  // The confirmation stays open for this branch, and confirming again saves.
  await expect(confirm).toContainText(storeName);
  await confirm.getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect(requests).toHaveLength(2);
  await browser.unroute('**/api/admin/stores/*/status');

  await app.open('/stores');
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 15_000 });
  await expect(storeCard.getByRole('button', `تشغيل المتجر ${storeName}`)).toBeVisible();
});

// #334: in English, dark mode and on a phone the power button names the action and the branch,
// opens only its confirmation, and the page has no sideways scroll.
test('the branch power button speaks English in dark mode on a phone', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const storeName = `E2E Power English ${stamp}`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await seedBranch(browser, {
    managerEmail: `e2e-power-english-${stamp}@example.com`,
    managerLastName: `English ${stamp}`,
    branchName: storeName,
    branch: {},
  });
  await app.open('/stores');
  await expect(main.getByRole('article', storeName).getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await choosePreference(screen, 'اللغة', 'English');
  try {
    await choosePreference(screen, 'Appearance', 'Dark');
    const storeCard = main.getByRole('article', storeName);
    await expect(main.getByRole('heading', 'Store management', { level: 1 })).toBeVisible();
    await expect(storeCard).toContainText('Active');

    const page = await browser.evaluate(() => ({
      dir: document.documentElement.dir,
      lang: document.documentElement.lang,
      theme: document.querySelector('main [data-theme]')?.getAttribute('data-theme'),
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(page).toMatchObject({ dir: 'ltr', lang: 'en', theme: 'dark' });
    expect(page.scrollWidth).toBeLessThanOrEqual(page.innerWidth);

    const disableButton = storeCard.getByRole('button', `Disable store ${storeName}`);
    const box = await disableButton.boundingBox();
    expect([Math.round(box.width), Math.round(box.height)]).toEqual([32, 32]);
    await disableButton.tap();
    const confirm = screen.getByRole('dialog', 'Disable store');
    await expect(screen.getByRole('dialog')).toHaveCount(1);
    await expect(confirm).toContainText(storeName);
    await confirm.getByRole('button', 'Disable').tap();
    await expect(storeCard.getByText('Disabled')).toBeVisible({ timeout: 10_000 });
    await expect(storeCard.getByRole('button', `Enable store ${storeName}`)).toBeVisible();
    await storeCard.getByRole('button', `Enable store ${storeName}`).tap();
    await expect(screen.getByRole('dialog', 'Enable store').getByRole('button', 'Enable')).toBeVisible();
    await screen.getByRole('dialog', 'Enable store').getByRole('button', 'Cancel').tap();
    await expect(screen.getByRole('dialog')).toHaveCount(0);
    await expect(storeCard.getByText('Disabled')).toBeVisible();
  } finally {
    await choosePreference(screen, 'Language', 'العربية');
    await choosePreference(screen, 'المظهر', 'النظام');
  }
});

// #331, ADR 0034: a load failure shows a retry card, a refused save keeps the typed values with the
// field error and sends once, and with no store managers the form says where to add one.
test('the stores page retries a failed load, keeps a refused save, and points to users when no manager exists', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });

  let storesFail = true;
  await browser.route('**/api/admin/stores', async (route) => {
    if (storesFail && route.request.method === 'GET') {
      await route.fulfill({ status: 500, json: { message: 'Unable to retrieve stores right now.' } });
      return;
    }
    await route.continue();
  });
  await app.open('/stores');
  const failure = main.getByRole('alert');
  await expect(failure).toContainText('تعذّر تحميل المتاجر', { timeout: 15_000 });
  await expect(main.getByRole('button', 'إضافة متجر جديد')).toBeDisabled();
  await expect(main.getByRole('article')).toHaveCount(0);
  storesFail = false;
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  const storeCard = main.getByRole('article', SEED.store);
  await expect(storeCard.getByRole('heading', SEED.store)).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('alert')).toHaveCount(0);
  await browser.unroute('**/api/admin/stores');

  // A refused save: the server answers 422 on the email; the dialog keeps every typed value.
  const puts = [];
  await browser.route('**/api/admin/stores/*', async (route) => {
    if (route.request.method !== 'PUT') {
      await route.continue();
      return;
    }
    puts.push(route.request.postData);
    await route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: { email: ['The email field must be a valid email address.'] } } });
  });
  await storeCard.getByRole('button', `تعديل بيانات متجر ${SEED.store}`).tap();
  const editDialog = screen.getByRole('dialog', `تعديل بيانات ${SEED.store}`);
  await editDialog.getByLabel('البريد الإلكتروني').fill('coast@example.test');
  await editDialog.getByLabel('العنوان الجغرافي').fill('Refused address');
  await editDialog.getByRole('button', 'حفظ التغييرات').doubleTap();
  await expect(editDialog.getByText('أدخل بريدًا إلكترونيًا صالحًا')).toBeVisible({ timeout: 10_000 });
  await expect(editDialog).toBeVisible();
  await expect(editDialog.getByLabel('البريد الإلكتروني')).toHaveValue('coast@example.test');
  await expect(editDialog.getByLabel('العنوان الجغرافي')).toHaveValue('Refused address');
  expect(puts).toHaveLength(1);
  await editDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute('**/api/admin/stores/*');

  // No store managers: the manager select says to add one from «إدارة المستخدمين».
  await browser.route('**/api/admin/users?*', async (route) => {
    if (route.request.method === 'GET' && route.request.url.includes('role=store-manager')) {
      await route.fulfill({ status: 200, json: { message: 'Users retrieved successfully.', data: { users: [] } } });
      return;
    }
    await route.continue();
  });
  await app.open('/stores');
  await expect(storeCard.getByRole('heading', SEED.store)).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', 'إضافة متجر جديد').tap();
  const addDialog = screen.getByRole('dialog', 'إضافة متجر جديد');
  await expect(addDialog.getByLabel('مدير المتجر')).toContainText('لا يوجد مدراء متاجر، أضف مديرًا من إدارة المستخدمين');
  await addDialog.getByLabel('اسم المتجر').fill('Branch without a manager');
  await addDialog.getByRole('button', 'إنشاء المتجر').tap();
  await expect(addDialog.getByText('اختر مدير المتجر')).toBeVisible();
  await expect(addDialog.getByLabel('اسم المتجر')).toHaveValue('Branch without a manager');
  await addDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute('**/api/admin/users?*');

  // Phone width: no sideways scroll, and «إضافة متجر جديد» fills its own line.
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/stores');
  await expect(storeCard.getByRole('heading', SEED.store)).toBeVisible({ timeout: 15_000 });
  await expectRtlViewport(browser, 390);
  const addBox = await main.getByRole('button', 'إضافة متجر جديد').boundingBox();
  const cardBox = await storeCard.boundingBox();
  expect(addBox.width).toBeGreaterThan(cardBox.width * 0.8);
});
