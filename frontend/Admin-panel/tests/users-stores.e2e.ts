import { choosePreference } from './support/account.ts';
import { signInCustomer } from './support/customerApi.ts';
import { openFromRail } from './support/navigation.ts';
import { pressInRowMenu } from './support/rowMenu.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { mockMapHost } from '../../tests/support/mapHost.mjs';
import { discardTyped } from '../../tests/support/unsavedText.mjs';

// Seeded by backend/database/seeders: customer2 is Omar Khaled, and both
// seeded stores start active.
const SEED = {
  customerEmail: 'customer2@example.com',
  onlineManagerEmail: 'online.manager@example.com',
  store: 'Damascene Art Coast',
};

/** A branch's row in the list of stores (#404); its name is unique. */
const branchRow = (page, name) => page.getByRole('row').filter({ hasText: name });
/** The ⋮ of that row, where the branch is edited, stopped and started. */
const rowMenu = (row) => row.getByRole('button', /^(خيارات|Actions for) /);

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

// #404: an account opens in the side panel. Its name, its role, its state, what it may do and which store it runs, the
// ways to reach the person, and each fact by its label; null while none is open.
async function readDetails(browser) {
  return browser.evaluate(() => {
    const panel = document.querySelector('[data-testid="account-panel"]');
    if (!panel) return null;
    const text = (node) => node?.textContent?.trim() ?? '';
    const [state, can] = panel.querySelectorAll('article > section');
    return {
      title: text(panel.querySelector('h2')),
      role: text(panel.querySelector('h2 + *')),
      state: text(state),
      can: text(can),
      contacts: [...panel.querySelectorAll('article a')].map(text),
      facts: Object.fromEntries([...panel.querySelectorAll('dt')].map((term) => [text(term), text(term.nextElementSibling)])),
    };
  });
}

const SEARCH = 'بحث بالاسم أو البريد أو الهاتف…';
const RUNS_NOTHING = expect.stringContaining('لا يدير أي متجر الآن');
const userRow = (main, email) => main.getByRole('row').filter({ hasText: email });

/** Opens an account from its row; returns once the panel shows it. */
async function openAccount(main, browser, email) {
  await userRow(main, email).getByRole('button').first().tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({ contacts: expect.arrayContaining([email]) });
}

async function closeAccount(screen) {
  await screen.getByTestId('account-panel').getByRole('button', /^(إغلاق|Close)$/).tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
}

/** One choice of the ⋮ at the end of an account's row. */
async function chooseInRow(screen, main, email, choice) {
  await userRow(main, email).getByRole('button', /^(خيارات|Actions for) /).tap();
  await screen.getByRole('menuitem', choice).tap();
}

/** Opens the edit form from the row, so no panel stands under it. */
async function editFromRow(screen, main, email) {
  await chooseInRow(screen, main, email, 'تعديل البيانات');
  return screen.getByRole('dialog', 'تعديل بيانات المستخدم');
}

/** Stopping an account asks first (#404): what it ends is said, and its button does it. */
async function confirmDisable(screen, name) {
  const question = screen.getByRole('dialog', `تعطيل حساب ${name}`);
  await expect(question).toContainText('يُسجَّل خروجه من كل جهاز في الحال');
  await question.getByRole('button', 'تعطيل الحساب').tap();
}

// Sends one admin API request from the signed-in staff page with its XSRF token; returns the response `data`.
async function adminSend(browser, method, url, body) {
  return browser.evaluate(async ([verb, path, payload]) => {
    const xsrf = decodeURIComponent(document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const response = await fetch(path, {
      method: verb,
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error(`${verb} ${path} ${response.status}`);
    return (await response.json()).data;
  }, [method, url, body]);
}

// Creates accounts one after another through POST /api/admin/users, so the newest-first list order is known.
async function createAccounts(browser, accounts) {
  const created = [];
  for (const account of accounts) {
    const { user } = await adminSend(browser, 'POST', '/api/admin/users', { password: 'password123', password_confirmation: 'password123', status: 'active', ...account });
    created.push(user);
  }
  return created;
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
  // The team stands alone, and the customers behind their own tab (#404).
  await expect(userRow(main, SEED.onlineManagerEmail)).toBeVisible({ timeout: 10_000 });
  await expect(userRow(main, SEED.customerEmail)).toHaveCount(0);
  await main.getByRole('tab', /^العملاء/).tap();
  await expect(userRow(main, SEED.customerEmail)).toBeVisible();
  await main.getByRole('tab', /^فريق العمل/).tap();

  // Create: POST /api/admin/users, then the list reloads.
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const userDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await userDialog.getByLabel('الاسم الأول').fill('Hala');
  await userDialog.getByLabel('اسم العائلة').fill(`Tester ${stamp}`);
  await userDialog.getByLabel('البريد الإلكتروني').fill(email);
  await userDialog.getByLabel('كلمة المرور').fill('password123');
  await userDialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  await userDialog.getByLabel('الدور').selectOption('عميل');
  await userDialog.getByRole('button', 'إضافة المستخدم').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  const newUserRow = main.getByRole('row').filter({ hasText: email });
  // The list of the new account opens by itself.
  await expect(main.getByRole('tab', /^العملاء/)).toHaveAttribute('aria-selected', 'true');
  await expect(newUserRow).toBeVisible({ timeout: 10_000 });
  await expect(newUserRow).toContainText('نشط');

  await browser.setViewport({ width: 390, height: 844 });
  await main.getByRole('tab', /^فريق العمل/).tap();
  const onlineManagerRow = userRow(main, SEED.onlineManagerEmail);
  await expect(onlineManagerRow).toBeVisible({ timeout: 10_000 });
  await expect(onlineManagerRow).toContainText('مدير متجر إلكتروني');
  await expect(onlineManagerRow).toContainText('المتجر الإلكتروني');
  await openAccount(main, browser, SEED.onlineManagerEmail);
  expect(await readDetails(browser)).toMatchObject({ role: 'مدير متجر إلكتروني', can: expect.stringContaining('يدير المتجر الإلكتروني') });
  await closeAccount(screen);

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
  await onlineManagerDialog.getByLabel('الدور').selectOption('مدير متجر إلكتروني');
  await expect(onlineManagerDialog.getByText('سيُربط هذا الحساب تلقائياً بالمتجر الإلكتروني.')).toBeVisible();
  await expectRtlViewport(browser, 390);
  const duplicateManagerResponse = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await onlineManagerDialog.getByRole('button', 'إضافة المستخدم').tap();
  expect((await duplicateManagerResponse).status).toBe(422);
  // ADR 0034 (#335 Q2): the refusal names the role in the staff language, under the field and in a Toast.
  // Two alerts carry the text: the field error inside the dialog and the Toast.
  await expect(onlineManagerDialog.getByRole('alert')).toHaveText('يوجد مدير للمتجر الإلكتروني بالفعل: Online Manager');
  await expect(screen.getByRole('alert').filter({ hasText: 'يوجد مدير للمتجر الإلكتروني بالفعل' })).toHaveCount(2);
  await expect(onlineManagerDialog).toBeVisible();
  await onlineManagerDialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(onlineManagerRow).toContainText('مدير متجر إلكتروني');
  await expect(main.getByRole('row').filter({ hasText: attemptedOnlineManagerEmail })).toHaveCount(0);

  await browser.setViewport({ width: 1440, height: 900 });
  // Stores list: GET /api/admin/stores.
  await nav.getByRole('link', 'إدارة المتاجر').tap();
  const storeCard = branchRow(main, SEED.store);
  await expect(storeCard.getByRole('button', SEED.store)).toBeVisible({ timeout: 10_000 });
  await expect(storeCard.getByText('نشط')).toBeVisible();

  // Disable: POST /api/admin/stores/{store}/status, from the row's menu (#281, #404).
  await pressInRowMenu(screen, storeCard, 'تعطيل المتجر');
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });

  // Enable it again so later tests see the seeded state.
  await pressInRowMenu(screen, storeCard, 'تفعيل المتجر');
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
  const [clearingManager] = await createAccounts(browser, [{
    first_name: 'Clearing', last_name: 'Manager', email, phone: '0944111222', role: 'store-manager',
  }]);
  await adminSend(browser, 'POST', '/api/admin/stores', { name: storeName, manager_id: clearingManager.store_manager_id, phone: '0113334444', status: 'active' });

  // The store's phone, cleared while the store still has its manager (the form requires one).
  await app.open('/stores');
  const storeCard = branchRow(main, storeName);
  await expect(storeCard.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  // The row's menu opens the edit form.
  await pressInRowMenu(screen, storeCard, 'تعديل البيانات');
  const storeDialog = screen.getByRole('dialog', `تعديل بيانات ${storeName}`);
  await expect(storeDialog.getByLabel('رقم الهاتف')).toHaveValue('0113334444');
  await storeDialog.getByLabel('رقم الهاتف').fill('');
  await storeDialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await app.open('/stores');
  await expect(storeCard.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await pressInRowMenu(screen, storeCard, 'تعديل البيانات');
  await expect.soft(storeDialog.getByLabel('رقم الهاتف')).toHaveValue('');
  await storeDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // The manager's phone and «بدون متجر».
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const managerRow = userRow(main, email);
  await expect(managerRow).toBeVisible({ timeout: 10_000 });
  await openAccount(main, browser, email);
  expect(await readDetails(browser)).toMatchObject({ contacts: [email, '0944111222'], can: expect.stringContaining(`يدير ${storeName}`) });
  await closeAccount(screen);
  const userDialog = await editFromRow(screen, main, email);
  await expect(userDialog.getByLabel('رقم الهاتف')).toHaveValue('0944111222');
  await userDialog.getByLabel('رقم الهاتف').fill('');
  await userDialog.getByLabel('المتجر').selectOption('بدون متجر');
  // What saving does to the branch is said beside the choice (#404).
  await expect(userDialog.getByText(`يبقى ${storeName} بلا مدير.`)).toBeVisible();
  await userDialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  // The list itself warns that this manager runs nothing.
  await expect(managerRow).toContainText('بلا متجر', { timeout: 10_000 });
  await openAccount(main, browser, email);
  expect(await readDetails(browser)).toMatchObject({ contacts: [email], can: RUNS_NOTHING });
  await closeAccount(screen);
  await editFromRow(screen, main, email);
  await expect.soft(userDialog.getByLabel('رقم الهاتف')).toHaveValue('');
  await expect.soft(userDialog.getByLabel('المتجر')).toHaveValue('');
  await userDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // The store lost its manager.
  await app.open('/stores');
  await expect(storeCard.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText('بلا مدير');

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
    nextDialog.getByRole('button', 'إضافة المستخدم').tap(),
  ]);
  expect(created.status).toBe(201);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await app.open('/users');
  await expect(userRow(main, nextEmail)).toContainText(storeName, { timeout: 10_000 });
  await expect(managerRow).toContainText('بلا متجر');
  await app.open('/stores');
  await expect(storeCard.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText(`Next Manager ${stamp}`);

  // Disable the store so later tests see only the seeded active locations.
  await pressInRowMenu(screen, storeCard, 'تعطيل المتجر');
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
});

// #330, #404: the search and the status count in both tabs, the role narrows the team alone, the customers come in pages
// and in the order that is asked for, and clearing the filters keeps the open tab.
test('an admin searches the team and the customers, filters them with counts, and pages through the results', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const tag = `Paging${stamp}`;
  const main = screen.getByRole('main');
  const number = (n) => String(n).padStart(2, '0');
  const rowOf = (n) => userRow(main, `e2e-paging-${stamp}-${number(n)}@example.com`);

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  // 16 accounts: 12 customers (#3 and #7 disabled), 3 store managers, 1 stores manager.
  await createAccounts(browser, Array.from({ length: 16 }, (_, index) => {
    const n = index + 1;
    return {
      first_name: 'Hiba',
      last_name: `${tag} ${number(n)}`,
      email: `e2e-paging-${stamp}-${number(n)}@example.com`,
      role: n <= 12 ? 'customers' : n <= 15 ? 'store-manager' : 'admin',
      status: n === 3 || n === 7 ? 'disabled' : 'active',
    };
  }));

  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  const search = main.getByRole('searchbox', SEARCH);
  const roleFilter = main.getByRole('combobox', 'الدور');
  const statusFilter = main.getByRole('combobox', 'الحالة');
  const tagged = main.getByRole('row').filter({ hasText: tag });
  const team = main.getByRole('tab', /^فريق العمل/);
  const customers = main.getByRole('tab', /^العملاء/);
  const chosen = main.getByText(/^المختار: /);

  // Part of the last name finds the 16 accounts, four of them in the team, the stores manager first.
  await search.fill(tag);
  await expect(tagged).toHaveCount(4);
  await expect(team).toHaveText('فريق العمل 4');
  await expect(customers).toHaveText('العملاء 12');
  await expect(roleFilter.getByRole('option')).toHaveText(['كل الأدوار', 'مدير المتاجر (1)', 'مدير متجر إلكتروني (0)', 'مدير متجر (3)']);
  await expect(tagged.first()).toContainText('مدير المتاجر');

  // A role narrows the team, not the counts beside the roles.
  await roleFilter.selectOption('مدير متجر (3)');
  await expect(tagged).toHaveCount(3);
  await expect(team).toHaveText('فريق العمل 3');
  await expect(roleFilter.getByRole('option')).toHaveText(['كل الأدوار', 'مدير المتاجر (1)', 'مدير متجر إلكتروني (0)', 'مدير متجر (3)']);

  // The customers keep the search and have no roles; the newest stand first.
  await customers.tap();
  await expect(roleFilter).toHaveCount(0);
  await expect(tagged).toHaveCount(12);
  await expect(tagged.first()).toContainText(`${tag} 12`);
  await main.getByRole('combobox', 'عدد الصفوف في الصفحة').selectOption('10');
  await expect(tagged).toHaveCount(10);
  await expect(main.getByText('1 من 2', { exact: true })).toBeVisible();
  await main.getByRole('button', 'الصفحة التالية').tap();
  await expect(tagged).toHaveCount(2);
  await expect(main.getByText('2 من 2', { exact: true })).toBeVisible();

  // The opened account and the chosen rows are two things, and closing the account leaves the page of the list as it was.
  await rowOf(2).getByRole('checkbox').check();
  await expect(chosen).toHaveText('المختار: حساب واحد');
  await openAccount(main, browser, `e2e-paging-${stamp}-01@example.com`);
  await screen.getByRole('button', 'الحساب السابق').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: `Hiba ${tag} 02` });
  await closeAccount(screen);
  await expect(main.getByText('2 من 2', { exact: true })).toBeVisible();
  await expect(rowOf(2).getByRole('checkbox')).toBeChecked();
  await expect(rowOf(1).getByRole('checkbox')).not.toBeChecked();
  await main.getByRole('button', 'إلغاء التحديد').tap();
  await expect(chosen).toHaveCount(0);

  // The oldest first, by the head of the column.
  await main.getByRole('button', 'تاريخ التسجيل').tap();
  await expect(main.getByText('1 من 2', { exact: true })).toBeVisible();
  await expect(tagged.first()).toContainText(`${tag} 01`);

  // A status counts in both tabs.
  await statusFilter.selectOption('معطّل');
  await expect(tagged).toHaveCount(2);
  await expect(customers).toHaveText('العملاء 2');
  await expect(team).toHaveText('فريق العمل');

  // A list without a match says how many there are behind the other tab.
  await team.tap();
  await expect(main.getByRole('heading', 'لا أحد مطابق في فريق العمل، والمطابقون في «العملاء»: 2')).toBeVisible();
  await customers.tap();

  // Clearing empties the search and the status and stays with the customers.
  await main.getByRole('button', 'مسح الفلاتر').tap();
  await expect(search).toHaveValue('');
  await expect(statusFilter).toHaveValue('');
  await expect(customers).toHaveAttribute('aria-selected', 'true');
  const total = await main.getByText(/^عرض \d+ إلى \d+ من \d+$/).textContent();
  expect(Number(total?.match(/من (\d+)$/)?.[1])).toBeGreaterThan(12);

  // A search with no match shows its own state and offers no «add» in its place.
  await search.fill(`nobody-${stamp}`);
  await expect(main.getByRole('heading', 'لا عميل مطابق')).toBeVisible();
  await expect(main.getByRole('button', 'مسح البحث والتصفية')).toBeVisible();
  await expect(main.getByRole('button', 'إضافة مستخدم', { exact: true })).toHaveCount(0);
});

test('the user filters stay in the address, and a half-typed account asks before it is lost', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const search = main.getByRole('searchbox', SEARCH);
  const roleFilter = main.getByRole('combobox', 'الدور');
  const customer = main.getByRole('row').filter({ hasText: SEED.customerEmail });
  const onlineManager = main.getByRole('row').filter({ hasText: SEED.onlineManagerEmail });
  await browser.setViewport({ width: 1440, height: 900 });
  // Earlier tests add accounts, so each row is searched for: it may not be on the first page.
  await app.open('/users');
  await main.getByRole('tab', /^العملاء/).tap();
  await search.fill(SEED.customerEmail);
  await expect(customer).toBeVisible({ timeout: 15_000 });
  await browser.reload();
  await expect(customer).toBeVisible({ timeout: 15_000 });
  await main.getByRole('tab', /^فريق العمل/).tap();
  await search.fill('online');
  await roleFilter.selectOption({ value: 'online-manager' });
  await expect(onlineManager).toBeVisible();
  await browser.reload();
  await expect(onlineManager).toBeVisible({ timeout: 15_000 });
  await expect(search).toHaveValue('online');
  await expect(roleFilter).toHaveValue('online-manager');
  // A role the page does not know shows the whole team.
  await app.open('/users?role=unknown&q=online');
  await expect(onlineManager).toBeVisible({ timeout: 15_000 });
  await expect(roleFilter).toHaveValue('');

  // Through the sidebar, so the page before this one is in the app too.
  await openFromRail(screen, 'الرئيسية');
  await openFromRail(screen, 'إدارة المستخدمين');
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const dialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await dialog.getByRole('button', 'إضافة المستخدم').tap();
  const firstName = dialog.getByLabel('الاسم الأول');
  await expect(firstName).toBeFocused();
  await firstName.fill('Hala');
  await browser.keyboard.press('Escape');
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(firstName).toHaveValue('Hala');
  await expect(firstName).toBeFocused();
  // The browser's back button asks too.
  await browser.evaluate(() => window.history.back());
  await discardTyped(screen);
  await expect(dialog).toHaveCount(0);
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible();
});

