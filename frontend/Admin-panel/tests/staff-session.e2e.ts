import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('admin session screen keeps auth preferences available through an outage and retry', async ({ app, browser, screen }) => {
  await browser.emulateMedia({ colorScheme: 'dark' });
  let releaseCheck = () => {};
  let releaseRetry = () => {};
  let markCheckSeen = () => {};
  let markRetrySeen = () => {};
  const checkSeen = new Promise<void>((resolve) => { markCheckSeen = resolve; });
  const heldCheck = new Promise<void>((resolve) => { releaseCheck = resolve; });
  const retrySeen = new Promise<void>((resolve) => { markRetrySeen = resolve; });
  const heldRetry = new Promise<void>((resolve) => { releaseRetry = resolve; });
  let checkCount = 0;
  await browser.route('**/api/staff/me', async (route) => {
    checkCount += 1;
    if (checkCount === 1) {
      markCheckSeen();
      await heldCheck;
      await route.abort();
    } else if (checkCount === 2) {
      markRetrySeen();
      await heldRetry;
      await route.continue();
    } else await route.continue();
  });

  await app.open('/');
  await checkSeen;
  try {
    await expect(screen.getByRole('status')).toContainText('جارٍ التحقق من الجلسة');
    await screen.getByLabel('اللغة').selectOption({ value: 'en' });
    await screen.getByLabel('Appearance').selectOption({ value: 'light' });
    await expect(screen.getByRole('status')).toContainText('Checking your session');
  } finally {
    releaseCheck();
  }

  await expect(screen.getByRole('alert')).toContainText('Could not connect to the server');
  await screen.getByRole('button', 'Try again').tap();
  await retrySeen;
  try {
    await expect(screen.getByRole('status')).toContainText('Checking your session');
  } finally {
    releaseRetry();
  }
  await expect(screen.getByRole('heading', 'Staff sign in')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByLabel('Language')).toHaveValue('en');
  await screen.getByRole('button', 'Sign in').tap();
  const toast = screen.getByRole('region', 'Notifications').getByRole('alert');
  await expect(toast).toHaveText('Check the highlighted fields and try again.');
  await expect(toast.getByRole('button', 'Dismiss notification')).toBeVisible();
  await expect(screen.getByLabel('Email address')).toBeFocused();
  expect(await browser.evaluate(() => ({
    language: localStorage.getItem('damascene.auth.staff.language.v1'),
    theme: localStorage.getItem('damascene.auth.staff.theme.v1'),
  }))).toEqual({ language: 'en', theme: 'light' });
});

test('admin standalone staff session survives reload and ends on logout', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  await app.open('/');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await expect(screen.getByRole('complementary').getByText('Damascene Art')).toBeVisible();
  const backToStore = screen.getByRole('link', 'العودة إلى المتجر');
  await expect(backToStore).toBeVisible();
  await screen.getByRole('checkbox', 'تذكرني').check();
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('banner').getByText('الرئيسية', { visible: true })).toBeVisible({ timeout: 10_000 });
  expect((await browser.cookies()).some((cookie) => cookie.name === 'damascene_staff_session' && cookie.httpOnly)).toBe(true);
  await browser.reload();
  await expect(screen.getByRole('banner').getByText('الرئيسية', { visible: true })).toBeVisible({ timeout: 10_000 });
  await app.open('/staff/login?next=%2Fprofile');
  await expect(browser).toHaveURL('/profile');
  await expect(screen.getByRole('banner').getByText('الملف الشخصي', { visible: true })).toBeVisible();
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await browser.reload();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await backToStore.tap();
  await expect(screen.getByRole('banner')).toBeVisible();
  await expect(screen.getByRole('contentinfo')).toBeVisible();
});

test('standalone staff login returns an authenticated admin to a nested order link', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  const order = await browser.evaluate(async () => {
    const response = await fetch('/api/admin/orders', { headers: { Accept: 'application/json' } });
    const { id, order_number } = (await response.json()).data.orders[0];
    return { id, order_number };
  });
  await app.open(`/staff/login?${new URLSearchParams({ next: `/orders/${order.id}` })}`);
  await expect(browser).toHaveURL(`/orders?tab=all-orders&order=${order.id}`);
  await expect(screen.getByRole('dialog', `الطلب ${order.order_number}`)).toBeVisible({ timeout: 15_000 });
});

