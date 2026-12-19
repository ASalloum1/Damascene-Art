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

// Design C (#281): the store, dates and id live in the selected account's details panel, not in the row.
// Returns the panel's title, its head (title and status badge) and each fact by its label, or null when no panel shows.
async function readDetails(browser) {
  return browser.evaluate(() => {
    const panel = document.getElementById('record-details');
    if (!panel) return null;
    const heading = panel.querySelector('h2');
    return {
      title: heading?.textContent?.trim() ?? '',
      head: heading?.parentElement?.textContent?.trim() ?? '',
      facts: Object.fromEntries([...panel.querySelectorAll('dt')]
        .map((term) => [term.textContent?.trim(), term.nextElementSibling?.textContent?.trim()])),
    };
  });
}

// Creates accounts one after another through POST /api/admin/users, so the newest-first list order is known.
async function createAccounts(browser, accounts) {
  return browser.evaluate(async (list) => {
    const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const created = [];
    for (const account of list) {
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf },
        body: JSON.stringify({ password: 'password123', password_confirmation: 'password123', status: 'active', ...account }),
      });
      if (!response.ok) throw new Error(`POST /api/admin/users ${account.email} ${response.status}`);
      created.push((await response.json()).data.user);
    }
    return created;
  }, accounts);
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
  // The row has no store column in C: the Online store shows in the selected account's details.
  await onlineManagerRow.getByRole('button').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({
    facts: { 'البريد الإلكتروني': SEED.onlineManagerEmail, 'المتجر': 'المتجر الإلكتروني' },
  });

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
  await onlineManagerDialog.getByLabel('الدور').selectOption('مدير المتجر الإلكتروني');
  await expect(onlineManagerDialog.getByText('سيُربط هذا الحساب تلقائياً بالمتجر الإلكتروني.')).toBeVisible();
  await expectRtlViewport(browser, 390);
  const duplicateManagerResponse = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await onlineManagerDialog.getByRole('button', 'إنشاء المستخدم').tap();
  expect((await duplicateManagerResponse).status).toBe(422);
  // ADR 0034: the Toast takes the staff-language copy for the refusal, never the server text.
  await expect(screen.getByRole('alert').filter({ hasText: 'بعض الحقول غير صالحة' }))
    .toContainText('بعض الحقول غير صالحة، راجعها ثم أعد المحاولة.');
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
  await expect(userRow).toBeVisible({ timeout: 10_000 });
  await userRow.getByRole('button').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({ facts: { 'البريد الإلكتروني': email, 'المتجر': storeName } });
  await main.getByRole('button', 'تعديل بيانات المستخدم').tap();
  const userDialog = screen.getByRole('dialog', 'تعديل بيانات المستخدم');
  await expect(userDialog.getByLabel('رقم الهاتف')).toHaveValue('0944111222');
  await userDialog.getByLabel('رقم الهاتف').fill('');
  await userDialog.getByLabel('المتجر').selectOption('بدون متجر');
  await userDialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(userRow).toBeVisible({ timeout: 10_000 });
  await userRow.getByRole('button').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({ facts: { 'البريد الإلكتروني': email, 'المتجر': '—' } });
  await main.getByRole('button', 'تعديل بيانات المستخدم').tap();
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
  await expect(nextRow).toBeVisible({ timeout: 10_000 });
  await nextRow.getByRole('button').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({ facts: { 'البريد الإلكتروني': nextEmail, 'المتجر': storeName } });
  await userRow.getByRole('button').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({ facts: { 'البريد الإلكتروني': email, 'المتجر': '—' } });
  await app.open('/stores');
  await expect(storeCard.getByRole('heading', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText(`المدير: Next Manager ${stamp}`);

  // Disable the store so later tests see only the seeded active locations.
  await storeCard.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعطيل المتجر').tap();
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
});