// #330, #404: the panel says what the account may do, which store it runs and how to reach the person. Its address can be
// shared, Back closes it, and the focus returns to the row.
test('an account opens beside the list with everything about it, from its row or from a link', { session: 'admin' }, async ({ app, browser, screen }) => {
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
  const { store } = await adminSend(browser, 'POST', '/api/admin/stores', { name: storeName, manager_id: manager.store_manager_id, status: 'active' });
  const [customer] = await createAccounts(browser, [
    { first_name: 'Details', last_name: `Customer ${stamp}`, email: customerEmail, role: 'customers', status: 'disabled' },
  ]);

  await app.open('/users');
  await main.getByRole('searchbox', SEARCH).fill('Details');
  await expect(userRow(main, managerEmail)).toBeVisible({ timeout: 10_000 });
  // Any part of the row opens the account.
  await userRow(main, managerEmail).getByRole('cell', '0944555666').tap();
  await expect.poll(() => readDetails(browser)).toMatchObject({
    title: `Details Manager ${stamp}`,
    role: 'مدير متجر',
    state: 'نشط',
    can: expect.stringMatching(new RegExp(`يدير متجراً واحداً.*يدير ${storeName}`)),
    contacts: [managerEmail, '0944555666'],
    facts: { 'آخر دخول': 'لم يدخل بعد', 'تاريخ التسجيل': expect.stringMatching(/^\d\d\/\d\d\/\d{4}$/), 'معرف المستخدم': String(manager.id) },
  });
  await browser.evaluate(() => window.history.back());
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(userRow(main, managerEmail).getByRole('button').first()).toBeFocused();

  // The store leads to its own panel.
  await openAccount(main, browser, managerEmail);
  await screen.getByTestId('account-panel').getByRole('button', storeName).tap();
  await expect(browser).toHaveURL(new RegExp(`/stores\\?branch=${store.id}`));

  // A link opens a customer over the customers' list, on a phone too.
  await browser.setViewport({ width: 390, height: 844 });
  await app.open(`/users?user=${customer.id}`);
  await expect.poll(() => readDetails(browser), { timeout: 15_000 }).toMatchObject({
    title: `Details Customer ${stamp}`,
    role: 'عميل',
    state: 'معطّللا يستطيع الدخول حتى تفعّل حسابه.',
    contacts: [customerEmail],
    facts: { 'مرات الرفض بلا عيب': '0', 'معرف المستخدم': String(customer.id) },
  });
  await expectRtlViewport(browser, 390);
  await closeAccount(screen);
  await expect(main.getByRole('tab', /^العملاء/)).toHaveAttribute('aria-selected', 'true');
  await expect(userRow(main, customerEmail)).toBeVisible();
  await expectRtlViewport(browser, 390);
});

// #404: the reader's own account cannot be stopped, or get another role or password, from here: the server refuses it.
test('the page leaves the reader\'s own account open and says where its password changes', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const own = 'admin@example.com';
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/users');
  await expect(userRow(main, own)).toContainText('(أنت)', { timeout: 15_000 });
  await userRow(main, own).getByRole('button', /^خيارات /).tap();
  await expect(screen.getByRole('menuitem')).toHaveText(['تعديل البيانات', 'تغيير كلمة المرور']);
  await screen.getByRole('menuitem', 'تعديل البيانات').tap();
  const form = screen.getByRole('dialog', 'تعديل بيانات المستخدم');
  await expect(form.getByLabel('الدور')).toBeDisabled();
  await expect(form.getByLabel('الحالة')).toBeDisabled();
  await form.getByRole('button', 'إلغاء').tap();

  // Chosen with others it stays out, and the question says so.
  const writes = await routeStatusWrites(browser);
  await userRow(main, own).getByRole('checkbox').check();
  await userRow(main, SEED.onlineManagerEmail).getByRole('checkbox').check();
  await main.getByRole('button', 'تعطيل', { exact: true }).tap();
  const question = screen.getByRole('dialog', /^تعطيل حساب /);
  await expect(question).toContainText('حسابك أنت لا يُعطَّل من هنا، فيبقى نشطاً.');
  await question.getByRole('button', 'تراجع').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect(writes.posts).toEqual([]);
  await browser.unroute(/\/api\/admin\/users\/\d+\/status$/);

  await main.getByRole('button', 'إلغاء التحديد').tap();
  await openAccount(main, browser, own);
  const panel = screen.getByTestId('account-panel');
  await expect(panel.getByRole('button', 'تعطيل الحساب')).toHaveCount(0);
  await expect(panel.getByRole('button', 'إعادة تعيين كلمة المرور')).toHaveCount(0);
  await panel.getByRole('button', 'الملف الشخصي').tap();
  await expect(browser).toHaveURL(/\/profile$/);
  // The menu of the row leads there too.
  await app.open('/users');
  await chooseInRow(screen, main, own, 'تغيير كلمة المرور');
  await expect(browser).toHaveURL(/\/profile$/);
});

// #330 (ADR 0034): loading, a first empty list and a load failure each have their own state, and a failed
// reload never leaves the previous account open.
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
  await expect(roleFilter.getByRole('option')).toHaveText(['كل الأدوار', 'مدير المتاجر (—)', 'مدير متجر إلكتروني (—)', 'مدير متجر (—)']);
  await expect(main.getByRole('tab')).toHaveText(['فريق العمل —', 'العملاء —']);
  release();
  await expect(addUser).toBeEnabled({ timeout: 10_000 });
  await expect(main.getByRole('tab', /^فريق العمل \d+$/)).toBeVisible();
  await browser.unroute(usersList);

  // A first empty list offers to add the first user.
  await browser.route(usersList, (route) => (route.request.method === 'GET'
    ? route.fulfill({ status: 200, json: { message: 'Users retrieved successfully.', data: { users: [] } } })
    : route.continue()));
  await app.open('/users');
  await expect(main.getByRole('heading', 'لا أحد في فريق العمل بعد')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('heading', /مطابق/)).toHaveCount(0);
  await main.getByRole('button', 'إضافة مستخدم', { exact: true }).tap();
  const addDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await expect(addDialog).toBeVisible();
  await addDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute(usersList);

  // A reload that fails after a status change shows the failure card, and no stale account over it.
  await app.open(`/users?role=customers&q=${email}`);
  await expect(userRow(main, email)).toBeVisible({ timeout: 15_000 });
  await openAccount(main, browser, email);
  await browser.route(usersList, (route) => (route.request.method === 'GET'
    ? route.fulfill({ status: 500, json: { message: 'Server error.' } })
    : route.continue()));
  await screen.getByTestId('account-panel').getByRole('button', 'تعطيل الحساب').tap();
  await confirmDisable(screen, fullName);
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
  await expect.poll(() => readDetails(browser)).toMatchObject({ title: fullName, state: expect.stringContaining('معطّل') });
  await closeAccount(screen);
  await expect(userRow(main, email)).toContainText('معطّل');
});

// #330: the page follows the language chosen in the app header, details and direction included.
test('the users page follows the header language for its labels, details and direction', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('searchbox', SEARCH).fill(SEED.onlineManagerEmail);
  await expect(userRow(main, SEED.onlineManagerEmail)).toContainText('المتجر الإلكتروني', { timeout: 10_000 });

  await choosePreference(screen, 'اللغة', 'English');
  try {
    await expect(main.getByRole('heading', 'Users', { level: 1 })).toBeVisible();
    expect(await browser.evaluate(() => [document.documentElement.lang, document.documentElement.dir])).toEqual(['en', 'ltr']);
    await expect(main.getByRole('searchbox', 'Search by name, email or phone…')).toHaveValue(SEED.onlineManagerEmail);
    await expect(main.getByRole('combobox', 'Role').getByRole('option'))
      .toHaveText(['All roles', 'Stores Manager (0)', 'Online manager (1)', 'Store manager (0)']);
    await expect(main.getByRole('tab')).toHaveText(['Team 1', 'Customers']);
    await expect(main.getByRole('button', 'Add user')).toBeEnabled();
    await openAccount(main, browser, SEED.onlineManagerEmail);
    expect(await readDetails(browser)).toMatchObject({
      role: 'Online manager', state: 'Active', can: expect.stringContaining('Runs Online store'), facts: { 'User ID': expect.stringMatching(/^\d+$/) },
    });
    await expect(screen.getByTestId('account-panel')).toHaveAttribute('dir', 'ltr');
    await closeAccount(screen);
  } finally {
    await choosePreference(screen, 'Language', 'العربية');
  }
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible();
  expect(await browser.evaluate(() => document.documentElement.dir)).toBe('rtl');
});

// Creates this test's own store manager and branch through the admin API, so the seeded ones keep theirs.
async function seedBranch(browser, { managerEmail, managerLastName, branchName, branch }) {
  const [user] = await createAccounts(browser, [{ first_name: 'Card', last_name: managerLastName, email: managerEmail, role: 'store-manager' }]);
  const { store } = await adminSend(browser, 'POST', '/api/admin/stores', { ...branch, name: branchName, manager_id: user.store_manager_id, status: 'active' });
  return { storeId: store.id, storeManagerId: user.store_manager_id };
}

async function tapCenterOf(screen, locator) {
  const box = await locator.boundingBox();
  await screen.tapAt({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

// #331, #404: any part of a branch's row opens its panel, and its menu or the panel opens the edit form; stopping it
// only asks to confirm; cancel saves nothing; a save survives a reload.
test('an admin opens a branch from any part of its row, cancels an edit without saving, then saves', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const storeName = `E2E Card Branch ${stamp}`;
  const managerName = `Card Keeper ${stamp}`;
  const main = screen.getByRole('main');
  const saved = {
    description: 'Mosaic boxes and brass lamps',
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
  const bodies = [];
  await browser.route('**/api/admin/stores/**', async (route) => {
    if (route.request.method !== 'GET') {
      writes.push(`${route.request.method} ${route.request.url}`);
      bodies.push(route.request.postData);
    }
    await route.continue();
  });

  await app.open('/stores');
  const storeCard = branchRow(main, storeName);
  await expect(storeCard.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText(`${managerName}`);
  await expect(storeCard).toContainText('نشط');
  for (const label of ['المنتجات', 'طلبات للتجهيز', 'في الخزينة', 'مبيعات الشهر']) {
    await expect(main.getByRole('columnheader').filter({ hasText: label })).toBeVisible();
  }
  await expect(storeCard).toContainText('لا مبيعات بعد');

  const editDialog = screen.getByRole('dialog', `تعديل بيانات ${storeName}`);
  const expectSavedValues = async (values) => {
    await expect(editDialog.getByLabel('اسم المتجر')).toHaveValue(storeName);
    await expect(editDialog.getByLabel('وصف المتجر')).toHaveValue(values.description);
    await expect(editDialog.getByLabel('مدير المتجر')).toHaveValue(String(storeManagerId));
    await expect(editDialog.getByLabel('الحالة')).toHaveValue('active');
    // Owner decision 2026-12-20: a branch has no email field (nothing in the system uses one).
    await expect(editDialog.getByLabel('البريد الإلكتروني')).toHaveCount(0);
    await expect(editDialog.getByLabel('رقم الهاتف')).toHaveValue(values.phone);
    await expect(editDialog.getByLabel('العنوان الجغرافي')).toHaveValue(values.address);
  };
  const panel = screen.getByRole('dialog', storeName);
  const areas = [
    () => storeCard.getByRole('button', storeName).tap(),
    () => tapCenterOf(screen, storeCard.getByText('لا مبيعات بعد')),
    () => tapCenterOf(screen, storeCard.getByText(managerName)),
  ];
  for (const open of areas) {
    await open();
    await expect(panel.getByRole('region', 'من يديره')).toContainText(managerName);
    await expect(panel.getByRole('region', 'المكان والدوام')).toContainText(saved.address);
    await panel.getByRole('button', 'تعديل البيانات').tap();
    await expectSavedValues(saved);
    await editDialog.getByLabel('رقم الهاتف').fill('0990000000');
    await editDialog.getByRole('button', 'إلغاء').tap();
    await discardTyped(screen);
    // The panel is back as it was, with the saved phone.
    await expect(panel.getByRole('region', 'المكان والدوام')).toContainText(saved.phone);
    await panel.press('Escape');
    await expect(screen.getByRole('dialog')).toHaveCount(0);
  }
  expect(writes).toEqual([]);

  // Stopping it opens one confirmation and no edit form; cancelling it sends nothing.
  await pressInRowMenu(screen, storeCard, 'تعطيل المتجر');
  await expect(screen.getByRole('dialog')).toHaveCount(1);
  const confirm = screen.getByRole('dialog', 'تعطيل المتجر');
  await expect(confirm).toContainText(storeName);
  await confirm.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect(writes).toEqual([]);
  await expect(storeCard).toContainText('نشط');

  // Keyboard: Enter opens the row's menu at its first choice, and Enter there opens the same form.
  await rowMenu(storeCard).focus();
  await browser.keyboard.press('Enter');
  await expect(screen.getByRole('menuitem', 'تعديل البيانات')).toBeFocused();
  await browser.keyboard.press('Enter');
  await expect(editDialog).toBeVisible();
  await expectSavedValues(saved);

  const descriptionSize = () => browser.evaluate(() => {
    const field = document.querySelector('textarea[name="description"]');
    const style = getComputedStyle(field);
    const textHeight = field.clientHeight - parseFloat(style.paddingBlockStart) - parseFloat(style.paddingBlockEnd);
    return { lines: Math.round(textHeight / parseFloat(style.lineHeight)), resize: style.resize };
  });
  expect(await descriptionSize()).toEqual({ lines: 1, resize: 'none' });
  const edited = {
    description: 'Brass lamps only\nHandmade in Damascus\nAvailable in three sizes',
    phone: '0117778888',
    address: 'Straight Street, Damascus',
  };
  await editDialog.getByLabel('وصف المتجر').fill(edited.description);
  await expect.poll(descriptionSize).toEqual({ lines: 3, resize: 'none' });
  await editDialog.getByLabel('رقم الهاتف').fill(edited.phone);
  await editDialog.getByLabel('العنوان الجغرافي').fill(edited.address);
  const [update] = await Promise.all([
    browser.waitForResponse(/\/api\/admin\/stores\/\d+$/),
    editDialog.getByRole('button', 'حفظ التعديلات').tap(),
  ]);
  expect(update.status).toBe(200);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatch(/^PUT /);
  expect(JSON.parse(bodies[0])).not.toHaveProperty('email');

  await app.open('/stores');
  await expect(storeCard.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await pressInRowMenu(screen, storeCard, 'تعديل البيانات');
  await expectSavedValues(edited);
  await editDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute('**/api/admin/stores/**');

  // Disable the branch so later tests see only the seeded active locations.
  await pressInRowMenu(screen, storeCard, 'تعطيل المتجر');
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
});

// #404: how a branch does this month is the figure of the sales report, and its till that of the home. The test stack sold
// nothing in the shops this month, so the report's answer gets amounts here; the server's own sums have their PHP test.
test('a branch shows the sales of the report and the till of the home, and the arrow goes to the next one', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const panel = screen.getByRole('dialog');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/stores');
  await expect(branchRow(main, SEED.store)).toBeVisible({ timeout: 15_000 });
  const { report, tills } = await browser.evaluate(async () => {
    const read = async (path) => (await fetch(path, { credentials: 'include', headers: { Accept: 'application/json' } })).json();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(new Date());
    const [month, home] = await Promise.all([read(`/api/admin/reports/financial?from=${today.slice(0, 8)}01&to=${today}`), read('/api/admin/dashboard')]);
    const money = (amount) => Math.abs(Number(amount)).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: Number(amount) % 1 ? 2 : 0 });
    return { report: month, tills: Object.fromEntries(home.data.workbench.sites.map((site) => [site.store_name, money(site.treasury.calculated_balance)])) };
  });
  const sold = { 'Damascene Art Coast': ['1234.50', 7], 'Damascene Art Downtown': ['410.00', 3] };
  report.data.overview.sites = report.data.overview.sites
    .map((site) => (sold[site.store.name] ? { ...site, net_amount: sold[site.store.name][0], sales_count: sold[site.store.name][1] } : site))
    .sort((a, b) => Number(b.net_amount) - Number(a.net_amount));
  await browser.route('**/api/admin/reports/financial?*', (route) => route.fulfill({ status: 200, json: report }));

  await app.open('/stores');
  await expect(branchRow(main, 'Damascene Art Coast')).toContainText('$1,234.50', { timeout: 15_000 });
  await expect(branchRow(main, 'Damascene Art Downtown')).toContainText('$410');
  for (const name of Object.keys(sold)) await expect(branchRow(main, name)).toContainText(tills[name]);
  // The best seller of the month stands first.
  await expect(main.getByRole('row').nth(1)).toContainText('Damascene Art Coast');
  await branchRow(main, 'Damascene Art Coast').getByRole('button', 'Damascene Art Coast').tap();
  await expect(panel.getByRole('region', 'هذا الشهر')).toContainText('$1,234.50');
  await expect(panel.getByRole('region', 'هذا الشهر')).toContainText('7');
  await expect(panel.getByRole('region', 'اليوم')).toContainText(tills['Damascene Art Coast']);
  await expect(browser).toHaveURL(/[?&]branch=\d+/);
  await panel.getByRole('button', 'المتجر التالي').tap();
  await expect(panel.getByRole('heading', 'Damascene Art Coast')).toHaveCount(0);
  await panel.getByRole('button', 'تقرير مبيعاته').tap();
  await expect(browser).toHaveURL(/\/reports\?(?=.*from=)(?=.*storeId=\d+)/);
  await browser.unroute('**/api/admin/reports/financial?*');
});

test('the sales report of a disabled branch stands under its own name', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const address = /\/api\/admin\/stores(\?|$)/;
  await browser.route(address, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.stores.find((store) => store.name === 'Damascene Art Coast').status = 'disabled';
    await route.fulfill({ status: response.status, json: body });
  });
  await app.open('/stores');
  await branchRow(main, 'Damascene Art Coast').getByRole('button', 'Damascene Art Coast').tap({ timeout: 15_000 });
  const links = screen.getByRole('navigation', 'صفحات هذا الفرع');
  // The stock page knows working places only.
  await expect(links.getByRole('button')).toHaveText(['تقرير مبيعاته', 'كشف خزينته']);
  await links.getByRole('button', 'تقرير مبيعاته').tap();

  const chosen = () => browser.evaluate(() => document.querySelector<HTMLSelectElement>('main select[aria-label="المتجر"]')?.selectedOptions[0]?.textContent?.replace(/[\u2068\u2069]/g, ''));
  await expect.poll(chosen, { timeout: 15_000 }).toBe('Damascene Art Coast (معطّل)');
  await main.getByRole('tab', 'الخزينة').tap();
  await expect.poll(chosen, { timeout: 15_000 }).toBe('Damascene Art Coast (معطّل)');
  // Leaving it is a choice that works, and the disabled branch is not offered again.
  await main.getByLabel('المتجر', { exact: true }).selectOption({ value: '' });
  await expect(browser).not.toHaveURL(/storeId=/);
  await expect(main.getByLabel('المتجر', { exact: true })).not.toContainText('Damascene Art Coast');
  await browser.unroute(address);
});