test('a staff member without admin access keeps their session on 403', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/');
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Appearance').selectOption({ value: 'light' });
  expect(await browser.evaluate(() => getComputedStyle(document.querySelector('main [data-auth-theme]')!).colorScheme)).toBe('light');
  await screen.getByLabel('Email address').fill(manager.username);
  await screen.getByLabel('Password').fill(manager.password);
  await screen.getByRole('button', 'Sign in').tap();
  await expect(screen.getByRole('heading', 'Your dashboard is unavailable')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('alert')).toContainText('Your sign-in succeeded, but your role dashboard could not be reached right now.');
  await expect(screen.getByText(/Signed in as/)).toBeVisible();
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
  await expect(screen.getByRole('heading', 'You do not have permission to view this page')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText('Your dashboard is not available here.')).toBeVisible();
  await expect(screen.getByRole('link', 'Return to your dashboard')).toHaveCount(0);
  expect(await browser.evaluate(() => ({
    status: document.querySelector('main [data-route-status]')?.getAttribute('data-route-status') ?? null,
    legacy: document.querySelectorAll('.auth-state__card, main select, main button').length,
  }))).toEqual({ status: '403', legacy: 0 });
  expect(await browser.evaluate(() => ({
    language: localStorage.getItem('damascene.auth.staff.language.v1'),
    theme: localStorage.getItem('damascene.auth.staff.theme.v1'),
    scheme: getComputedStyle(document.querySelector('.auth-theme-surface')!).colorScheme,
  }))).toEqual({ language: 'en', theme: 'light', scheme: 'light' });
  expect((await browser.cookies()).some((cookie) => cookie.name === 'damascene_staff_session' && cookie.httpOnly)).toBe(true);
  await browser.reload();
  await expect(screen.getByRole('heading', 'You do not have permission to view this page')).toBeVisible({ timeout: 10_000 });
  await browser.evaluate(async () => {
    const xsrf = document.cookie.split('; ').find((item) => item.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length);
    if (!xsrf) throw new Error('Staff CSRF cookie is unavailable.');
    const response = await fetch('/api/staff/logout', { method: 'POST', credentials: 'include', headers: { 'X-XSRF-TOKEN': decodeURIComponent(xsrf) } });
    if (!response.ok) throw new Error(`Staff fixture logout failed (${response.status}).`);
  });
});

test('an admin replies to a review using the staff session', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await expect(screen.getByRole('navigation')).toBeVisible();
  await screen.getByRole('navigation').getByRole('link', 'التقييمات والمراجعات').tap();
  // The list opens on product reviews; this review is a store rating.
  await screen.getByRole('main').getByRole('group', 'نوع التقييم').getByRole('button', /^تقييمات خدمة المتجر/).tap();
  const reviewRow = screen.getByRole('region', 'قائمة المراجعة').getByRole('button').filter({ hasText: 'Very nice customer support.' });
  await expect(reviewRow).toBeVisible({ timeout: 10_000 });
  await reviewRow.tap();
  await screen.getByRole('article').getByRole('region', 'تواصل خاص').getByRole('button', 'بريد').tap();
  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel('نص الرد').fill('شكراً جزيلاً على تقييمك الكريم');
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/admin/reviews/*/*/reply'),
    dialog.getByRole('button', 'إرسال الرد').tap(),
  ]);
  expect(response.status).toBe(200);
  await expect(screen.getByText('تم إرسال الرد إلى العميل')).toBeVisible();
});

test('a rejected logout request reports the failure and enables another attempt', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/staff/logout', route => route.abort());
  await app.open('/');
  const account = screen.getByRole('button', 'قائمة الحساب');
  const signOut = screen.getByRole('button', 'تسجيل الخروج');
  await account.tap();
  await signOut.tap();
  await expect(screen.getByRole('alert')).toContainText('تعذّر تسجيل الخروج، أعد المحاولة.');
  await account.tap();
  await expect(signOut).toBeEnabled();
});