// #330: search, role counts before the role filter, filters, clearing, paging and page size, with the details
// panel following the visible results and the bulk selection separate from it.
test('an admin searches users, filters them with role counts, clears the filters and pages through the results', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const tag = `Paging${stamp}`;
  const main = screen.getByRole('main');
  const number = (n) => String(n).padStart(2, '0');
  const nameOf = (n) => `Hiba ${tag} ${number(n)}`;
  const rowOf = (n) => main.getByRole('row').filter({ hasText: `e2e-paging-${stamp}-${number(n)}@example.com` });

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  // 14 accounts: 10 customers (#3 and #7 disabled), 3 store managers, 1 stores manager. Newest first, so
  // page 1 holds #14 to #5 and page 2 holds #4 to #1.
  await createAccounts(browser, Array.from({ length: 14 }, (_, index) => {
    const n = index + 1;
    return {
      first_name: 'Hiba',
      last_name: `${tag} ${number(n)}`,
      email: `e2e-paging-${stamp}-${number(n)}@example.com`,
      role: n <= 10 ? 'customers' : n <= 13 ? 'store-manager' : 'admin',
      status: n === 3 || n === 7 ? 'disabled' : 'active',
    };
  }));

  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const search = main.getByRole('searchbox', 'بحث بالاسم أو البريد…');
  const roleFilter = main.getByRole('combobox', 'الدور');
  const statusFilter = main.getByRole('combobox', 'الحالة');
  const tagged = main.getByRole('row').filter({ hasText: tag });
  const bulkCount = main.getByText('مستخدمين مختارين');

  // Part of the last name finds the 14 accounts; counts come from the search before any role filter.
  await search.fill(tag);
  await expect(tagged).toHaveCount(10);
  await expect(main.getByText('1 / 2')).toBeVisible();
  await expect(roleFilter.getByRole('option')).toHaveText(['كل الأدوار', 'مدير المتاجر (1)', 'مدير متجر (3)', 'مدير المتجر الإلكتروني (0)', 'عميل (10)']);
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: nameOf(14) });

  // The next page shows the rest, and the details follow the first visible result.
  await main.getByRole('button', 'الصفحة التالية').tap();
  await expect(tagged).toHaveCount(4);
  await expect(main.getByText('2 / 2')).toBeVisible();
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: nameOf(4) });

  // Choosing an identity opens its details and leaves the bulk checkboxes as they were.
  await rowOf(2).getByRole('checkbox').check();
  await expect(bulkCount).toBeVisible();
  await rowOf(1).getByRole('button').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: nameOf(1) });
  await expect(rowOf(1).getByRole('button')).toHaveAttribute('aria-current', 'true');
  await expect(rowOf(2).getByRole('checkbox')).toBeChecked();
  await expect(rowOf(1).getByRole('checkbox')).not.toBeChecked();
  await expect(bulkCount).toBeVisible();

  // A status filter goes back to page 1, clears the bulk selection and recounts the roles.
  await statusFilter.selectOption('نشط');
  await expect(main.getByText('1 / 2')).toBeVisible();
  await expect(tagged).toHaveCount(10);
  await expect(bulkCount).toHaveCount(0);
  await expect(roleFilter.getByRole('option')).toHaveText(['كل الأدوار', 'مدير المتاجر (1)', 'مدير متجر (3)', 'مدير المتجر الإلكتروني (0)', 'عميل (8)']);
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: nameOf(14) });

  // The role filter narrows the rows but not the counts. #1, chosen earlier, is visible again and keeps the details.
  await roleFilter.selectOption('عميل (8)');
  await expect(tagged).toHaveCount(8);
  await expect(main.getByText('1 / 1')).toBeVisible();
  await expect(roleFilter.getByRole('option')).toHaveText(['كل الأدوار', 'مدير المتاجر (1)', 'مدير متجر (3)', 'مدير المتجر الإلكتروني (0)', 'عميل (8)']);
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: nameOf(1) });

  // A chosen account that leaves the results gives way to the first visible one, and comes back when visible again.
  await rowOf(5).getByRole('button').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: nameOf(5) });
  await statusFilter.selectOption('معطّل');
  await expect(tagged).toHaveCount(2);
  await expect(roleFilter.getByRole('option')).toHaveText(['كل الأدوار', 'مدير المتاجر (0)', 'مدير متجر (0)', 'مدير المتجر الإلكتروني (0)', 'عميل (2)']);
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: nameOf(7), head: expect.stringContaining('معطّل') });
  await statusFilter.selectOption('كل الحالات');
  await expect(tagged).toHaveCount(10);
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: nameOf(5) });

  // Page size.
  await roleFilter.selectOption('كل الأدوار');
  await expect(main.getByText('1 / 2')).toBeVisible();
  await main.getByRole('combobox', 'عدد الصفوف في الصفحة').selectOption('25');
  await expect(tagged).toHaveCount(14);
  await expect(main.getByText('1 / 1')).toBeVisible();
  await main.getByRole('combobox', 'عدد الصفوف في الصفحة').selectOption('10');
  await expect(tagged).toHaveCount(10);

  // Clearing the filters empties the search and both selects and lists every account again.
  await statusFilter.selectOption('معطّل');
  await expect(tagged).toHaveCount(2);
  await main.getByRole('button', 'مسح الفلاتر').tap();
  await expect(search).toHaveValue('');
  await expect(roleFilter).toHaveValue('');
  await expect(statusFilter).toHaveValue('');
  const total = await main.getByText(/^عرض \d+ — \d+ من \d+$/).textContent();
  expect(Number(total?.match(/من (\d+)$/)?.[1])).toBeGreaterThan(14);

  // A search with no match shows its own state, offers no «add» action, and hides the details.
  await search.fill(`nobody-${stamp}`);
  await expect(main.getByRole('heading', 'لا توجد نتائج')).toBeVisible();
  await expect(main.getByText('جرّب اسماً أو بريداً آخر، أو امسح الفلاتر.')).toBeVisible();
  await expect(main.getByRole('button', 'إضافة مستخدم')).toHaveCount(0);
  await expect.poll(() => readDetails(browser)).toBeNull();
});