test('the switch of a branch stops its products online and starts them again', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/stores');
  const online = main.getByRole('switch', `بيع منتجات ${SEED.store} أونلاين`);
  await expect(online).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
  const enabled = () => browser.evaluate(async (name) => (await (await fetch('/api/admin/online-catalog', { credentials: 'include', headers: { Accept: 'application/json' } })).json())
    .data.sources.find((source) => source.name === name).enabled, SEED.store);
  // Stopping a whole branch asks first; the safe answer changes nothing.
  await expect(online).toContainText('يبيع');
  await online.tap();
  const question = screen.getByRole('dialog', 'إيقاف البيع أونلاين');
  await expect(question).toContainText(SEED.store);
  await question.getByRole('button', 'إلغاء').tap();
  await expect(online).toHaveAttribute('aria-checked', 'true');
  expect(await enabled()).toBe(true);
  await online.tap();
  await question.getByRole('button', 'إيقاف').tap();
  await expect(online).toHaveAttribute('aria-checked', 'false');
  await expect.poll(enabled).toBe(false);
  // Selling again takes one press.
  await expect(online).toBeEnabled();
  await online.tap();
  await expect(online).toHaveAttribute('aria-checked', 'true');
  await expect.poll(enabled).toBe(true);

  // The same switch at the foot of the products page asks the same question.
  await app.open('/products');
  const foot = main.getByRole('switch', `ظهور كل منتجات ${SEED.store} أونلاين`);
  await expect(foot).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
  await foot.tap();
  await expect(question).toContainText(SEED.store);
  await question.getByRole('button', 'إلغاء').tap();
  await expect(question).toHaveCount(0);
  await expect(foot).toHaveAttribute('aria-checked', 'true');
  expect(await enabled()).toBe(true);
  await foot.tap();
  await question.getByRole('button', 'إيقاف').tap();
  await expect(question).toHaveCount(0);
  await expect(foot).toHaveAttribute('aria-checked', 'false');
  await expect.poll(enabled).toBe(false);
  await foot.tap();
  await expect(foot).toHaveAttribute('aria-checked', 'true');
  await expect.poll(enabled).toBe(true);
});

// #334: the status requests of a branch's menu to /api/admin/stores/{id}/status, as `POST <url> <body>`.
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
test('an admin disables and re-enables a branch from its menu, once per confirm', { session: 'admin' }, async ({ app, browser, screen }) => {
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
  const storeCard = branchRow(main, storeName);
  const otherCard = branchRow(main, otherName);
  await expect(storeCard.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(storeCard).toContainText('نشط');
  const menu = rowMenu(storeCard);
  const menuBox = await menu.boundingBox();
  expect([Math.round(menuBox.width), Math.round(menuBox.height)]).toEqual([32, 32]);

  const editDialog = screen.getByRole('dialog', `تعديل بيانات ${storeName}`);
  const disableDialog = screen.getByRole('dialog', 'تعطيل المتجر');
  const expectOnlyConfirm = async (confirm) => {
    await expect(screen.getByRole('dialog')).toHaveCount(1);
    await expect(confirm).toContainText(storeName);
    await expect(editDialog).toHaveCount(0);
  };

  // Cancel, the X and Escape each close the confirmation without a request.
  await pressInRowMenu(screen, storeCard, 'تعطيل المتجر');
  await expectOnlyConfirm(disableDialog);
  await disableDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await pressInRowMenu(screen, storeCard, 'تعطيل المتجر');
  await expectOnlyConfirm(disableDialog);
  await disableDialog.getByRole('button', 'إغلاق').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // Keyboard: the menu shows its focus ring, and the arrow goes from the edit to the stop, which says so in words.
  await menu.focus();
  await browser.keyboard.press('Shift+Tab');
  await browser.keyboard.press('Tab');
  await expect(menu).toBeFocused();
  const ring = await browser.evaluate(() => {
    const style = getComputedStyle(document.activeElement);
    return { outline: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(ring.outline).not.toBe('none');
  expect(ring.width).toBeGreaterThan(0);
  await browser.keyboard.press('Enter');
  await expect(screen.getByRole('menuitem', 'تعديل البيانات')).toBeFocused();
  await browser.keyboard.press('ArrowDown');
  await expect(screen.getByRole('menuitem', 'تعطيل المتجر')).toBeFocused();
  await browser.keyboard.press('Enter');
  await expectOnlyConfirm(disableDialog);
  await browser.keyboard.press('Escape');
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect(requests).toEqual([]);
  await expect(storeCard).toContainText('نشط');

  // Disable: two clicks on «تعطيل» still send one request, for this branch only.
  await pressInRowMenu(screen, storeCard, 'تعطيل المتجر');
  await expectOnlyConfirm(disableDialog);
  await Promise.all([
    browser.waitForResponse(/\/api\/admin\/stores\/\d+\/status$/),
    clickTwiceAtOnce(browser, 'تعطيل'),
  ]);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatch(statusUrl);
  expect(JSON.parse(requests[0].split(' ').slice(1).join(' '))).toEqual({ status: 'disabled' });
  await expect(otherCard).toContainText('نشط');

  await app.open('/stores');
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 15_000 });

  // Re-enable through «تفعيل المتجر»: again one request, and the result survives a reload.
  await pressInRowMenu(screen, storeCard, 'تفعيل المتجر');
  const enableDialog = screen.getByRole('dialog', 'تفعيل المتجر');
  await expectOnlyConfirm(enableDialog);
  await expect(enableDialog).toContainText(`تفعيل متجر «${storeName}»`);
  await Promise.all([
    browser.waitForResponse(/\/api\/admin\/stores\/\d+\/status$/),
    clickTwiceAtOnce(browser, 'تفعيل'),
  ]);
  await expect(storeCard).toContainText('نشط', { timeout: 10_000 });
  expect(requests).toHaveLength(2);
  expect(requests[1]).toMatch(statusUrl);
  expect(JSON.parse(requests[1].split(' ').slice(1).join(' '))).toEqual({ status: 'active' });

  await app.open('/stores');
  await expect(storeCard).toContainText('نشط', { timeout: 15_000 });
  await expect(otherCard).toContainText('نشط');
  expect(requests).toHaveLength(2);
  await browser.unroute('**/api/admin/stores/*/status');

  // Leave only the seeded branches active for later tests.
  for (const name of [storeName, otherName]) {
    await pressInRowMenu(screen, branchRow(main, name), 'تعطيل المتجر');
    await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
    await expect(branchRow(main, name).getByText('معطّل')).toBeVisible({ timeout: 10_000 });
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
  const storeCard = branchRow(main, storeName);
  await expect(storeCard.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await pressInRowMenu(screen, storeCard, 'تعطيل المتجر');
  const confirm = screen.getByRole('dialog', 'تعطيل المتجر');
  await confirm.getByRole('button', 'تعطيل').tap();

  const failure = screen.getByRole('alert').filter({ hasText: 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.' });
  await expect(failure).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText('Unable to update store status right now.')).toHaveCount(0);
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تعطيل المتجر' })).toHaveCount(0);
  // Roles see only the open window, so the row behind it is read by its element.
  const cardBehind = browser.locator('main tbody tr').filter({ hasText: storeName });
  await expect(cardBehind).toContainText('نشط');
  await expect(cardBehind).not.toContainText('معطّل');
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
});

// #334: in English, dark mode and on a phone the menu names the action and the branch,
// opens only its confirmation, and the page has no sideways scroll.
test('the menu of a branch speaks English in dark mode on a phone', { session: 'admin' }, async ({ app, browser, screen }) => {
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
  await expect(branchRow(main, storeName).getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await choosePreference(screen, 'اللغة', 'English');
  try {
    await choosePreference(screen, 'Appearance', 'Dark');
    const storeCard = branchRow(main, storeName);
    await expect(main.getByRole('heading', 'Stores', { level: 1 })).toBeVisible();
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

    // 32px with a mouse, 44px under a finger.
    const box = await rowMenu(storeCard).boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(32);
    await pressInRowMenu(screen, storeCard, 'Disable store');
    const confirm = screen.getByRole('dialog', 'Disable store');
    await expect(screen.getByRole('dialog')).toHaveCount(1);
    await expect(confirm).toContainText(storeName);
    await confirm.getByRole('button', 'Disable').tap();
    await expect(storeCard.getByText('Disabled')).toBeVisible({ timeout: 10_000 });
    await pressInRowMenu(screen, storeCard, 'Enable store');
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
  await expect(main.getByRole('table')).toHaveCount(0);
  storesFail = false;
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  const storeCard = branchRow(main, SEED.store);
  await expect(storeCard.getByRole('button', SEED.store)).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('alert')).toHaveCount(0);
  await browser.unroute('**/api/admin/stores');

  // A refused save: the server answers 422 on the phone; the dialog keeps every typed value.
  const puts = [];
  await browser.route('**/api/admin/stores/*', async (route) => {
    if (route.request.method !== 'PUT') {
      await route.continue();
      return;
    }
    puts.push(route.request.postData);
    await route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: { phone: ['The phone field must not be greater than 255 characters.'] } } });
  });
  await pressInRowMenu(screen, storeCard, 'تعديل البيانات');
  const editDialog = screen.getByRole('dialog', `تعديل بيانات ${SEED.store}`);
  await editDialog.getByLabel('رقم الهاتف').fill('0119990000');
  await editDialog.getByLabel('العنوان الجغرافي').fill('Refused address');
  await editDialog.getByRole('button', 'حفظ التعديلات').doubleTap();
  await expect(editDialog.getByText('القيمة غير مقبولة، راجعها')).toBeVisible({ timeout: 10_000 });
  await expect(editDialog).toBeVisible();
  await expect(editDialog.getByLabel('رقم الهاتف')).toHaveValue('0119990000');
  await expect(editDialog.getByLabel('العنوان الجغرافي')).toHaveValue('Refused address');
  expect(puts).toHaveLength(1);
  await editDialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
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
  await expect(storeCard.getByRole('button', SEED.store)).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', 'إضافة متجر جديد').tap();
  const addDialog = screen.getByRole('dialog', 'إضافة متجر جديد');
  await expect(addDialog.getByLabel('مدير المتجر')).toContainText('لا يوجد مدراء متاجر، أضف مديرًا من إدارة المستخدمين');
  await addDialog.getByLabel('اسم المتجر').fill('Branch without a manager');
  await addDialog.getByRole('button', 'إضافة المتجر').tap();
  await expect(addDialog.getByText('اختر مدير المتجر')).toBeVisible();
  await expect(addDialog.getByLabel('اسم المتجر')).toHaveValue('Branch without a manager');
  await addDialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute('**/api/admin/users?*');

  // Phone width: no sideways scroll, and «إضافة متجر جديد» fills its own line.
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/stores');
  await expect(storeCard.getByRole('button', SEED.store)).toBeVisible({ timeout: 15_000 });
  await expectRtlViewport(browser, 390);
  const addBox = await main.getByRole('button', 'إضافة متجر جديد').boundingBox();
  const cardBox = await storeCard.boundingBox();
  expect(addBox.width).toBeGreaterThan(cardBox.width * 0.8);
});

// #333: reads each account's saved status through GET /api/admin/users/{id}.
async function savedStatuses(browser, ids) {
  return browser.evaluate(async (list) => Object.fromEntries(await Promise.all(list.map(async (id) => {
    const response = await fetch(`/api/admin/users/${id}`, { credentials: 'include', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`GET /api/admin/users/${id} ${response.status}`);
    return [id, (await response.json()).data.user.status];
  }))), ids);
}

// #333: records every POST /api/admin/users/{id}/status. `hold` keeps the requests waiting until it resolves;
// ids in `fail` get a 500 and never reach the server.
async function routeStatusWrites(browser) {
  const control = { posts: [], hold: null, fail: new Set() };
  await browser.route(/\/api\/admin\/users\/\d+\/status$/, async (route) => {
    const id = Number(route.request.url.match(/users\/(\d+)\/status$/)?.[1]);
    control.posts.push({ id, status: JSON.parse(route.request.postData || '{}').status });
    if (control.hold) await control.hold;
    if (control.fail.has(id)) return route.fulfill({ status: 500, json: { message: 'Server error.' } });
    return route.continue();
  });
  return control;
}

function held() {
  let release = () => {};
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

// #333, #404: an account is stopped only after the question that says what ends; a failure shows no success and no
// unsaved status and leaves the question to be answered again; a second press while the change runs sends nothing more.
test('an admin disables an account after a question and enables it at once, and a failed or repeated change saves nothing extra', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const tag = `Single${stamp}`;
  const main = screen.getByRole('main');
  const nameOf = (n) => `Nour ${tag} ${n}`;
  const emailOf = (n) => `e2e-single-${stamp}-${n}@example.com`;
  const rowOf = (n) => userRow(main, emailOf(n));

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const [first, second] = await createAccounts(browser, [1, 2].map((n) => ({
    first_name: 'Nour', last_name: `${tag} ${n}`, email: emailOf(n), role: 'customers',
  })));
  const writes = await routeStatusWrites(browser);
  const openUsers = async () => {
    await app.open(`/users?role=customers&q=${tag}`);
    await expect(main.getByRole('row').filter({ hasText: tag })).toHaveCount(2, { timeout: 15_000 });
  };

  // The question names what ends. «تراجع» sends nothing, and the focus returns to the row's menu.
  await openUsers();
  await chooseInRow(screen, main, emailOf(1), 'تعطيل الحساب');
  const question = screen.getByRole('dialog', `تعطيل حساب ${nameOf(1)}`);
  await expect(question.getByRole('listitem')).toHaveText(['يُسجَّل خروجه من كل جهاز في الحال.', 'لا يستطيع الدخول حتى تفعّل الحساب من جديد.', 'طلباته الجارية تبقى كما هي.']);
  await expect(question.getByRole('button', 'تراجع')).toBeFocused();
  await question.getByRole('button', 'تراجع').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(rowOf(1).getByRole('button', /^خيارات /)).toBeFocused();
  expect(writes.posts).toEqual([]);

  // A refused change shows its error and no success, and the question can be answered again.
  writes.fail.add(first.id);
  await chooseInRow(screen, main, emailOf(1), 'تعطيل الحساب');
  await confirmDisable(screen, nameOf(1));
  await expect(screen.getByRole('alert').filter({ hasText: 'حدث خطأ في الخادم' })).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تعطيل حساب' })).toHaveCount(0);
  await expect(question).toBeVisible();
  expect(await savedStatuses(browser, [first.id])).toEqual({ [first.id]: 'active' });
  writes.fail.clear();
  writes.posts.length = 0;

  // Only this account's status is sent and saved.
  await confirmDisable(screen, nameOf(1));
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تعطيل حساب' })).toContainText(nameOf(1));
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await expect(rowOf(1)).toContainText('معطّل', { timeout: 10_000 });
  await expect(rowOf(2)).toContainText('نشط');
  expect(writes.posts).toEqual([{ id: first.id, status: 'disabled' }]);
  expect(await savedStatuses(browser, [first.id, second.id])).toEqual({ [first.id]: 'disabled', [second.id]: 'active' });

  // Enabling needs no question. While it runs the action is off, so a second press sends nothing.
  await openUsers();
  await openAccount(main, browser, emailOf(1));
  await expect.poll(() => readDetails(browser)).toMatchObject({ state: expect.stringContaining('معطّل') });
  const gate = held();
  writes.hold = gate.promise;
  writes.posts.length = 0;
  const enable = screen.getByTestId('account-panel').getByRole('button', 'تفعيل الحساب');
  await enable.doubleTap();
  await expect(enable).toBeDisabled();
  gate.release();
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تفعيل حساب' })).toContainText(nameOf(1), { timeout: 10_000 });
  await expect.poll(() => readDetails(browser), { timeout: 10_000 }).toMatchObject({ title: nameOf(1), state: 'نشط' });
  expect(writes.posts).toEqual([{ id: first.id, status: 'active' }]);
  expect(await savedStatuses(browser, [first.id, second.id])).toEqual({ [first.id]: 'active', [second.id]: 'active' });
  await browser.unroute(/\/api\/admin\/users\/\d+\/status$/);
});

// #404: before a manager is stopped, the question counts what ends (sessions, paired phones) and names what waits there.
test('stopping a branch manager says which store stays without anybody and what waits in it', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const email = 'manager1@example.com';
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/users');
  await expect(userRow(main, email)).toBeVisible({ timeout: 15_000 });
  const store = (await browser.evaluate(async (wanted) => {
    const { data } = await (await fetch('/api/admin/users', { headers: { Accept: 'application/json' } })).json();
    return data.users.find((user) => user.email === wanted).store.name;
  }, email));
  await browser.route(/\/api\/admin\/users\/\d+\/disable-impact$/, (route) => route.fulfill({ status: 200, json: { data: { impact: {
    open_sessions: 2, paired_phones: 1, waiting: { orders_awaiting_handoff: 3, branch_settlements_awaiting_receipt: 0 },
  } } } }));
  await chooseInRow(screen, main, email, 'تعطيل الحساب');
  const question = screen.getByRole('dialog', /^تعطيل حساب /);
  await expect(question.getByRole('listitem')).toHaveText([
    'يُسجَّل خروجه من كل جهاز في الحال (جلساته المفتوحة الآن: 2).',
    'لا يستطيع الدخول حتى تفعّل الحساب من جديد.',
    'تنفصل الهواتف المقترنة بصندوق البيع (عددها الآن: 1)، ويلزم ربطها من جديد بعد التفعيل.',
    `يبقى ${store} باسمه، ولا أحد غيره يستطيع فتح صفحاته حتى تعيّن له مديراً آخر.`,
  ]);
  await expect(question.getByText('ينتظره هناك الآن: للتجهيز والتسليم للأونلاين (3)')).toBeVisible();
  await expectRtlViewport(browser, 390);
  await question.getByRole('button', 'تراجع').tap();

  // Without the numbers the sentences that are always true stay.
  await browser.unroute(/\/api\/admin\/users\/\d+\/disable-impact$/);
  await browser.route(/\/api\/admin\/users\/\d+\/disable-impact$/, (route) => route.fulfill({ status: 500, json: {} }));
  await chooseInRow(screen, main, email, 'تعطيل الحساب');
  await expect(question.getByRole('listitem')).toHaveCount(3);
  await expect(question.getByRole('button', 'تعطيل الحساب')).toBeEnabled();
  await question.getByRole('button', 'تراجع').tap();
  await browser.unroute(/\/api\/admin\/users\/\d+\/disable-impact$/);
});

// #333: the bulk bar counts the selection and clears it; a bulk change goes only to selected accounts in the
// results whose status differs, reports failures out of the real attempts, re-reads and clears the selection,
// and repeated clicks while it runs send nothing more.
test('an admin enables and disables selected accounts, with a partial failure summary and no repeated sends', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const tag = `Bulk${stamp}`;
  const main = screen.getByRole('main');
  const emailOf = (n) => `e2e-bulk-${stamp}-${n}@example.com`;
  const rowOf = (n) => main.getByRole('row').filter({ hasText: emailOf(n) });
  const bulkCount = main.getByText(/^المختار: /);

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  // 1, 2 and 4 start disabled. The outsider has another name, so the search leaves it out.
  const accounts = await createAccounts(browser, [1, 2, 3, 4, 5, 6].map((n) => ({
    first_name: 'Lama', last_name: `${tag} ${n}`, email: emailOf(n), role: 'customers',
    status: [1, 2, 4].includes(n) ? 'disabled' : 'active',
  })));
  const [outsider] = await createAccounts(browser, [{
    first_name: 'Lama', last_name: `Outside ${stamp}`, email: `e2e-bulk-outside-${stamp}@example.com`, role: 'customers',
  }]);
  const id = (n) => accounts[n - 1].id;
  const writes = await routeStatusWrites(browser);

  await app.open(`/users?role=customers&q=${tag}`);
  await expect(main.getByRole('row').filter({ hasText: tag })).toHaveCount(6, { timeout: 15_000 });

  // The bar shows the count and clears the selection without sending anything.
  await rowOf(1).getByRole('checkbox').check();
  await rowOf(2).getByRole('checkbox').check();
  await expect(bulkCount).toBeVisible();
  await expect(bulkCount).toHaveText('المختار: حسابان');
  await main.getByRole('button', 'إلغاء التحديد').tap();
  await expect(bulkCount).toHaveCount(0);
  await expect(rowOf(1).getByRole('checkbox')).not.toBeChecked();
  await expect(rowOf(2).getByRole('checkbox')).not.toBeChecked();
  expect(writes.posts).toEqual([]);

  // Both accounts are already disabled. Report that there is no work, without a status write.
  for (const n of [1, 2]) await rowOf(n).getByRole('checkbox').check();
  await main.getByRole('button', 'تعطيل').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'لا توجد حسابات بحاجة إلى تحديث' })).toBeVisible();
  await expect(bulkCount).toHaveCount(0);
  for (const n of [1, 2]) await expect(rowOf(n).getByRole('checkbox')).not.toBeChecked();
  expect(writes.posts).toEqual([]);

  // Full success: enable 1, 2 and 3; only 1 and 2 differ from the target, so only they are sent.
  for (const n of [1, 2, 3]) await rowOf(n).getByRole('checkbox').check();
  await expect(bulkCount).toHaveText('المختار: 3 حسابات');
  await main.getByRole('button', 'تفعيل').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تحديث' })).toContainText('تم تحديث حسابين', { timeout: 10_000 });
  await expect(bulkCount).toHaveCount(0);
  for (const n of [1, 2, 3]) await expect(rowOf(n)).toContainText('نشط');
  await expect(rowOf(4)).toContainText('معطّل');
  expect(writes.posts.map((post) => post.id).sort()).toEqual([id(1), id(2)].sort());
  expect(writes.posts.every((post) => post.status === 'active')).toBe(true);

  // Partial failure: disable 1, 2, 4 and 5 (4 is already disabled), with 2 refused by the server. The
  // requests wait until a second click has been tried; 6 is not selected and the outsider is outside the search.
  writes.posts.length = 0;
  writes.fail.add(id(2));
  const gate = held();
  writes.hold = gate.promise;
  for (const n of [1, 2, 4, 5]) await rowOf(n).getByRole('checkbox').check();
  await expect(bulkCount).toHaveText('المختار: 4 حسابات');
  await main.getByRole('button', 'تعطيل').tap();
  const question = screen.getByRole('dialog', 'تعطيل الحسابات المختارة (3)');
  await expect(question.getByRole('listitem')).toHaveText([5, 2, 1].map((n) => `Lama ${tag} ${n}`));
  const disable = question.getByRole('button', 'تعطيل الحسابات');
  await disable.doubleTap();
  await expect(disable).toBeDisabled();
  gate.release();
  await expect(screen.getByRole('alert').filter({ hasText: 'تعذّر تحديث' })).toContainText('تعذّر تحديث 1 من 3 حسابات', { timeout: 10_000 });
  expect(writes.posts.map((post) => post.id).sort()).toEqual([id(1), id(2), id(5)].sort());
  expect(writes.posts.every((post) => post.status === 'disabled')).toBe(true);
  // The saved statuses are read again and the selection is gone.
  await expect(bulkCount).toHaveCount(0);
  for (const n of [1, 4, 5]) await expect(rowOf(n)).toContainText('معطّل');
  for (const n of [2, 3, 6]) await expect(rowOf(n)).toContainText('نشط');
  for (const n of [1, 2, 4, 5]) await expect(rowOf(n).getByRole('checkbox')).not.toBeChecked();
  expect(await savedStatuses(browser, [...accounts.map((account) => account.id), outsider.id])).toEqual({
    [id(1)]: 'disabled', [id(2)]: 'active', [id(3)]: 'active', [id(4)]: 'disabled', [id(5)]: 'disabled', [id(6)]: 'active',
    [outsider.id]: 'active',
  });
  await browser.unroute(/\/api\/admin\/users\/\d+\/status$/);
});