// #243: a refused sign-out says so; the session and the live connection stay until one succeeds.
test('#243 a failed sign-out says so and keeps the session and its live updates', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await expect(screen.getByRole('banner').getByText('الرئيسية', { visible: true })).toBeVisible({ timeout: 15_000 });
  // The header's live notifications ride one Reverb socket (pusher-js keeps every client in Pusher.instances).
  const socketState = () => browser.evaluate(() => {
    const live = (window as typeof window & { __liveSocket?: { connection: { state: string } } }).__liveSocket;
    return live?.connection.state ?? 'none';
  });
  await expect.poll(() => browser.evaluate(() => {
    const clients = (window as typeof window & { Pusher?: { instances: Array<{ connection: { state: string } }> } }).Pusher?.instances ?? [];
    const live = clients.at(-1);
    if (live?.connection.state === 'connected') Object.assign(window, { __liveSocket: live });
    return live?.connection.state ?? 'none';
  }), { timeout: 15_000 }).toBe('connected');

  // The sign-out answers 500 only once the account menu has been closed.
  let signOutRequests = 0;
  let releaseSignOut = () => {};
  const signOutHeld = new Promise<void>((resolve) => { releaseSignOut = resolve; });
  await browser.route('**/api/staff/logout', async (route) => {
    signOutRequests += 1;
    await signOutHeld;
    await route.fulfill({ status: 500, json: { message: 'Server Error' } });
  });
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await browser.keyboard.press('Escape');
  await expect(screen.getByRole('button', 'تسجيل الخروج')).toBeHidden();
  releaseSignOut();

  await expect(screen.getByRole('alert')).toContainText('تعذّر تسجيل الخروج، أعد المحاولة.');
  expect(signOutRequests).toBe(1);
  expect(await socketState()).toBe('connected');
  await expect(screen.getByRole('banner').getByText('الرئيسية', { visible: true })).toBeVisible();
  expect(await browser.evaluate(async () => (await fetch('/api/staff/me', { credentials: 'include' })).status)).toBe(200);
});

// #179: only the server can end a session. A lost connection on a return to the window keeps the page
// under the retry card, with the open dialog, its text and its focus.
const FORM_DIALOGS = [
  { kind: 'the browser’s own dialog', page: '/messages', open: 'محادثة جديدة', field: 'تصفية المدراء', back: 'focus' },
  { kind: 'the shared dialog', page: '/users', open: 'إضافة مستخدم جديد', field: 'الاسم الأول', back: 'back-forward cache' },
];
for (const { kind, page, open, field, back } of FORM_DIALOGS) {
  test(`#179 a lost connection keeps what was typed in ${kind} (return by ${back})`, { session: 'admin' }, async ({ app, browser, screen }) => {
    await app.open(page);
    await screen.getByRole('main').getByRole('button', open).first().tap();
    const typed = screen.getByRole('dialog').getByLabel(field).first();
    await typed.fill('مسودة');
    await expect(typed).toBeFocused();

    await browser.route('**/api/staff/me', (route) => route.abort());
    await browser.evaluate((cached) => {
      window.dispatchEvent(cached ? new PageTransitionEvent('pageshow', { persisted: true }) : new Event('focus'));
    }, back !== 'focus');
    const retry = screen.getByRole('button', 'إعادة المحاولة');
    await expect(screen.getByRole('alert')).toContainText('تعذّر الاتصال بالخادم');
    await expect(retry).toBeFocused();
    await expect(typed).toBeHidden();

    // The keyboard reaches the card only: Escape does not close the form under it.
    await browser.keyboard.press('Escape');
    await browser.keyboard.press('Escape');
    await expect(retry).toBeFocused();
    await browser.unroute('**/api/staff/me');
    await browser.keyboard.press('Enter');
    await expect(typed).toBeFocused();
    await expect(typed).toHaveValue('مسودة');
    await expect(retry).toHaveCount(0);
  });
}

test('#179 a return to the window gives back the focus and the scrolling', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 500 });
  await app.open('/categories');
  const edit = screen.getByRole('main').getByRole('button', 'تعديل').last();
  await edit.focus();
  await expect(edit).toBeFocused();
  const scrolled = () => browser.evaluate(() => document.querySelector('main')!.scrollTop);
  const before = await scrolled();
  expect(before).toBeGreaterThan(0);

  let asked = 0;
  let answer = () => {};
  await browser.route('**/api/staff/me', async (route) => {
    const held = new Promise<void>((resolve) => { answer = resolve; });
    asked += 1;
    await held;
    await route.continue();
  });
  for (const [index, cached] of [false, true].entries()) {
    await browser.evaluate((persisted) => {
      window.dispatchEvent(persisted ? new PageTransitionEvent('pageshow', { persisted: true }) : new Event('focus'));
    }, cached);
    // While the server is asked, the page is hidden.
    await expect(edit).toBeHidden();
    await expect.poll(() => asked).toBe(index + 1);
    answer();
    await expect(edit).toBeFocused();
    expect(await scrolled()).toBe(before);
  }
});