// #330: the details show every fact of the chosen account, and on a phone the panel sits under the list.
test('the details panel shows the chosen account and moves under the list on a phone', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const managerEmail = `e2e-details-manager-${stamp}@example.com`;
  const customerEmail = `e2e-details-customer-${stamp}@example.com`;
  const storeName = `E2E Details Branch ${stamp}`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const [manager] = await createAccounts(browser, [
    { first_name: 'Details', last_name: `Manager ${stamp}`, email: managerEmail, phone: '0944555666', role: 'store-manager' },
  ]);
  await browser.evaluate(async ([branchName, managerId]) => {
    const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const response = await fetch('/api/admin/stores', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf },
      body: JSON.stringify({ name: branchName, manager_id: managerId, status: 'active' }),
    });
    if (!response.ok) throw new Error(`POST /api/admin/stores ${response.status}`);
  }, [storeName, manager.store_manager_id]);
  const [customer] = await createAccounts(browser, [
    { first_name: 'Details', last_name: `Customer ${stamp}`, email: customerEmail, role: 'customers', status: 'disabled' },
  ]);

  await app.open('/users');
  await main.getByRole('searchbox', 'بحث بالاسم أو البريد…').fill(`Details`);
  const managerRow = main.getByRole('row').filter({ hasText: managerEmail });
  const customerRow = main.getByRole('row').filter({ hasText: customerEmail });
  await expect(customerRow).toBeVisible({ timeout: 10_000 });

  await managerRow.getByRole('button').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({
    title: `Details Manager ${stamp}`,
    head: expect.stringContaining('نشط'),
    facts: {
      'الدور': 'مدير متجر',
      'المتجر': storeName,
      'البريد الإلكتروني': managerEmail,
      'رقم الهاتف': '0944555666',
      'تاريخ التسجيل': expect.stringMatching(/\d/),
      'آخر نشاط': '—',
      'معرف المستخدم': String(manager.id),
    },
  });

  // A phone stacks the panel under the list and moves focus to it when an identity is chosen.
  await browser.setViewport({ width: 390, height: 844 });
  await customerRow.getByRole('button').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({
    title: `Details Customer ${stamp}`,
    head: expect.stringContaining('معطّل'),
    facts: { 'الدور': 'عميل', 'المتجر': '—', 'رقم الهاتف': '—', 'معرف المستخدم': String(customer.id) },
  });
  await expect.poll(() => browser.evaluate(() => document.activeElement?.id)).toBe('record-details');
  const layout = await browser.evaluate(() => {
    const panel = document.getElementById('record-details');
    const list = document.querySelector('[aria-controls="record-details"]')?.closest('section');
    return {
      listBottom: list?.getBoundingClientRect().bottom ?? Number.NaN,
      panelTop: panel?.getBoundingClientRect().top ?? Number.NaN,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  expect(layout.panelTop).toBeGreaterThanOrEqual(layout.listBottom);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth);
});