// #333: reset password opens for the chosen account; cancel and a mismatched confirmation send nothing; after
// a reset the new password signs in, the old one is refused, and no response carries the password.
test('an admin resets a customer password: cancel and a mismatch change nothing, then only the new password works', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const email = `e2e-reset-${stamp}@example.com`;
  const fullName = `Reem Reset ${stamp}`;
  const newPassword = `Fresh-${stamp}`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await createAccounts(browser, [{ first_name: 'Reem', last_name: `Reset ${stamp}`, email, role: 'customers' }]);
  const resets = [];
  await browser.route(/\/api\/admin\/users\/\d+\/reset-password$/, async (route) => {
    resets.push(route.request.url);
    await route.continue();
  });

  await app.open(`/users?role=customers&q=${email}`);
  await expect(userRow(main, email)).toBeVisible({ timeout: 15_000 });
  const openReset = async () => {
    await chooseInRow(screen, main, email, 'إعادة تعيين كلمة المرور');
    const dialog = screen.getByRole('dialog', 'إعادة تعيين كلمة المرور');
    await expect(dialog).toContainText(fullName);
    await expect(dialog).toContainText(email);
    await expect(dialog).toContainText('يُسجَّل خروجه من كل جهاز في الحال');
    return dialog;
  };

  // Cancel sends nothing.
  let dialog = await openReset();
  await dialog.getByLabel('كلمة المرور الجديدة').fill(newPassword);
  await dialog.getByLabel('تأكيد كلمة المرور').fill(newPassword);
  await dialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // A mismatched confirmation is refused under its field and sends nothing.
  dialog = await openReset();
  await dialog.getByLabel('كلمة المرور الجديدة').fill(newPassword);
  await dialog.getByLabel('تأكيد كلمة المرور').fill(`${newPassword}-typo`);
  await dialog.getByRole('button', 'إعادة التعيين').tap();
  await expect(dialog.getByText('كلمتا المرور غير متطابقتين')).toBeVisible();
  await expect(dialog).toBeVisible();
  expect(resets).toEqual([]);
  // The old password still signs in.
  await signInCustomer(app.baseUrl, email, 'password123');

  // The reset itself: one request, and its response never holds the password.
  await dialog.getByLabel('تأكيد كلمة المرور').fill(newPassword);
  const [response] = await Promise.all([
    browser.waitForResponse(/\/api\/admin\/users\/\d+\/reset-password$/),
    dialog.getByRole('button', 'إعادة التعيين').tap(),
  ]);
  expect(response.status).toBe(200);
  expect(await response.text()).not.toContain(newPassword);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تعيين كلمة مرور جديدة' })).toContainText(fullName);
  expect(resets).toHaveLength(1);
  await browser.unroute(/\/api\/admin\/users\/\d+\/reset-password$/);

  await signInCustomer(app.baseUrl, email, newPassword);
  const oldPassword = await signInCustomer(app.baseUrl, email, 'password123').then(() => 'signed in', (error) => error.message);
  expect(oldPassword).toContain('(401)');
});

// #332: records each create or edit request the users page sends, holding the next one until `release` is called.
async function recordUserWrites(browser) {
  const writes = [];
  let release = () => {};
  let held = null;
  const pattern = /\/api\/admin\/users(?:\/\d+)?(?:\?|$)/;
  await browser.route(pattern, async (route) => {
    const { method, postData } = route.request;
    if (method !== 'POST' && method !== 'PUT') {
      await route.continue();
      return;
    }
    writes.push({ method, body: JSON.parse(postData || '{}') });
    if (held) await held;
    await route.continue();
  });
  return {
    writes,
    hold() {
      held = new Promise((resolve) => { release = resolve; });
    },
    release() {
      held = null;
      release();
    },
    stop: () => browser.unroute(pattern),
  };
}

test('an admin adds an account, finds it, edits only that account and sees the edit after a reload', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const tag = `Form${stamp}`;
  const email = `e2e-form-${stamp}@example.com`;
  const decoyEmail = `e2e-form-decoy-${stamp}@example.com`;
  const main = screen.getByRole('main');
  const search = main.getByRole('searchbox', SEARCH);
  const added = screen.getByRole('alert').filter({ hasText: 'تمت إضافة المستخدم' });

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // An empty form; the request is held so the form shows it is busy and no success shows before the save.
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const addDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  // Reading a password field's value (`toHaveValue` included) is POLICY_DENIED in e2e (.agents/skills/e2e/references/debugging.md,
  // error codes table), so only the other fields are checked empty.
  for (const label of ['الاسم الأول', 'اسم العائلة', 'البريد الإلكتروني', 'رقم الهاتف', 'الدور']) {
    await expect(addDialog.getByLabel(label)).toHaveValue('');
  }
  await expect(addDialog.getByLabel('الحالة')).toHaveValue('active');
  await addDialog.getByLabel('الاسم الأول').fill('Rania');
  await addDialog.getByLabel('اسم العائلة').fill(tag);
  await addDialog.getByLabel('البريد الإلكتروني').fill(email);
  await addDialog.getByLabel('رقم الهاتف').fill('0944332001');
  await addDialog.getByLabel('كلمة المرور').fill('password123');
  await addDialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  await addDialog.getByLabel('الدور').selectOption('عميل');
  const writes = await recordUserWrites(browser);
  writes.hold();
  const created = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await addDialog.getByRole('button', 'إضافة المستخدم').tap();
  await expect(addDialog.getByRole('button', 'إضافة المستخدم')).toBeDisabled();
  await addDialog.getByLabel('البريد الإلكتروني').press('Enter');
  await expect(added).toHaveCount(0);
  expect(writes.writes).toHaveLength(1);
  writes.release();
  expect((await created).status).toBe(201);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(added).toContainText(`Rania ${tag}`);
  expect(writes.writes).toHaveLength(1);
  expect(writes.writes[0].body).toMatchObject({ first_name: 'Rania', last_name: tag, email, phone: '0944332001', role: 'customers', status: 'active' });
  await writes.stop();

  // A second account created after it, so the search shows the new account second.
  await createAccounts(browser, [{ first_name: 'Decoy', last_name: tag, email: decoyEmail, phone: '0944332002', role: 'customers' }]);
  await app.open(`/users?role=customers&q=${tag}`);
  await expect(main.getByRole('row').filter({ hasText: tag })).toHaveCount(2, { timeout: 15_000 });
  await openAccount(main, browser, email);
  expect(await readDetails(browser)).toMatchObject({ title: `Rania ${tag}`, role: 'عميل', contacts: [email, '0944332001'] });

  // The edit form holds this account only and asks for no new password; closing drops unsaved changes.
  // It opens from the panel, which waits under it with the same account.
  const editFromPanel = () => screen.getByTestId('account-panel').getByRole('button', 'تعديل البيانات').tap();
  await editFromPanel();
  const editDialog = screen.getByRole('dialog', 'تعديل بيانات المستخدم');
  await expect(editDialog.getByLabel('الاسم الأول')).toHaveValue('Rania');
  await expect(editDialog.getByLabel('البريد الإلكتروني')).toHaveValue(email);
  await expect(editDialog.getByLabel('رقم الهاتف')).toHaveValue('0944332001');
  await expect(editDialog.getByLabel('الدور')).toHaveValue('customers');
  await expect(editDialog.getByLabel(/كلمة المرور/)).toHaveCount(0);
  await editDialog.getByLabel('اسم العائلة').fill(`Discarded ${stamp}`);
  await editDialog.getByLabel('رقم الهاتف').fill('');
  await editDialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(editDialog).toHaveCount(0);
  await editFromPanel();
  await expect(editDialog.getByLabel('اسم العائلة')).toHaveValue(tag);
  await expect(editDialog.getByLabel('رقم الهاتف')).toHaveValue('0944332001');

  // Save a new last name and a cleared phone.
  await editDialog.getByLabel('اسم العائلة').fill(`${tag} Edited`);
  await editDialog.getByLabel('رقم الهاتف').fill('');
  const saved = browser.waitForResponse(/\/api\/admin\/users\/\d+(?:\?|$)/);
  await editDialog.getByRole('button', 'حفظ التعديلات').tap();
  expect((await saved).status).toBe(200);
  await expect(editDialog).toHaveCount(0, { timeout: 10_000 });
  await expect(screen.getByRole('alert').filter({ hasText: 'تم حفظ تعديلات المستخدم' })).toBeVisible();
  // The panel shows what was saved.
  await expect.poll(() => readDetails(browser), { timeout: 10_000 }).toMatchObject({ title: `Rania ${tag} Edited`, contacts: [email] });

  // After a reload: the edit stayed, the phone stays empty, and the other account kept its values.
  await app.open(`/users?role=customers&q=${tag}`);
  await expect(main.getByRole('row').filter({ hasText: tag })).toHaveCount(2, { timeout: 15_000 });
  await editFromRow(screen, main, email);
  await expect(editDialog.getByLabel('اسم العائلة')).toHaveValue(`${tag} Edited`);
  await expect(editDialog.getByLabel('رقم الهاتف')).toHaveValue('');
  await editDialog.getByRole('button', 'إلغاء').tap();
  await openAccount(main, browser, decoyEmail);
  expect(await readDetails(browser)).toMatchObject({ title: `Decoy ${tag}`, contacts: [decoyEmail, '0944332002'] });
});

test('the user form keeps a refused entry, names each field error in the staff language and saves the correction', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const email = `e2e-refused-${stamp}@example.com`;
  const main = screen.getByRole('main');
  const writes = await recordUserWrites(browser);

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const dialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await dialog.getByLabel('الاسم الأول').fill('Refused');
  await dialog.getByLabel('اسم العائلة').fill(`Entry ${stamp}`);
  await dialog.getByLabel('البريد الإلكتروني').fill(SEED.customerEmail);
  await dialog.getByLabel('كلمة المرور').fill('short');
  await dialog.getByLabel('تأكيد كلمة المرور').fill('other');
  await dialog.getByLabel('الدور').selectOption('عميل');

  // A short or mismatched password is named under its field and nothing is sent.
  await dialog.getByRole('button', 'إضافة المستخدم').tap();
  await expect(dialog.getByText('كلمة المرور يجب أن تكون 8 أحرف على الأقل')).toBeVisible();
  await expect(dialog.getByText('كلمتا المرور غير متطابقتين')).toBeVisible();
  expect(writes.writes).toHaveLength(0);

  // The server refuses the taken email: the error stays under the email, the form keeps every entry, and no success shows.
  await dialog.getByLabel('كلمة المرور').fill('password123');
  await dialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  const refused = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await dialog.getByRole('button', 'إضافة المستخدم').tap();
  expect((await refused).status).toBe(422);
  await expect(dialog.getByText('هذا البريد مستخدم لحساب آخر')).toBeVisible();
  await expect(screen.getByRole('alert').filter({ hasText: 'بعض الحقول غير صالحة' })).toContainText('بعض الحقول غير صالحة، راجعها ثم أعد المحاولة.');
  await expect(screen.getByRole('alert').filter({ hasText: 'تمت إضافة المستخدم' })).toHaveCount(0);
  await expect(dialog.getByLabel('الاسم الأول')).toHaveValue('Refused');
  await expect(dialog.getByLabel('اسم العائلة')).toHaveValue(`Entry ${stamp}`);
  await expect(dialog.getByLabel('البريد الإلكتروني')).toHaveValue(SEED.customerEmail);
  await expect(dialog.getByLabel('الدور')).toHaveValue('customers');
  await expect(dialog.getByRole('button', 'إضافة المستخدم')).toBeEnabled();

  // Correcting the email clears its error, and the save goes through.
  await dialog.getByLabel('البريد الإلكتروني').fill(email);
  await expect(dialog.getByText('هذا البريد مستخدم لحساب آخر')).toHaveCount(0);
  const created = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await dialog.getByRole('button', 'إضافة المستخدم').tap();
  expect((await created).status).toBe(201);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(screen.getByRole('alert').filter({ hasText: 'تمت إضافة المستخدم' })).toBeVisible();
  expect(writes.writes).toHaveLength(2);
  await writes.stop();
  await main.getByRole('searchbox', SEARCH).fill(email);
  await expect(main.getByRole('row').filter({ hasText: email })).toHaveCount(1);

  // The same refusal in English.
  await choosePreference(screen, 'اللغة', 'English');
  try {
    await main.getByRole('button', 'Add user').tap();
    const english = screen.getByRole('dialog', 'Add user');
    await expect(english.getByLabel('Role').getByRole('option'))
      .toHaveText(['Select a role', 'Stores Manager', 'Online manager', 'Store manager', 'Customer']);
    await english.getByLabel('First name').fill('Refused');
    await english.getByLabel('Last name').fill(`English ${stamp}`);
    await english.getByLabel('Email').fill(email);
    await english.getByLabel('Password').fill('password123');
    await english.getByLabel('Confirm password').fill('password124');
    await english.getByLabel('Role').selectOption('Customer');
    await english.getByRole('button', 'Add user').tap();
    await expect(english.getByText('Passwords do not match')).toBeVisible();
    await english.getByLabel('Confirm password').fill('password123');
    const englishRefused = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
    await english.getByRole('button', 'Add user').tap();
    expect((await englishRefused).status).toBe(422);
    await expect(english.getByText('This email is already in use')).toBeVisible();
    await expect(english.getByLabel('Last name')).toHaveValue(`English ${stamp}`);
    await english.getByRole('button', 'Cancel').tap();
    await discardTyped(screen, true);
    await expect(screen.getByRole('dialog')).toHaveCount(0);
  } finally {
    await choosePreference(screen, 'Language', 'العربية');
  }
});

test('only a store manager picks a branch, the online manager sees the automatic link, and no earlier branch reaches another role', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const email = `e2e-roles-${stamp}@example.com`;
  const main = screen.getByRole('main');
  const search = main.getByRole('searchbox', SEARCH);
  const autoLink = 'سيُربط هذا الحساب تلقائياً بالمتجر الإلكتروني.';

  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const dialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await expectRtlViewport(browser, 390);
  await expect(dialog.getByLabel('الدور').getByRole('option'))
    .toHaveText(['اختر الدور', 'مدير المتاجر', 'مدير متجر إلكتروني', 'مدير متجر', 'عميل']);
  await expect(dialog.getByLabel('المتجر')).toHaveCount(0);

  // Store manager: a real branch or «بدون متجر».
  await dialog.getByLabel('الدور').selectOption('مدير متجر');
  await expect(dialog.getByLabel('المتجر')).toHaveValue('');
  await expect(dialog.getByLabel('المتجر').getByRole('option').first()).toHaveText('بدون متجر');
  await expect(dialog.getByLabel('المتجر').getByRole('option', SEED.store)).toHaveCount(1);
  await dialog.getByLabel('المتجر').selectOption(SEED.store);
  // The store has a manager, and the form says who would lose it (#404).
  await expect(dialog.getByText(/^يديره الآن .+، ويصبح بلا متجر بعد الحفظ\.$/)).toBeVisible();

  // Online manager: no branch, the automatic link instead; stores manager: neither.
  await dialog.getByLabel('الدور').selectOption('مدير متجر إلكتروني');
  await expect(dialog.getByLabel('المتجر')).toHaveCount(0);
  await expect(dialog.getByText(autoLink)).toBeVisible();
  await dialog.getByLabel('الدور').selectOption('مدير المتاجر');
  await expect(dialog.getByLabel('المتجر')).toHaveCount(0);
  await expect(dialog.getByText(autoLink)).toHaveCount(0);
  await dialog.getByLabel('الدور').selectOption('مدير متجر');
  await expect(dialog.getByLabel('المتجر')).toHaveValue('');

  // The branch chosen earlier does not reach a customer's request.
  await dialog.getByLabel('المتجر').selectOption(SEED.store);
  await dialog.getByLabel('الدور').selectOption('عميل');
  await dialog.getByLabel('الاسم الأول').fill('Roles');
  await dialog.getByLabel('اسم العائلة').fill(`Switch ${stamp}`);
  await dialog.getByLabel('البريد الإلكتروني').fill(email);
  await dialog.getByLabel('كلمة المرور').fill('password123');
  await dialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  const writes = await recordUserWrites(browser);
  const created = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await dialog.getByRole('button', 'إضافة المستخدم').tap();
  expect((await created).status).toBe(201);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  expect(writes.writes[0].body.role).toBe('customers');
  expect(writes.writes[0].body).not.toHaveProperty('store_id');

  // A role edit that saves: the customer becomes a stores manager, read back after a reload.
  await search.fill(email);
  const editDialog = await editFromRow(screen, main, email);
  await editDialog.getByLabel('الدور').selectOption('مدير المتاجر');
  await expect(editDialog.getByText('يُسجَّل خروجه من كل جهاز عند الحفظ.')).toBeVisible();
  const saved = browser.waitForResponse(/\/api\/admin\/users\/\d+(?:\?|$)/);
  await editDialog.getByRole('button', 'حفظ التعديلات').tap();
  expect((await saved).status).toBe(200);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  expect(writes.writes[1].body).toMatchObject({ role: 'admin' });
  expect(writes.writes[1].body).not.toHaveProperty('store_id');
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await search.fill(email);
  await expect(userRow(main, email)).toContainText('مدير المتاجر');
  await expect(userRow(main, email)).toContainText('كل المتاجر');
  await writes.stop();

  // Editing the online manager into a store manager starts at «بدون متجر» and never sends the Online store as a branch.
  // The request is answered here, so the seeded online manager keeps its role.
  const sent = [];
  const putPattern = /\/api\/admin\/users\/\d+(?:\?|$)/;
  await browser.route(putPattern, async (route) => {
    if (route.request.method !== 'PUT') {
      await route.continue();
      return;
    }
    sent.push(JSON.parse(route.request.postData || '{}'));
    await route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: { store_id: ['The selected store id is invalid.'] } } });
  });
  await search.fill(SEED.onlineManagerEmail);
  await editFromRow(screen, main, SEED.onlineManagerEmail);
  await expect(editDialog.getByLabel('المتجر')).toHaveCount(0);
  // They run the online store already, so there is nothing to link.
  await expect(editDialog.getByText(autoLink)).toHaveCount(0);
  await editDialog.getByLabel('الدور').selectOption('مدير متجر');
  await expect(editDialog.getByLabel('المتجر')).toHaveValue('');
  const answered = browser.waitForResponse(putPattern);
  await editDialog.getByRole('button', 'حفظ التعديلات').tap();
  expect((await answered).status).toBe(422);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ role: 'store-manager', store_id: null });
  await expect(editDialog.getByLabel('الدور')).toHaveValue('store-manager');
  await editDialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute(putPattern);
  await expect(userRow(main, SEED.onlineManagerEmail)).toContainText(/مدير متجر إلكتروني\s*المتجر الإلكتروني/);
});

// #335: creates this test's branch managers through the admin API, then frees the spare one's branch, so the
// seeded managers keep theirs. Returns each branch id by name.
async function seedTwoBranches(browser, stamp, { oldEmail, spareEmail, taken, free }) {
  const ids = {};
  for (const [index, [email, name]] of [[oldEmail, taken], [spareEmail, free]].entries()) {
    const [user] = await createAccounts(browser, [{
      first_name: index === 0 ? 'Old' : 'Spare', last_name: `Manager ${stamp}`, email, role: 'store-manager',
    }]);
    const { store } = await adminSend(browser, 'POST', '/api/admin/stores', { name, manager_id: user.store_manager_id, status: 'active' });
    ids[name] = store.id;
    if (index === 1) await adminSend(browser, 'PUT', `/api/admin/users/${user.id}`, { store_id: null });
  }
  return ids;
}

// #335: the users form alone assigns a branch. A new manager replaces a branch's manager, then moves to a free
// branch; after each save a fresh read shows the branch in the right manager's details and the right name on
// each card. The store form never offers the online manager, and the second online manager is refused in English.
test('an admin replaces a branch manager and moves a manager from the users page, and both pages agree after a reload', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const oldEmail = `e2e-old-manager-${stamp}@example.com`;
  const freshEmail = `e2e-fresh-manager-${stamp}@example.com`;
  const taken = `E2E Taken Branch ${stamp}`;
  const free = `E2E Free Branch ${stamp}`;
  const main = screen.getByRole('main');
  const search = main.getByRole('searchbox', SEARCH);
  const takenCard = branchRow(main, taken);
  const freeCard = branchRow(main, free);

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const branchIds = await seedTwoBranches(browser, stamp, { oldEmail, spareEmail: `e2e-spare-manager-${stamp}@example.com`, taken, free });

  const openUsers = async () => {
    await app.open('/users');
    await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  };
  const expectStore = async (email, store) => {
    await search.fill(email);
    await expect(userRow(main, email)).toContainText(store);
  };
  const expectCards = async (takenManager, freeManager) => {
    await app.open('/stores');
    await expect(takenCard.getByRole('button', taken)).toBeVisible({ timeout: 15_000 });
    await expect(takenCard).toContainText(`${takenManager}`);
    await expect(freeCard).toContainText(`${freeManager}`);
  };

  // Replacement: a new store manager created for a branch that already has one.
  await openUsers();
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const addDialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await addDialog.getByLabel('الاسم الأول').fill('Fresh');
  await addDialog.getByLabel('اسم العائلة').fill(`Manager ${stamp}`);
  await addDialog.getByLabel('البريد الإلكتروني').fill(freshEmail);
  await addDialog.getByLabel('كلمة المرور').fill('password123');
  await addDialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  await addDialog.getByLabel('الدور').selectOption('مدير متجر');
  await addDialog.getByLabel('المتجر').selectOption(taken);
  const created = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await addDialog.getByRole('button', 'إضافة المستخدم').tap();
  expect((await created).status).toBe(201);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await openUsers();
  await expectStore(freshEmail, taken);
  await expectStore(oldEmail, 'بلا متجر');
  await expectCards(`Fresh Manager ${stamp}`, '—');

  // The store form lists store managers only: the new one, never the online manager.
  await pressInRowMenu(screen, takenCard, 'تعديل البيانات');
  const storeDialog = screen.getByRole('dialog', `تعديل بيانات ${taken}`);
  const managerSelect = storeDialog.getByLabel('مدير المتجر');
  await expect(managerSelect.getByRole('option', `Fresh Manager ${stamp}`)).toHaveCount(1);
  await expect(managerSelect.getByRole('option', 'Online Manager', { exact: true })).toHaveCount(0);
  await storeDialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // Move: the same manager to the free branch, which frees the branch it left.
  await openUsers();
  await search.fill(freshEmail);
  const editDialog = await editFromRow(screen, main, freshEmail);
  await expect(editDialog.getByLabel('المتجر')).toHaveValue(String(branchIds[taken]));
  await editDialog.getByLabel('المتجر').selectOption(free);
  const moved = browser.waitForResponse(/\/api\/admin\/users\/\d+(?:\?|$)/);
  await editDialog.getByRole('button', 'حفظ التعديلات').tap();
  expect((await moved).status).toBe(200);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });

  await openUsers();
  await expectStore(freshEmail, free);
  await expectStore(oldEmail, 'بلا متجر');
  await expectCards('—', `Fresh Manager ${stamp}`);

  // A second online manager, refused in the staff language (English here), with no account left behind.
  const refusedEmail = `e2e-second-online-${stamp}@example.com`;
  await openUsers();
  await choosePreference(screen, 'اللغة', 'English');
  try {
    await expect(main.getByRole('heading', 'Users', { level: 1 })).toBeVisible();
    await main.getByRole('button', 'Add user').tap();
    const english = screen.getByRole('dialog', 'Add user');
    await english.getByLabel('First name').fill('Second');
    await english.getByLabel('Last name').fill(`Online ${stamp}`);
    await english.getByLabel('Email').fill(refusedEmail);
    await english.getByLabel('Password').fill('password123');
    await english.getByLabel('Confirm password').fill('password123');
    await english.getByLabel('Role').selectOption('Online manager');
    const refused = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
    await english.getByRole('button', 'Add user').tap();
    expect((await refused).status).toBe(422);
    await expect(english.getByRole('alert')).toHaveText('The online store already has a manager: Online Manager');
    await expect(screen.getByRole('alert').filter({ hasText: 'The online store already has a manager' })).toHaveCount(2);
    await english.getByRole('button', 'Cancel').tap();
    await discardTyped(screen, true);
    await expect(screen.getByRole('dialog')).toHaveCount(0);
    await main.getByRole('searchbox', 'Search by name, email or phone…').fill(refusedEmail);
    await expect(main.getByRole('row').filter({ hasText: refusedEmail })).toHaveCount(0);
  } finally {
    // A failed assertion can leave the dialog covering the language menu.
    if (await screen.getByRole('dialog').isVisible()) await app.open('/users');
    await choosePreference(screen, 'Language', 'العربية');
  }
  await search.fill(SEED.onlineManagerEmail);
  await expect(userRow(main, SEED.onlineManagerEmail)).toContainText('المتجر الإلكتروني', { timeout: 10_000 });

  // Disable both branches so later tests see only the seeded active locations.
  await app.open('/stores');
  for (const [card, name] of [[takenCard, taken], [freeCard, free]]) {
    await expect(card.getByRole('button', name)).toBeVisible({ timeout: 15_000 });
    await pressInRowMenu(screen, card, 'تعطيل المتجر');
    await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
    await expect(card.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
  }
});