// #330 (ADR 0034): loading, a first empty list and a load failure each have their own state, and a failed
// reload never leaves the previous account's details on screen.
test('the users page tells loading, an empty list and a load failure with retry apart', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const email = `e2e-states-${stamp}@example.com`;
  const fullName = `Rasha States ${stamp}`;
  const main = screen.getByRole('main');
  const usersList = /\/api\/admin\/users(?:\?[^/]*)?$/;
  const addUser = main.getByRole('button', 'إضافة مستخدم جديد');
  const roleFilter = main.getByRole('combobox', 'الدور');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await createAccounts(browser, [{ first_name: 'Rasha', last_name: `States ${stamp}`, email, role: 'customers' }]);

  // Loading: the list request is held until the checks below are done.
  let release = () => {};
  const held = new Promise((resolve) => { release = resolve; });
  await browser.route(usersList, async (route) => {
    if (route.request.method !== 'GET') return route.continue();
    await held;
    return route.continue();
  });
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(addUser).toBeDisabled();
  await expect(roleFilter.getByRole('option')).toHaveText(['كل الأدوار', 'مدير المتاجر (—)', 'مدير متجر (—)', 'مدير المتجر الإلكتروني (—)', 'عميل (—)']);
  expect(await readDetails(browser)).toBeNull();
  release();
  await expect(addUser).toBeEnabled({ timeout: 10_000 });
  await expect.poll(() => readDetails(browser)).not.toBeNull();
  await browser.unroute(usersList);

  // A first empty list offers to add the first user.
  await browser.route(usersList, (route) => (route.request.method === 'GET'
    ? route.fulfill({ status: 200, json: { message: 'Users retrieved successfully.', data: { users: [] } } })
    : route.continue()));
  await app.open('/users');
  await expect(main.getByRole('heading', 'لا يوجد مستخدمون بعد')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('heading', 'لا توجد نتائج')).toHaveCount(0);
  expect(await readDetails(browser)).toBeNull();
  await main.getByRole('button', 'إضافة مستخدم').tap();
  const addDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await expect(addDialog).toBeVisible();
  await addDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute(usersList);

  // A reload that fails after a status change shows the failure card and no stale details.
  await app.open('/users');
  await main.getByRole('searchbox', 'بحث بالاسم أو البريد…').fill(email);
  await expect.poll(() => readDetails(browser), { timeout: 10_000 }).toMatchObject({ title: fullName });
  await browser.route(usersList, (route) => (route.request.method === 'GET'
    ? route.fulfill({ status: 500, json: { message: 'Server error.' } })
    : route.continue()));
  await main.getByRole('button', `خيارات ${fullName}`).tap();
  await screen.getByRole('menuitem', 'تعطيل الحساب').tap();
  const failure = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل المستخدمين' });
  await expect(failure).toBeVisible({ timeout: 10_000 });
  await expect(failure).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(addUser).toBeDisabled();
  await expect(main.getByRole('row').filter({ hasText: email })).toHaveCount(0);
  expect(await readDetails(browser)).toBeNull();

  // Retry reads the list again, with the saved status.
  await browser.unroute(usersList);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(failure).toHaveCount(0, { timeout: 10_000 });
  await expect(main.getByRole('row').filter({ hasText: email })).toContainText('معطّل');
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: fullName, head: expect.stringContaining('معطّل') });
});

// #330: the page follows the language chosen in the app header, details and direction included.
test('the users page follows the header language for its labels, details and direction', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('searchbox', 'بحث بالاسم أو البريد…').fill(SEED.onlineManagerEmail);
  await expect.poll(() => readDetails(browser), { timeout: 10_000 }).toMatchObject({ facts: { 'المتجر': 'المتجر الإلكتروني' } });

  await choosePreference(screen, 'اللغة', 'English');
  try {
    await expect(main.getByRole('heading', 'User management', { level: 1 })).toBeVisible();
    expect(await browser.evaluate(() => [document.documentElement.lang, document.documentElement.dir])).toEqual(['en', 'ltr']);
    await expect(main.getByRole('searchbox', 'Search by name or email…')).toHaveValue(SEED.onlineManagerEmail);
    await expect(main.getByRole('combobox', 'Role').getByRole('option'))
      .toHaveText(['All roles', 'Stores Manager (0)', 'Store manager (0)', 'Online manager (1)', 'Customer (0)']);
    await expect(main.getByRole('button', 'Edit user')).toBeVisible();
    await expect(main.getByRole('button', 'Add user')).toBeEnabled();
    await expect.poll(() => readDetails(browser)).toMatchObject({
      facts: { Role: 'Online manager', Store: 'Online Store', Email: SEED.onlineManagerEmail, 'User ID': expect.stringMatching(/^\d+$/) },
    });
    expect(await browser.evaluate(() => document.getElementById('record-details')?.closest('[dir]')?.getAttribute('dir'))).toBe('ltr');
  } finally {
    await choosePreference(screen, 'Language', 'العربية');
  }
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible();
  expect(await browser.evaluate(() => document.documentElement.dir)).toBe('rtl');
  await expect.poll(() => readDetails(browser)).toMatchObject({ facts: { 'المتجر': 'المتجر الإلكتروني' } });
});