// Review S2 (#333): while a single or bulk status change runs, «تعديل البيانات» waits; once it ends the form
// opens from the re-read account, so saving it keeps the new status instead of sending the old one back.
test('the user edit waits for a running status change and then keeps the saved status', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const tag = `EditWait${stamp}`;
  const main = screen.getByRole('main');
  const emailOf = (n) => `e2e-edit-wait-${stamp}-${n}@example.com`;
  const rowOf = (n) => main.getByRole('row').filter({ hasText: emailOf(n) });
  const editButton = screen.getByTestId('account-panel').getByRole('button', 'تعديل البيانات');
  const editChoice = screen.getByRole('menuitem', 'تعديل البيانات');
  const editDialog = screen.getByRole('dialog', 'تعديل بيانات المستخدم');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const [first, second] = await createAccounts(browser, [1, 2].map((n) => ({
    first_name: 'Hiba', last_name: `${tag} ${n}`, email: emailOf(n), role: 'customers',
  })));
  const writes = await routeStatusWrites(browser);
  await app.open(`/users?role=customers&q=${tag}`);
  await expect(main.getByRole('row').filter({ hasText: tag })).toHaveCount(2, { timeout: 15_000 });
  await openAccount(main, browser, emailOf(1));
  await screen.getByTestId('account-panel').getByRole('button', 'تعطيل الحساب').tap();
  await confirmDisable(screen, `Hiba ${tag} 1`);

  // A single change: the edit button is disabled while it runs.
  await expect.poll(() => readDetails(browser), { timeout: 10_000 }).toMatchObject({ state: expect.stringContaining('معطّل') });
  let gate = held();
  writes.hold = gate.promise;
  await screen.getByTestId('account-panel').getByRole('button', 'تفعيل الحساب').tap();
  await expect(editButton).toBeDisabled();
  gate.release();
  await expect.poll(() => readDetails(browser), { timeout: 10_000 }).toMatchObject({ state: 'نشط' });
  await expect(editButton).toBeEnabled({ timeout: 10_000 });
  await editButton.tap();
  await expect(editDialog.getByLabel('الحالة')).toHaveValue('active');
  const saved = browser.waitForResponse(/\/api\/admin\/users\/\d+(?:\?|$)/);
  await editDialog.getByRole('button', 'حفظ التعديلات').tap();
  expect((await saved).status).toBe(200);
  await expect(editDialog).toHaveCount(0, { timeout: 10_000 });
  await closeAccount(screen);
  expect(await savedStatuses(browser, [first.id])).toEqual({ [first.id]: 'active' });

  // A bulk change: the same wait, then the form holds the enabled status.
  for (const { id } of [first, second]) await adminSend(browser, 'POST', `/api/admin/users/${id}/status`, { status: 'disabled' });
  await browser.reload();
  await expect(rowOf(1)).toContainText('معطّل', { timeout: 15_000 });
  gate = held();
  writes.hold = gate.promise;
  for (const n of [1, 2]) await rowOf(n).getByRole('checkbox').check();
  await main.getByRole('button', 'تفعيل').tap();
  await rowOf(1).getByRole('button', /^خيارات /).tap();
  await expect(editChoice).toBeDisabled();
  await browser.keyboard.press('Escape');
  gate.release();
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تحديث' })).toBeVisible({ timeout: 10_000 });
  await expect(rowOf(1)).toContainText('نشط', { timeout: 10_000 });
  await editFromRow(screen, main, emailOf(1));
  await expect(editDialog.getByLabel('الحالة')).toHaveValue('active');
  await editDialog.getByRole('button', 'إلغاء').tap();
  expect(await savedStatuses(browser, [first.id, second.id])).toEqual({ [first.id]: 'active', [second.id]: 'active' });
  await browser.unroute(/\/api\/admin\/users\/\d+\/status$/);
});

// Review S3 (#331): after a status change the branch card stays closed until the stores list is read again, and the
// form then opens with the saved status.
test('a branch opens its form only after the list is read again', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const storeName = `E2E Reload Branch ${stamp}`;
  const main = screen.getByRole('main');
  const storeCard = branchRow(main, storeName);
  const editControl = rowMenu(storeCard);

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await seedBranch(browser, { managerEmail: `e2e-reload-${stamp}@example.com`, managerLastName: `Reload ${stamp}`, branchName: storeName, branch: {} });
  await app.open('/stores');
  await expect(storeCard.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });

  let gate = null;
  let heldReads = 0;
  await browser.route('**/api/admin/stores', async (route) => {
    if (route.request.method === 'GET' && gate) {
      heldReads += 1;
      await gate.promise;
    }
    await route.continue();
  });
  gate = held();
  await pressInRowMenu(screen, storeCard, 'تعطيل المتجر');
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'تم تعطيل المتجر' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => heldReads).toBe(1);
  await expect(editControl).toBeDisabled();
  const release = gate;
  gate = null;
  release.release();
  await expect(storeCard.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
  await expect(editControl).toBeEnabled();
  await pressInRowMenu(screen, storeCard, 'تعديل البيانات');
  const dialog = screen.getByRole('dialog', `تعديل بيانات ${storeName}`);
  await expect(dialog.getByLabel('الحالة')).toHaveValue('disabled');
  await dialog.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute('**/api/admin/stores');
});

// Review T2 (ADR 0034): a field error stays until that field's value changes. A resubmit keeps the errors of
// unchanged fields until the answer replaces them; editing a field (or the password a mismatch depends on) clears it.
test('user form errors stay until their value changes', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const main = screen.getByRole('main');
  const taken = 'هذا البريد مستخدم لحساب آخر';

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // User form: the taken email stays under its field while an unchanged resubmit runs.
  const writes = await recordUserWrites(browser);
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const dialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await dialog.getByLabel('الاسم الأول').fill('Rasha');
  await dialog.getByLabel('اسم العائلة').fill(`Taken ${stamp}`);
  await dialog.getByLabel('البريد الإلكتروني').fill(SEED.customerEmail);
  await dialog.getByLabel('كلمة المرور').fill('password123');
  await dialog.getByLabel('تأكيد كلمة المرور').fill('password123');
  await dialog.getByLabel('الدور').selectOption('عميل');
  const refused = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await dialog.getByRole('button', 'إضافة المستخدم').tap();
  expect((await refused).status).toBe(422);
  await expect(dialog.getByText(taken)).toBeVisible();
  await dialog.getByLabel('اسم العائلة').fill(`Taken again ${stamp}`);
  await expect(dialog.getByText(taken)).toBeVisible();
  writes.hold();
  const refusedAgain = browser.waitForResponse(/\/api\/admin\/users(?:\?|$)/);
  await dialog.getByRole('button', 'إضافة المستخدم').tap();
  await expect(dialog.getByRole('button', 'إضافة المستخدم')).toBeDisabled();
  await expect(dialog.getByText(taken)).toBeVisible();
  writes.release();
  expect((await refusedAgain).status).toBe(422);
  await expect(dialog.getByText(taken)).toBeVisible();
  // A password change clears the mismatch line it caused.
  await dialog.getByLabel('تأكيد كلمة المرور').fill('password124');
  await dialog.getByRole('button', 'إضافة المستخدم').tap();
  await expect(dialog.getByText('كلمتا المرور غير متطابقتين')).toBeVisible();
  await dialog.getByLabel('كلمة المرور').fill('password124');
  await expect(dialog.getByText('كلمتا المرور غير متطابقتين')).toHaveCount(0);
  await dialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  expect(writes.writes).toHaveLength(2);
  await writes.stop();
});

// Review T2: in the reset dialog each line goes as soon as its field, or the password it compares with, changes.
test('reset password errors go when their field changes', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const email = `e2e-error-life-${stamp}@example.com`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await createAccounts(browser, [{ first_name: 'Rasha', last_name: `Errors ${stamp}`, email, role: 'customers' }]);
  await app.open(`/users?role=customers&q=${email}`);
  await expect(userRow(main, email)).toBeVisible({ timeout: 15_000 });
  await chooseInRow(screen, main, email, 'إعادة تعيين كلمة المرور');
  const reset = screen.getByRole('dialog', 'إعادة تعيين كلمة المرور');
  await reset.getByLabel('كلمة المرور الجديدة').fill('short');
  await reset.getByLabel('تأكيد كلمة المرور').fill('other');
  await reset.getByRole('button', 'إعادة التعيين').tap();
  await expect(reset.getByText('كلمة المرور يجب أن تكون 8 أحرف على الأقل')).toBeVisible();
  await expect(reset.getByText('كلمتا المرور غير متطابقتين')).toBeVisible();
  await reset.getByLabel('كلمة المرور الجديدة').fill(`Fresh-${stamp}`);
  await expect(reset.getByText('كلمة المرور يجب أن تكون 8 أحرف على الأقل')).toHaveCount(0);
  await expect(reset.getByText('كلمتا المرور غير متطابقتين')).toHaveCount(0);
  await reset.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('dialog')).toHaveCount(0);
});

// #179, owner rule: every password field has the eye. A password is typed from the left in Arabic too, so the eye is on
// the right, and the window hides the password again each time it opens.
test('the user windows show and hide each typed password', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const email = `e2e-eye-${stamp}@example.com`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await createAccounts(browser, [{ first_name: 'Rasha', last_name: `Eye ${stamp}`, email, role: 'customers' }]);
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // Reading a password field through its locator is refused by e2e, so the two types are read from the page.
  const types = () => browser.evaluate(() => [...document.querySelectorAll('[role="dialog"] input[name^="password"]')].map((input) => input.type));

  async function checkEyes(openWindow, windowName, passwordLabel) {
    await openWindow();
    const dialog = screen.getByRole('dialog', windowName);
    const show = dialog.getByRole('button', 'إظهار الأحرف');
    await dialog.getByLabel(passwordLabel).fill('typed-by-hand');
    expect(await types()).toEqual(['password', 'password']);
    await expect(show).toHaveCount(2);
    const field = await dialog.getByLabel(passwordLabel).boundingBox();
    const eye = await show.nth(0).boundingBox();
    expect(eye.x).toBeGreaterThan(field.x + field.width / 2);

    // One eye per field: the other field stays hidden.
    await show.nth(0).tap();
    await expect(show).toHaveCount(1);
    expect(await types()).toEqual(['text', 'password']);
    await show.tap();
    await expect(show).toHaveCount(0);
    expect(await types()).toEqual(['text', 'text']);
    await dialog.getByRole('button', 'إخفاء الأحرف').nth(1).tap();
    await expect(show).toHaveCount(1);
    expect(await types()).toEqual(['text', 'password']);

    await dialog.getByRole('button', 'إلغاء').tap();
    await discardTyped(screen);
    await expect(screen.getByRole('dialog')).toHaveCount(0);
    await openWindow();
    await expect(show).toHaveCount(2);
    expect(await types()).toEqual(['password', 'password']);
    await dialog.getByRole('button', 'إلغاء').tap();
    await expect(screen.getByRole('dialog')).toHaveCount(0);
  }

  await checkEyes(() => main.getByRole('button', 'إضافة مستخدم جديد').tap(), 'إضافة مستخدم جديد', 'كلمة المرور');

  await main.getByRole('tab', /^العملاء/).tap();
  await main.getByRole('searchbox', SEARCH).fill(email);
  await checkEyes(() => chooseInRow(screen, main, email, 'إعادة تعيين كلمة المرور'), 'إعادة تعيين كلمة المرور', 'كلمة المرور الجديدة');
});

// Review T2: in the store form a refused phone stays while an unchanged resubmit runs, and a failed resubmit with no
// field errors (a server error) leaves it in place too; editing the phone clears it.
test('store form errors stay until their value changes', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });

  const puts = [];
  let gate = null;
  await browser.route('**/api/admin/stores/*', async (route) => {
    if (route.request.method !== 'PUT') {
      await route.continue();
      return;
    }
    puts.push(route.request.postData);
    if (gate) {
      await gate.promise;
      await route.fulfill({ status: 500, json: { message: 'Server error.' } });
      return;
    }
    await route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: { phone: ['The phone field must not be greater than 255 characters.'] } } });
  });
  await app.open('/stores');
  const storeCard = branchRow(main, SEED.store);
  await expect(storeCard.getByRole('button', SEED.store)).toBeVisible({ timeout: 15_000 });
  await pressInRowMenu(screen, storeCard, 'تعديل البيانات');
  const storeDialog = screen.getByRole('dialog', `تعديل بيانات ${SEED.store}`);
  await storeDialog.getByLabel('رقم الهاتف').fill('0119990000');
  await storeDialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(storeDialog.getByText('القيمة غير مقبولة، راجعها')).toBeVisible({ timeout: 10_000 });
  gate = held();
  await storeDialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect.poll(() => puts.length).toBe(2);
  await expect(storeDialog.getByText('القيمة غير مقبولة، راجعها')).toBeVisible();
  gate.release();
  await expect(screen.getByRole('alert').filter({ hasText: 'حدث خطأ في الخادم' })).toBeVisible({ timeout: 10_000 });
  await expect(storeDialog.getByRole('button', 'حفظ التعديلات')).toBeEnabled({ timeout: 10_000 });
  await expect(storeDialog.getByText('القيمة غير مقبولة، راجعها')).toBeVisible();
  await storeDialog.getByLabel('رقم الهاتف').fill('0119990001');
  await expect(storeDialog.getByText('القيمة غير مقبولة، راجعها')).toHaveCount(0);
  await storeDialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await browser.unroute('**/api/admin/stores/*');
});

async function expectEnglishDarkPhone(browser) {
  const page = await browser.evaluate(() => ({
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
    theme: document.querySelector('main [data-theme]')?.getAttribute('data-theme'),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(page).toMatchObject({ dir: 'ltr', lang: 'en', theme: 'dark', innerWidth: 390 });
  expect(page.scrollWidth).toBeLessThanOrEqual(page.innerWidth);
}

// Review S5 (#333): one account's status, the bulk bar and the reset dialog in English, dark mode, on a phone.
test('account status, bulk changes and the reset dialog speak English in dark mode on a phone', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const tag = `EnStatus${stamp}`;
  const main = screen.getByRole('main');
  const emailOf = (n) => `e2e-en-status-${stamp}-${n}@example.com`;
  const rowOf = (n) => main.getByRole('row').filter({ hasText: emailOf(n) });

  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const accounts = await createAccounts(browser, [1, 2].map((n) => ({
    first_name: 'Sami', last_name: `${tag} ${n}`, email: emailOf(n), role: 'customers',
  })));
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await choosePreference(screen, 'اللغة', 'English');
  try {
    await choosePreference(screen, 'Appearance', 'Dark');
    await expect(main.getByRole('heading', 'Users', { level: 1 })).toBeVisible();
    await main.getByRole('tab', /^Customers/).tap();
    await main.getByRole('searchbox', 'Search by name, email or phone…').fill(tag);
    await expect(main.getByRole('row').filter({ hasText: tag })).toHaveCount(2, { timeout: 15_000 });
    await expectEnglishDarkPhone(browser);

    // One account, from its panel, after the question.
    await openAccount(main, browser, emailOf(1));
    const panel = screen.getByTestId('account-panel');
    await panel.getByRole('button', 'Disable account').tap();
    const question = screen.getByRole('dialog', `Disable the account of Sami ${tag} 1`);
    await expect(question.getByRole('listitem')).toHaveText(['They are signed out of every device at once.', 'They cannot sign in until you enable the account again.', 'Their open orders go on as they are.']);
    await expectEnglishDarkPhone(browser);
    await question.getByRole('button', 'Disable account').tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Account disabled for' })).toContainText(`Sami ${tag} 1`, { timeout: 10_000 });
    await expect.poll(() => readDetails(browser), { timeout: 10_000 }).toMatchObject({ role: 'Customer', state: expect.stringContaining('Disabled') });
    await closeAccount(screen);
    await expect(rowOf(1)).toContainText('Disabled', { timeout: 10_000 });

    // Enabling an already active account clears the selection without claiming an update.
    await rowOf(2).getByRole('checkbox').check();
    await main.getByRole('button', 'Enable', { exact: true }).tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'No accounts need updating' })).toBeVisible();
    await expect(rowOf(2).getByRole('checkbox')).not.toBeChecked();

    // The bulk bar.
    for (const n of [1, 2]) await rowOf(n).getByRole('checkbox').check();
    await expect(main.getByText('2 accounts chosen')).toBeVisible();
    await main.getByRole('button', 'Disable', { exact: true }).tap();
    // Only one of the two is still open, so the question is about that one.
    await screen.getByRole('dialog', `Disable the account of Sami ${tag} 2`).getByRole('button', 'Disable account').tap();
    await expect(screen.getByRole('alert').filter({ hasText: `Account disabled for Sami ${tag} 2` })).toBeVisible({ timeout: 10_000 });
    await expect(rowOf(2)).toContainText('Disabled', { timeout: 10_000 });
    expect(await savedStatuses(browser, accounts.map((account) => account.id)))
      .toEqual({ [accounts[0].id]: 'disabled', [accounts[1].id]: 'disabled' });
    await expectEnglishDarkPhone(browser);

    // The reset dialog: labels, a field error, cancel.
    await chooseInRow(screen, main, emailOf(2), 'Reset password');
    const reset = screen.getByRole('dialog', 'Reset password');
    await expect(reset).toContainText('They are signed out of every device at once');
    await expect(reset).toContainText(emailOf(2));
    await reset.getByLabel('New password').fill(`Fresh-${stamp}`);
    await reset.getByLabel('Confirm password').fill(`Fresh-${stamp}-typo`);
    await reset.getByRole('button', 'Reset password').tap();
    await expect(reset.getByText('Passwords do not match')).toBeVisible();
    await reset.getByRole('button', 'Cancel').tap();
    await discardTyped(screen, true);
    await expect(screen.getByRole('dialog')).toHaveCount(0);
  } finally {
    // A failed step can leave a dialog open over the header; a fresh page restores the preferences either way.
    await app.open('/users');
    await choosePreference(screen, 'Language', 'العربية');
    await choosePreference(screen, 'المظهر', 'النظام');
  }
});

// Review S5 (#332, #335): the user form, both role refusals and a branch move in English, dark mode, on a phone.
test('the user form, role refusals and a branch move speak English in dark mode on a phone', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const managerEmail = `e2e-en-mover-${stamp}@example.com`;
  const otherEmail = `e2e-en-other-${stamp}@example.com`;
  const home = `E2E English Home ${stamp}`;
  const target = `E2E English Target ${stamp}`;
  const main = screen.getByRole('main');
  const search = () => main.getByRole('searchbox', 'Search by name, email or phone…');
  const branchLine = "Remove the manager's branch first, then change the role";
  const onlineTaken = 'The online store already has a manager: Online Manager';

  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await seedBranch(browser, { managerEmail, managerLastName: `Mover ${stamp}`, branchName: home, branch: {} });
  await seedBranch(browser, { managerEmail: otherEmail, managerLastName: `Other ${stamp}`, branchName: target, branch: {} });
  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await choosePreference(screen, 'اللغة', 'English');
  try {
    await choosePreference(screen, 'Appearance', 'Dark');
    await expect(main.getByRole('heading', 'Users', { level: 1 })).toBeVisible();

    // The add form: labels, role fields and a field error.
    await main.getByRole('button', 'Add user').tap();
    const add = screen.getByRole('dialog', 'Add user');
    for (const label of ['First name', 'Last name', 'Email', 'Phone', 'Password', 'Confirm password', 'Role', 'Status']) {
      await expect(add.getByLabel(label)).toHaveCount(1);
    }
    await add.getByLabel('Role').selectOption('Store manager');
    await expect(add.getByLabel('Store').getByRole('option').first()).toHaveText('No store');
    await add.getByLabel('Role').selectOption('Online manager');
    await expect(add.getByLabel('Store')).toHaveCount(0);
    await expect(add.getByText('This account will be linked to the online store automatically.')).toBeVisible();
    await add.getByRole('button', 'Add user').tap();
    await expect(add.getByText('Enter first name')).toBeVisible();
    await expectEnglishDarkPhone(browser);
    await add.getByRole('button', 'Cancel').tap();
    await discardTyped(screen, true);
    await expect(screen.getByRole('dialog')).toHaveCount(0);

    // A store manager who still runs a branch cannot become the online manager: field error and Toast.
    await search().fill(managerEmail);
    await openAccount(main, browser, managerEmail);
    expect(await readDetails(browser)).toMatchObject({ role: 'Store manager', can: expect.stringContaining(`Runs ${home}`) });
    const editFromPanel = () => screen.getByTestId('account-panel').getByRole('button', 'Edit details').tap();
    await editFromPanel();
    const edit = screen.getByRole('dialog', 'Edit user');
    await edit.getByLabel('Role').selectOption('Online manager');
    const refused = browser.waitForResponse(/\/api\/admin\/users\/\d+(?:\?|$)/);
    await edit.getByRole('button', 'Save changes').tap();
    expect((await refused).status).toBe(422);
    await expect(edit.getByRole('alert').filter({ hasText: branchLine })).toHaveCount(1);
    await expect(screen.getByRole('alert').filter({ hasText: branchLine })).toHaveCount(2);

    // Changing the role clears its line. With the branch cleared, the Online store's own manager still blocks it.
    await edit.getByLabel('Role').selectOption('Store manager');
    await expect(edit.getByText(branchLine)).toHaveCount(0);
    await expect(edit.getByLabel('Store')).toHaveValue('');
    const cleared = browser.waitForResponse(/\/api\/admin\/users\/\d+(?:\?|$)/);
    await edit.getByRole('button', 'Save changes').tap();
    expect((await cleared).status).toBe(200);
    await expect(edit).toHaveCount(0, { timeout: 10_000 });
    await expect.poll(() => readDetails(browser), { timeout: 10_000 }).toMatchObject({ can: expect.stringContaining('Runs no store now') });
    await editFromPanel();
    await edit.getByLabel('Role').selectOption('Online manager');
    const refusedAgain = browser.waitForResponse(/\/api\/admin\/users\/\d+(?:\?|$)/);
    await edit.getByRole('button', 'Save changes').tap();
    expect((await refusedAgain).status).toBe(422);
    await expect(edit.getByRole('alert').filter({ hasText: onlineTaken })).toHaveCount(1);
    await expect(screen.getByRole('alert').filter({ hasText: onlineTaken })).toHaveCount(2);
    await edit.getByRole('button', 'Cancel').tap();
    await discardTyped(screen, true);
    await expect(edit).toHaveCount(0);
    await expect.poll(() => readDetails(browser)).toMatchObject({ role: 'Store manager', can: expect.stringContaining('Runs no store now') });

    // The move: this manager takes the other branch from its manager, and the details say so after a reload.
    await editFromPanel();
    await edit.getByLabel('Store').selectOption(target);
    await expect(edit.getByText(/ runs it now, and is left without a store after saving\.$/)).toBeVisible();
    const moved = browser.waitForResponse(/\/api\/admin\/users\/\d+(?:\?|$)/);
    await edit.getByRole('button', 'Save changes').tap();
    expect((await moved).status).toBe(200);
    await expect(edit).toHaveCount(0, { timeout: 10_000 });
    await app.open('/users');
    await expect(main.getByRole('heading', 'Users', { level: 1 })).toBeVisible({ timeout: 15_000 });
    for (const [email, store] of [[managerEmail, target], [otherEmail, 'No store']]) {
      await search().fill(email);
      await expect(userRow(main, email)).toContainText(store);
    }
    await expectEnglishDarkPhone(browser);
  } finally {
    // A failed step can leave a dialog open over the header; a fresh page restores the preferences either way.
    await app.open('/users');
    await choosePreference(screen, 'Language', 'العربية');
    await choosePreference(screen, 'المظهر', 'النظام');
  }

  // Disable both branches so later tests see only the seeded active locations.
  await app.open('/stores');
  for (const name of [home, target]) {
    const card = branchRow(main, name);
    await expect(card.getByRole('button', name)).toBeVisible({ timeout: 15_000 });
    await pressInRowMenu(screen, card, 'تعطيل المتجر');
    await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
    await expect(card.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
  }
});

// Review T4 (#331): a branch created through the header button and the form, with a manager picked from the list,
// shows in the list and among the user form's branches after a reload.
test('an admin creates a branch from the header form and finds it in the list and in the user form', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const storeName = `E2E Header Branch ${stamp}`;
  const managerName = `2 Alex Smith${stamp}`;
  const isolatedName = `\u2068${managerName}\u2069`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const [manager] = await createAccounts(browser, [{
    first_name: '2 Alex', last_name: `Smith${stamp}`, email: `e2e-header-${stamp}@example.com`, role: 'store-manager', status: 'disabled',
  }]);
  await app.open('/stores');
  await expect(branchRow(main, SEED.store)).toBeVisible({ timeout: 15_000 });

  await main.getByRole('button', 'إضافة متجر جديد').tap();
  const dialog = screen.getByRole('dialog', 'إضافة متجر جديد');
  await dialog.getByLabel('اسم المتجر').fill(storeName);
  const picker = dialog.getByLabel('مدير المتجر');
  const warning = dialog.getByRole('status');
  await expect(picker.getByRole('option', managerName, { exact: false })).toHaveText(`${isolatedName} (معطّل)`);
  await picker.selectOption({ value: String(manager.store_manager_id) });
  await expect(warning).toHaveText('هذا الحساب معطّل ولا يستطيع تسجيل الدخول حتى يُفعَّل.');
  await expect(picker).toHaveAttribute('aria-invalid', 'false');
  // #404: a manager runs one store, so choosing one who has a store says which one they would leave.
  await picker.selectOption('Store Manager One');
  await expect(warning).toHaveText('يدير الآن \u2068Damascene Art Downtown\u2069، وسيبقى ذلك المتجر بلا مدير.');
  await picker.selectOption(`${isolatedName} (معطّل)`);
  await dialog.getByLabel('الحالة').selectOption('نشط');
  await expect(dialog.getByLabel('البريد الإلكتروني')).toHaveCount(0);
  await dialog.getByLabel('رقم الهاتف').fill('0115556666');
  await dialog.getByLabel('العنوان الجغرافي').fill('Old city, Damascus');
  const created = browser.waitForResponse(/\/api\/admin\/stores(?:\?|$)/);
  await dialog.getByRole('button', 'إضافة المتجر').tap();
  expect((await created).status).toBe(201);
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(screen.getByRole('alert').filter({ hasText: 'تمت إضافة المتجر' })).toContainText(storeName);

  await app.open('/stores');
  const card = branchRow(main, storeName);
  await expect(card.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await expect(card).toContainText(`${managerName}`);
  await expect(card).toContainText('نشط');
  await pressInRowMenu(screen, card, 'تعديل البيانات');
  const edit = screen.getByRole('dialog', `تعديل بيانات ${storeName}`);
  await expect(edit.getByLabel('رقم الهاتف')).toHaveValue('0115556666');
  await expect(edit.getByLabel('العنوان الجغرافي')).toHaveValue('Old city, Damascus');
  await edit.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await choosePreference(screen, 'اللغة', 'English');
  try {
    await pressInRowMenu(screen, card, 'Edit details');
    const english = screen.getByRole('dialog', `Edit store ${storeName}`);
    const selected = english.getByLabel('Store manager').getByRole('option', managerName, { exact: false });
    await expect(selected).toHaveText(`${isolatedName} (disabled)`);
    await expect(selected).toBeSelected();
    await expect(english.getByRole('status')).toHaveText("This account is disabled and can't sign in until it is enabled.");
    await english.getByRole('button', 'Cancel').tap();
    await expect(screen.getByRole('dialog')).toHaveCount(0);
  } finally {
    if (await screen.getByRole('dialog').isVisible()) await app.open('/stores');
    await choosePreference(screen, 'Language', 'العربية');
  }

  await app.open('/users');
  await expect(main.getByRole('heading', 'إدارة المستخدمين', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', 'إضافة مستخدم جديد').tap();
  const add = screen.getByRole('dialog', 'إضافة مستخدم جديد');
  await add.getByLabel('الدور').selectOption('مدير متجر');
  await expect(add.getByLabel('المتجر').getByRole('option', storeName)).toHaveCount(1);
  await add.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  // Disable it so later tests see only the seeded active locations.
  await app.open('/stores');
  await expect(card.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });
  await pressInRowMenu(screen, card, 'تعطيل المتجر');
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(card.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
});

// #329 story 29: a long branch name must not widen the list past a phone screen, so the page never
// scrolls sideways and each row's menu stays on screen (the grid track grew to the name's width).
test('a long branch name keeps the list and the menus of its rows inside a phone screen', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const storeName = `معرض دمشق للفنون اليدوية والموزاييك الشرقي في باب شرقي ${stamp}`;
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await seedBranch(browser, {
    managerEmail: `e2e-long-name-${stamp}@example.com`,
    managerLastName: `Long ${stamp}`,
    branchName: storeName,
    branch: {},
  });
  await app.open('/stores');
  const card = branchRow(main, storeName);
  await expect(card.getByRole('button', storeName)).toBeVisible({ timeout: 15_000 });

  const layout = await browser.evaluate(() => {
    const content = document.querySelector('main');
    return { scrollWidth: content.scrollWidth, clientWidth: content.clientWidth, innerWidth: window.innerWidth };
  });
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);

  const box = await rowMenu(card).boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(layout.innerWidth);

  // Leave only the seeded branches active for later files.
  await pressInRowMenu(screen, card, 'تعطيل المتجر');
  await screen.getByRole('dialog', 'تعطيل المتجر').getByRole('button', 'تعطيل').tap();
  await expect(card.getByText('معطّل')).toBeVisible({ timeout: 10_000 });
});

test('the store description refits unchanged text when its width changes', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/stores');
  await screen.getByRole('main').getByRole('button', 'إضافة متجر جديد').tap();
  const description = screen.getByRole('dialog', 'إضافة متجر جديد').getByLabel('وصف المتجر');
  const text = 'Handmade mosaic boxes, brass lamps and carved wooden trays. '.repeat(3);
  await browser.evaluate(async () => { await document.fonts.ready; });
  await description.fill(text);
  // Whole pixels: the box can read 151.9999 for the same 152px field; a refit moves it by a whole line.
  const height = async () => Math.round((await description.boundingBox()).height);
  const wide = await height();
  // #368 put the description beside its English twin: a half column (248px) on a wide screen, while a
  // 390px phone gives it the whole column (310px). The same text then takes fewer lines on the phone.
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(height).toBeLessThan(wide);
  await browser.setViewport({ width: 1440, height: 900 });
  await expect.poll(height).toBe(wide);
  await expect(description).toHaveValue(text);
});

test('a pointer resting on the edge of the page head leaves the head still', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/stores');
  await expect(screen.getByRole('main').getByRole('heading', 'إدارة المتاجر', { level: 1 })).toBeVisible({ timeout: 15_000 });

  const edge = await browser.evaluate(() => {
    const header = document.querySelector('main h1').closest('[data-staff-page-head]');
    const rect = header.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.bottom - 1 };
  });
  await browser.mouse.move(edge.x, edge.y);
  const tops = await browser.evaluate(async () => {
    const header = document.querySelector('main h1').closest('[data-staff-page-head]');
    await new Promise(resolve => setTimeout(resolve, 400));
    const seen = new Set();
    for (let frame = 0; frame < 60; frame += 1) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      seen.add(Math.round(header.getBoundingClientRect().top * 10) / 10);
    }
    return [...seen];
  });
  expect(tops).toEqual([tops[0]]);
});

for (const lookup of ['replaced', 'unavailable']) {
  test(`the online manager refusal uses the current assignment when the manager is ${lookup}`, { session: 'admin' }, async ({ app, browser, screen }) => {
    await app.open('/users');
    await screen.getByRole('main').getByRole('button', 'إضافة مستخدم جديد').tap();
    const dialog = screen.getByRole('dialog', 'إضافة مستخدم جديد');
    await dialog.getByLabel('الاسم الأول').fill('Samar');
    await dialog.getByLabel('اسم العائلة').fill('Online');
    await dialog.getByLabel('البريد الإلكتروني').fill(`e2e-refusal-${Date.now()}@example.com`);
    await dialog.getByLabel('كلمة المرور').fill('password123');
    await dialog.getByLabel('تأكيد كلمة المرور').fill('password123');
    await dialog.getByLabel('الدور').selectOption('مدير متجر إلكتروني');

    // The form loaded Online Manager. Only the lookup after the real 422 sees the new assignment.
    await browser.route('**/api/admin/users?role=online-manager', async (route) => {
      if (lookup === 'unavailable') return route.fulfill({ status: 503, json: {} });
      const users = [
        { id: 501, role: 'online-manager', full_name: 'Unassigned Manager', store: null },
        { id: 502, role: 'online-manager', full_name: 'Lina Saad', store: { id: 1, name: 'المتجر الإلكتروني' } },
      ];
      await route.fulfill({ status: 200, json: { data: { users } } });
    });
    const refused = browser.waitForResponse(/\/api\/admin\/users$/);
    await dialog.getByRole('button', 'إضافة المستخدم').tap();
    expect((await refused).status).toBe(422);
    const message = 'يوجد مدير للمتجر الإلكتروني بالفعل';
    const expected = lookup === 'replaced' ? `${message}: Lina Saad` : message;
    await expect(dialog.getByRole('alert')).toHaveText(expected);
    await expect(screen.getByRole('alert').filter({ hasText: message })).toHaveText([expected, expected]);
  });
}

// ADR 0027: whether an account reads as a panel over its list is in the pixels, not in the tree. CI has no model, so
// it runs with --exclude-tag live-model.
test('an account opens as a panel beside the list of the team', { session: 'admin', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/users');
  await expect(userRow(main, SEED.onlineManagerEmail)).toBeVisible({ timeout: 15_000 });
  await openAccount(main, browser, SEED.onlineManagerEmail);
  await agent.assert(
    'A panel about one person stands at the left edge of the window, from top to bottom, over a dimmed page with a table of people. The panel names the person and their role, says what the account can do, shows an email address, and has its buttons at the bottom.',
    { vision: true, timeout: 120_000 },
  );
});

const noLocationWarning = 'لا يوجد موقع، لذلك لن يظهر الفرع في صفحة الفروع';

test('branch visit data survives section changes and reloads even when the map is offline', { session: 'admin' }, async ({ app, browser, screen }) => {
  const stamp = Date.now();
  const name = `فرع الميدان ${stamp}`;
  await mockMapHost(browser, { fail: true });
  await app.open('/stores');
  const add = screen.getByRole('button', 'إضافة متجر جديد');
  await expect(add).toBeVisible({ timeout: 15_000 });
  const [manager] = await createAccounts(browser, [{
    first_name: 'Visit', last_name: 'Manager', email: `visit-${stamp}@example.com`, role: 'store-manager',
  }]);
  await app.open('/stores');
  await expect(branchRow(screen, SEED.store)).toBeVisible({ timeout: 15_000 });
  await add.tap();
  const dialog = screen.getByRole('dialog');
  const section = label => dialog.getByRole('button', label);
  const tab = label => dialog.getByRole('tab', label);
  const coords = dialog.getByLabel('خط العرض، خط الطول');
  const card = branchRow(screen, name);
  const open = async () => {
    await app.open('/stores');
    await pressInRowMenu(screen, card, 'تعديل البيانات');
    await expect(tab('بيانات المتجر')).toHaveAttribute('aria-selected', 'true');
    await expect(dialog.getByLabel('اسم المتجر')).toHaveValue(name);
  };
  await expect(tab('بيانات المتجر')).toHaveAttribute('aria-selected', 'true');
  await dialog.getByLabel('اسم المتجر').fill(name);
  await dialog.getByLabel('مدير المتجر').selectOption({ value: String(manager.store_manager_id) });
  // Owner 2026-12-21: each English field sits beside its Arabic one in the store section; no English section.
  await expect(tab('الإنجليزية')).toHaveCount(0);
  const english = [
    ['اسم المتجر بالإنجليزية', 'Midan'],
    ['العنوان بالإنجليزية', 'Damascus'],
    ['الوصف بالإنجليزية', 'First line\nSecond line'],
  ];
  for (const [label, value] of english) {
    await expect(dialog.getByLabel(label)).toHaveAttribute('dir', 'auto');
    await dialog.getByLabel(label).fill(value);
  }
  await dialog.getByLabel('رقم الهاتف الأرضي').fill('0112245777');
  await tab('الموقع والدوام').tap();
  await expect(dialog.getByText('تعذّر تحميل الخريطة.')).toBeVisible();
  await expect(coords).toHaveAttribute('dir', 'ltr');
  const warning = dialog.getByText(noLocationWarning);
  await expect(warning).toBeVisible();
  // The warning sits between the coordinates row and the hours (a locator check: the model misjudged placement).
  const inputBox = await coords.boundingBox();
  const warningBox = await warning.boundingBox();
  expect(warningBox.y).toBeGreaterThanOrEqual(inputBox.y + inputBox.height);
  expect(warningBox.y + warningBox.height).toBeLessThanOrEqual((await dialog.getByRole('heading', 'ساعات الدوام').boundingBox()).y);
  await expect(dialog.getByLabel('الفتح')).toHaveValue('10:00');
  await expect(dialog.getByLabel('الإغلاق')).toHaveValue('22:00');
  const days = dialog.getByRole('group', 'أيام العطلة الأسبوعية').getByRole('button');
  await expect(days).toHaveText(['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة']);
  await expect(section('الجمعة')).toHaveAttribute('aria-pressed', 'true');
  await section('الجمعة').tap();
  await section('الأحد').tap();
  await dialog.getByLabel('الفتح').fill('09:30');
  await dialog.getByLabel('الإغلاق').fill('18:45');
  await tab('بيانات المتجر').tap();
  await expect(dialog.getByLabel('اسم المتجر')).toHaveValue(name);
  await expect(dialog.getByLabel('اسم المتجر بالإنجليزية')).toHaveValue('Midan');
  await section('إضافة المتجر').tap();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByRole('rowheader')).toContainText(new RegExp(name + '\\s*بلا موقع'));
  await open();
  await tab('الموقع والدوام').tap();
  await expect(coords).toHaveValue('');
  await expect(dialog.getByLabel('الفتح')).toHaveValue('09:30');
  await expect(dialog.getByLabel('الإغلاق')).toHaveValue('18:45');
  await expect(section('الأحد')).toHaveAttribute('aria-pressed', 'true');
  await expect(section('الجمعة')).toHaveAttribute('aria-pressed', 'false');
  await coords.fill('33.501، 36.292');
  await expect(dialog.getByText(noLocationWarning)).toHaveCount(0);
  await tab('بيانات المتجر').tap();
  await expect(dialog.getByLabel('رقم الهاتف الأرضي')).toHaveValue('0112245777');
  await dialog.getByLabel('رقم الهاتف الأرضي').fill('');
  for (const [label, value] of english) {
    await expect(dialog.getByLabel(label)).toHaveValue(value);
    await dialog.getByLabel(label).fill('');
  }
  await section('حفظ التعديلات').tap();
  await expect(dialog).toHaveCount(0);
  await expect(card).toBeVisible();
  await expect(card.getByText('بلا موقع')).toHaveCount(0);
  await expect(card).not.toContainText(/33\.501|09:30|18:45/);
  await open();
  for (const [label] of english) await expect(dialog.getByLabel(label)).toHaveValue('');
  await expect(dialog.getByLabel('رقم الهاتف الأرضي')).toHaveValue('');
  await tab('الموقع والدوام').tap();
  await expect(coords).toHaveValue('33.501, 36.292');
  await section('مسح الموقع').tap();
  await expect(dialog.getByText(noLocationWarning)).toBeVisible();
  await section('حفظ التعديلات').tap();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByText('بلا موقع')).toBeVisible();
});

async function openSeedStoreDialog(browser, app, screen) {
  await mockMapHost(browser, { fail: true });
  await app.open('/stores');
  const card = branchRow(screen, SEED.store);
  await expect(card).toBeVisible({ timeout: 15_000 });
  await pressInRowMenu(screen, card, 'تعديل البيانات');
  const dialog = screen.getByRole('dialog');
  return {
    dialog,
    button: name => dialog.getByRole('button', name),
    tab: name => dialog.getByRole('tab', name),
    coords: dialog.getByLabel('خط العرض، خط الطول'),
    opens: dialog.getByLabel('الفتح'),
    closes: dialog.getByLabel('الإغلاق'),
    englishName: dialog.getByLabel('اسم المتجر بالإنجليزية'),
    phone: dialog.getByLabel('رقم الهاتف'),
  };
}

test('store visit mistakes are caught before saving, in form order, and keep the draft', { session: 'admin' }, async ({ app, browser, screen }) => {
  const puts = [];
  await browser.route(/\/api\/admin\/stores\/\d+$/, async (route) => {
    if (route.request.method === 'PUT') puts.push(route.request.postData);
    await route.continue();
  });
  const { dialog, button, tab, coords, opens, closes, englishName } = await openSeedStoreDialog(browser, app, screen);
  const save = () => button('حفظ التعديلات').tap();
  // Owner round 2 (#368): one hint at the end of the store section describes all three English fields.
  const hint = 'إذا تركت أي حقل بالإنجليزية فارغاً، يظهر النص المترجم تلقائياً، أو النص العربي إذا لم تتوفّر ترجمة.';
  await expect(dialog.getByText(hint)).toHaveCount(1);
  const describedBy = (name) => browser.evaluate((field) => (document.querySelector(`[name="${field}"]`)
    ?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)
    .map(id => document.getElementById(id)?.textContent?.trim() ?? `missing #${id}`), name);
  for (const name of ['name_en', 'description_en', 'address_en']) expect(await describedBy(name)).toEqual([hint]);

  await englishName.fill('A'.repeat(256));
  await tab('الموقع والدوام').tap();
  await coords.fill('33, 181');
  await opens.fill('10:00');
  await closes.fill('09:00');
  for (const day of ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس']) await button(day).tap();
  // The English name sits in the store section, so it comes first in form order.
  await save();
  await expect(englishName).toBeFocused();
  await expect(englishName).toHaveValue('A'.repeat(256));
  await expect(dialog.getByText('الحد الأقصى 255 حرف')).toBeVisible();
  // The field's own error comes first, then the shared hint: neither replaces the other.
  expect(await describedBy('name_en')).toEqual(['الحد الأقصى 255 حرف', hint]);
  await englishName.fill('Coast');
  await save();
  await expect(coords).toBeFocused();
  await expect(coords).toHaveValue('33, 181');
  await expect(coords).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('أدخل خط العرض ثم خط الطول ضمن النطاق الصحيح')).toBeVisible();
  await expect(dialog.getByText('يجب أن يكون الإغلاق بعد الفتح')).toBeVisible();
  await expect(dialog.getByText('اترك يوم عمل واحد على الأقل')).toBeVisible();
  await coords.fill('33, 36');
  await expect(coords).toHaveAttribute('aria-invalid', 'false');
  await button('الأحد').tap();
  await closes.fill('10:00');
  await save();
  await expect(closes).toBeFocused();
  await expect(dialog.getByText('يجب أن يكون الإغلاق بعد الفتح')).toBeVisible();
  await expect(button('الأحد')).toHaveAttribute('aria-pressed', 'false');
  await expect(button('السبت')).toHaveAttribute('aria-pressed', 'true');
  await opens.fill('');
  await save();
  await expect(opens).toBeFocused();
  await expect(dialog.getByText('حدّد وقت الفتح')).toBeVisible();
  expect(puts).toEqual([]);
  await button('إلغاء').tap();
  await discardTyped(screen);
});

test('a refused store save shows each server error beside its field and opens the earliest section', { session: 'admin' }, async ({ app, browser, screen }) => {
  const puts = [];
  // Errors only the server can find, such as a concurrent change to the hours, arrive as one 422.
  await browser.route(/\/api\/admin\/stores\/\d+$/, async (route) => {
    if (route.request.method !== 'PUT') return route.continue();
    puts.push(JSON.parse(route.request.postData || '{}'));
    await route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: {
      'visit.lat': ['Enter latitude from -90 to 90 with longitude.'],
      'visit.closes': ['Closing time must be after opening time.'],
      'visit.off': ['Choose distinct weekdays and keep at least one working day.'],
      'visit.name_en': ['Enter a name of up to 255 characters.'],
      phone: ['The phone field must not be greater than 255 characters.'],
      landline: ['The landline field must not be greater than 255 characters.'],
    } } });
  });
  const { dialog, button, tab, coords, closes, englishName, phone } = await openSeedStoreDialog(browser, app, screen);
  await englishName.fill('Coast');
  await tab('الموقع والدوام').tap();
  await coords.fill('33.5, 36.3');
  // Saved from «الموقع والدوام»: the 422's earliest field is the English name, so the store section opens.
  await button('حفظ التعديلات').tap();
  await expect(tab('بيانات المتجر')).toHaveAttribute('aria-selected', 'true');
  await expect(tab('الموقع والدوام')).toHaveAttribute('aria-selected', 'false');
  // The English name comes before the phones in the store section.
  await expect(englishName).toBeFocused();
  await expect(englishName).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('الحد الأقصى 255 حرف')).toBeVisible();
  await expect(phone).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByLabel('رقم الهاتف الأرضي')).toHaveAttribute('aria-invalid', 'true');
  expect(puts).toHaveLength(1);
  expect(puts[0].visit).toMatchObject({ lat: 33.5, lng: 36.3, name_en: 'Coast' });
  await tab('الموقع والدوام').tap();
  await expect(coords).toHaveValue('33.5, 36.3');
  await expect(coords).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('أدخل خط العرض ثم خط الطول ضمن النطاق الصحيح')).toBeVisible();
  await expect(closes).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('يجب أن يكون الإغلاق بعد الفتح')).toBeVisible();
  await expect(dialog.getByText('اترك يوم عمل واحد على الأقل')).toBeVisible();
  await tab('بيانات المتجر').tap();
  await expect(englishName).toHaveValue('Coast');
  await expect(englishName).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByText('الحد الأقصى 255 حرف')).toBeVisible();
  await button('إلغاء').tap();
  await discardTyped(screen);
});

test('moving the branch pin updates coordinates, and clearing and replacing it changes the public directory', async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  await browser.setViewport({ width: 1440, height: 1000 });
  await app.open('/');
  const storeLink = screen.getByRole('link', 'العودة إلى المتجر');
  const directoryUrl = new URL('/branches', await storeLink.getAttribute('href')).href;
  const admin = credentials.user('admin');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('main').getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });

  const stamp = Date.now();
  const name = `فرع الخريطة ${stamp}`;
  const { storeId } = await seedBranch(browser, {
    managerEmail: `map-${stamp}@example.com`, managerLastName: `Map ${stamp}`, branchName: name,
    branch: { visit: { lat: 33.52, lng: 36.29 } },
  });
  const card = branchRow(screen, name);
  const dialog = screen.getByRole('dialog');
  const coords = dialog.getByLabel('خط العرض، خط الطول');
  const marker = dialog.getByRole('button', 'Map marker');
  const map = dialog.getByRole('region', 'خريطة الفروع');
  const directory = screen.getByRole('region', 'الفروع على الخريطة');
  const sign = directory.getByRole('button', name, { exact: true });
  const branch = screen.getByRole('main').getByRole('article', name);
  async function editLocation() {
    await app.open('/stores');
    await pressInRowMenu(screen, card, 'تعديل البيانات');
    await dialog.getByRole('tab', 'الموقع والدوام').tap();
  }
  async function saveAndCheckLocation(located: boolean) {
    await dialog.getByRole('button', 'حفظ التعديلات').tap();
    await expect(dialog).toHaveCount(0);
    await expect(rowMenu(card)).toBeEnabled();
    await expect(card.getByText('بلا موقع')).toHaveCount(located ? 0 : 1);
    const response = browser.waitForResponse('**/api/customers/branches');
    await browser.goto(directoryUrl);
    const { branches } = await (await response).json();
    expect(branches.some(branch => branch.id === storeId)).toBe(located);
    await expect(directory).toBeVisible({ timeout: 15_000 });
    // The map region is already visible while the branches are loading.
    await expect(browser.locator('.vs-map')).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
    await expect(screen.getByRole('main').getByRole('article')).toHaveCount(branches.length);
    await expect(sign).toHaveCount(located ? 1 : 0);
    await expect(branch).toHaveCount(located ? 1 : 0);
  }

  await editLocation();
  await expect(marker).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', 'مسح الموقع').tap();
  await expect(marker).toHaveCount(0);
  await expect(coords).toHaveValue('');
  await expect(dialog.getByText(noLocationWarning)).toBeVisible();
  await map.tap();
  await expect(marker).toBeVisible();
  const [lat, lng] = (await coords.inputValue()).split(', ').map(Number);
  expect(lat).toBeCloseTo(33.513, 3);
  expect(lng).toBeCloseTo(36.301, 3);
  const pin = await marker.boundingBox();
  const x = pin.x + pin.width / 2;
  const y = pin.y + pin.height / 2;
  await browser.mouse.move(x, y);
  await browser.mouse.down();
  for (let i = 1; i <= 8; i++) await browser.mouse.move(x + i * 7, y + i * 4);
  await browser.mouse.up();
  await expect.poll(async () => Number((await coords.inputValue()).split(', ')[1])).toBeGreaterThan(lng);
  expect(Number((await coords.inputValue()).split(', ')[0])).toBeLessThan(lat);
  await dialog.getByRole('button', 'مسح الموقع').tap();
  await saveAndCheckLocation(false);

  await editLocation();
  await expect(coords).toHaveValue('');
  await expect(marker).toHaveCount(0);
  await coords.fill('33.5116, 36.3041');
  await coords.press('Control+a');
  await coords.press('Control+c');
  await dialog.getByRole('button', 'مسح الموقع').tap();
  await expect(marker).toHaveCount(0);
  await coords.press('Control+v');
  await expect(coords).toHaveValue('33.5116, 36.3041');
  await expect(marker).toBeVisible({ timeout: 15_000 });
  await saveAndCheckLocation(true);
  await sign.tap();
  await expect(branch).toHaveAttribute('data-chosen', 'true');
  await expect(branch.getByRole('link', `دلّني على الطريق ${name}`)).toHaveAttribute('href',
    'https://www.google.com/maps/dir/?api=1&destination=33.5116%2C36.3041');
});

test('English location editing on a dark phone keeps small coordinates editable and reports invalid pairs', { session: 'admin' }, async ({ app, browser, screen }) => {
  await mockMapHost(browser);
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/stores');
  await expect(branchRow(screen, SEED.store)).toBeVisible({ timeout: 15_000 });
  const stamp = Date.now();
  const name = `Meridian ${stamp}`;
  await seedBranch(browser, {
    managerEmail: `meridian-${stamp}@example.com`, managerLastName: `Meridian ${stamp}`, branchName: name,
    branch: { visit: { lat: 51.4779, lng: -0.0000001 } },
  });
  await app.open('/stores');
  await choosePreference(screen, 'اللغة', 'English');
  try {
    await choosePreference(screen, 'Appearance', 'Dark');
    await pressInRowMenu(screen, branchRow(screen, name), 'Edit details');
    const dialog = screen.getByRole('dialog');
    const dark = browser.waitForResponse('https://tiles.openfreemap.org/styles/dark');
    await dialog.getByRole('tab', 'Location & hours').tap();
    await dark;
    const coords = dialog.getByLabel('Latitude, longitude');
    await expect(coords).toHaveValue('51.4779, -0.0000001');
    await expect(dialog.getByRole('button', 'Map marker')).toBeVisible({ timeout: 15_000 });
    await coords.fill('https://maps.google.com/');
    await dialog.getByRole('button', 'Save changes').tap();
    await expect(coords).toBeFocused();
    await expect(dialog.getByText('Enter latitude, longitude')).toBeVisible();
    await coords.fill('91, 36');
    await dialog.getByRole('tab', 'Store').tap();
    await dialog.getByRole('button', 'Save changes').tap();
    await expect(coords).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByText('Enter latitude, longitude')).toBeVisible();
    await expect(coords).toHaveValue('91, 36');
    await dialog.getByRole('button', 'Clear').tap();
    await expect(dialog.getByText('Without a location, this branch won’t appear on Our branches.')).toBeVisible();
    await dialog.getByRole('button', 'Cancel').tap();
    await discardTyped(screen, true);
  } finally {
    if (await screen.getByRole('dialog').isVisible()) await app.open('/stores');
    await choosePreference(screen, 'Language', 'العربية');
    await choosePreference(screen, 'المظهر', 'النظام');
  }
});

test('a new store without a location is clear in the Arabic store dialog', { session: 'admin', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await mockMapHost(browser);
  await browser.setViewport({ width: 1440, height: 1100 });
  await app.open('/stores');
  await screen.getByRole('button', 'إضافة متجر جديد').tap();
  const dialog = screen.getByRole('dialog', 'إضافة متجر جديد');
  await dialog.getByRole('tab', 'الموقع والدوام').tap();
  await expect(dialog.getByRole('region', 'خريطة الفروع')).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText(noLocationWarning)).toBeVisible();
  // Sizes are locator checks (the model misjudges them): «مسح الموقع» matches the footer buttons' height.
  const [clear, cancel] = [await dialog.getByRole('button', 'مسح الموقع').boundingBox(), await dialog.getByRole('button', 'إلغاء').boundingBox()];
  expect(Math.abs(clear.height - cancel.height)).toBeLessThan(1);
  // It is off while there is no location, so its outline is too pale for the model.
  const outline = await browser.evaluate(() => {
    const button = [...document.querySelectorAll('[role="dialog"] button')].find((item) => item.textContent?.trim() === 'مسح الموقع')!;
    const { borderTopWidth, borderTopStyle } = getComputedStyle(button);
    return `${borderTopWidth} ${borderTopStyle}`;
  });
  expect(outline).toBe('1px solid');
  // The chosen tab stands on a tile of its own. In a dialog the strip under it is nearly as light, so this is measured too.
  const tiles = await browser.evaluate(() => [...document.querySelectorAll('[role="dialog"] [role="tab"]')].map((tab) => `${tab.textContent?.trim()}: ${getComputedStyle(tab).backgroundColor === 'rgba(0, 0, 0, 0)' ? 'none' : 'tile'}`));
  expect(tiles).toEqual(['بيانات المتجر: none', 'الموقع والدوام: tile']);
  await agent.assert(
    'In the Arabic store dialog, two text tabs stand at the top, بيانات المتجر and الموقع والدوام. Below the map, the coordinates field holds only a grey example, and beside it stands the button مسح الموقع, which is pale because there is nothing to clear yet. Right under them, before the hours, a brown warning with a crossed map-pin icon says that the branch will not appear on the branches page. The warning is easy to read, and nothing overlaps or clips it.',
    { vision: true, timeout: 120_000 },
  );
});
