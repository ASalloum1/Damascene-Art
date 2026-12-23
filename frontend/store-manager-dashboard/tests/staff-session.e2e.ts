import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('gateway login opens the requested page in the signed-in manager’s dashboard', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await app.open('/staff/login?next=%2Fprofile');
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/store/profile');
  await expect(screen.getByRole('heading', 'Store Manager One', { level: 2 })).toBeVisible({ timeout: 10_000 });
});

test('store manager session survives reload and ends on logout', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await expect(screen.getByRole('complementary').getByRole('link', 'العودة إلى المتجر')).toBeVisible();
  await screen.getByLabel('البريد الإلكتروني').fill(manager.username);
  await screen.getByLabel('كلمة المرور').fill(manager.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('button', 'قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/store/');
  const [themes] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/themes'),
    screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'توليد المشهد التسويقي').tap(),
  ]);
  expect(themes.status).toBe(200);
  expect((await browser.cookies()).some((cookie) => cookie.name === 'damascene_staff_session' && cookie.httpOnly)).toBe(true);
  await browser.reload();
  await expect(screen.getByRole('button', 'قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
});

test('same staff identity stays mounted but hidden until a bfcache session check succeeds', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/');
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('link', 'الملف الشخصي').tap();
  await expect(screen.getByRole('button', 'تغيير الصورة')).toBeVisible();
  const draftName = screen.getByLabel('الاسم الأول');
  const draftEmail = screen.getByLabel('البريد الإلكتروني');
  await draftName.fill('مسودة غير محفوظة');
  await draftEmail.fill('draft@example.com');

  let releaseSessionCheck = () => {};
  let releaseResponse!: () => void;
  let intercepted!: () => void;
  const interceptedRequest = new Promise<void>((resolve) => { intercepted = resolve; });
  const heldResponse = new Promise<void>((resolve) => { releaseResponse = resolve; releaseSessionCheck = resolve; });
  await browser.route('**/api/staff/me', async (route) => {
    intercepted();
    await heldResponse;
    await route.continue();
  });
  try {
    await browser.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await interceptedRequest;
    expect(await browser.evaluate(() => document.getElementById('root')?.hidden)).toBe(true);
    expect(await browser.evaluate(() => {
      const wrapper = document.querySelector<HTMLElement>('#root [inert]');
      return Boolean(wrapper?.hidden && wrapper.getAttribute('aria-hidden') === 'true');
    })).toBe(true);
    expect(await browser.evaluate(() => {
      const label = Array.from(document.querySelectorAll('label')).find((item) => item.textContent?.trim() === 'الاسم الأول');
      return label ? (document.getElementById(label.htmlFor) as HTMLInputElement | null)?.value : undefined;
    })).toBe('مسودة غير محفوظة');
    expect(await browser.evaluate(() => {
      const valueFor = (labelText: string) => {
        const label = Array.from(document.querySelectorAll('label')).find((item) => item.textContent?.trim() === labelText);
        return label ? (document.getElementById(label.htmlFor) as HTMLInputElement | null)?.value : undefined;
      };
      return { firstName: valueFor('الاسم الأول'), email: valueFor('البريد الإلكتروني') };
    })).toEqual({ firstName: 'مسودة غير محفوظة', email: 'draft@example.com' });
    const responsePromise = browser.waitForResponse('**/api/staff/me');
    releaseResponse();
    const response = await responsePromise;
    expect(response.status).toBe(200);
    await expect(screen.getByRole('button', 'تغيير الصورة')).toBeVisible();
    expect(await browser.evaluate(() => document.getElementById('root')?.hidden)).toBe(false);
    await expect(draftName).toHaveValue('مسودة غير محفوظة');
    await expect(draftEmail).toHaveValue('draft@example.com');
  } finally {
    releaseSessionCheck();
  }
});

// #179: only the server can end a session, so a server error keeps the page and what was typed in it.
test('#179 a server error on a return to the window keeps the page, its text and its focus', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/profile');
  const draftName = screen.getByLabel('الاسم الأول');
  await draftName.fill('مسودة غير محفوظة');
  await browser.route('**/api/staff/me', (route) => route.fulfill({ status: 503, json: { message: 'Service Unavailable' } }));
  await browser.evaluate(() => window.dispatchEvent(new Event('focus')));
  const retry = screen.getByRole('button', 'إعادة المحاولة');
  await expect(screen.getByRole('alert')).toContainText('تعذّر الاتصال بالخادم');
  await expect(retry).toBeFocused();
  await expect(draftName).toBeHidden();
  await browser.unroute('**/api/staff/me');
  await browser.keyboard.press('Enter');
  await expect(draftName).toBeFocused();
  await expect(draftName).toHaveValue('مسودة غير محفوظة');
});

test('online manager opens the online dashboard with a staff session', async ({ app, browser, screen }) => {
  const online = credentials.user('online');
  await app.open('/staff/login');
  await expect(screen.getByRole('link', 'دخول الزبائن')).toBeVisible();
  await screen.getByLabel('البريد الإلكتروني').fill(online.username);
  await screen.getByLabel('كلمة المرور').fill(online.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('banner').getByText('الرئيسية', { visible: true })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'طلبات الزبائن')).toBeVisible();
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
});

test('unsupported avatar upload stays disabled and sends no request', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  await app.open('/staff/login');
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Email address').fill(manager.username);
  await screen.getByLabel('Password').fill(manager.password);
  await screen.getByRole('button', 'Sign in').tap();
  await screen.getByRole('button', 'Account menu').tap();
  await screen.getByRole('link', 'Profile').tap();
  await expect(screen.getByRole('button', 'Change photo')).toBeVisible();
  await expect(screen.getByText('Profile photo uploads are not available yet.')).toBeVisible();
  const result = await browser.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find((item) => item.textContent?.trim() === 'Change photo');
    if (!button) throw new Error('Avatar button is missing.');
    const originalFetch = window.fetch;
    let avatarRequests = 0;
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (new URL(url, window.location.href).pathname === '/api/store-manager/profile/avatar') avatarRequests += 1;
      return originalFetch(input, init);
    };
    button.click();
    window.fetch = originalFetch;
    return { disabled: button.disabled, fileInputs: document.querySelectorAll('input[type="file"]').length, avatarRequests };
  });
  expect(result).toEqual({ disabled: true, fileInputs: 0, avatarRequests: 0 });
});

test('store dashboard checking state keeps auth preferences available and retries', async ({ app, browser, screen }) => {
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

  await app.open('/store/');
  await checkSeen;
  try {
    await expect(screen.getByRole('status')).toContainText('جارٍ التحقق من الجلسة');
    await browser.keyboard.press('Tab');
    await expect(screen.getByRole('link', 'تخطّ إلى المحتوى')).toBeFocused();
    await browser.keyboard.press('Enter');
    await expect(screen.getByRole('main')).toBeFocused();
    await screen.getByLabel('اللغة').selectOption({ value: 'en' });
    await screen.getByLabel('Appearance').selectOption({ value: 'light' });
    await expect(screen.getByRole('status')).toContainText('Checking your session');
  } finally {
    releaseCheck();
  }

  await expect(screen.getByRole('alert')).toContainText('Could not connect to the server');
  await expect(screen.getByRole('link', 'Skip to content')).toHaveCount(1);
  await expect(screen.getByRole('button', 'Try again')).toBeFocused();
  await screen.getByRole('button', 'Try again').tap();
  await retrySeen;
  try {
    await expect(screen.getByRole('status')).toContainText('Checking your session');
  } finally {
    releaseRetry();
  }
  await expect(screen.getByRole('heading', 'Staff sign in')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByLabel('Language')).toHaveValue('en');
  expect(await browser.evaluate(() => localStorage.getItem('damascene.auth.staff.language.v1'))).toBe('en');
});

function gateStatus() {
  return {
    status: document.querySelector('main [data-route-status]')?.getAttribute('data-route-status') ?? null,
    legacy: document.querySelectorAll('.auth-state__card, main select').length,
    actions: Array.from(document.querySelectorAll('main button, main a'), el => el.textContent),
  };
}

test('a branch manager denied at the admin gate can return to the branch dashboard', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/admin/pos');
  const main = screen.getByRole('main');
  await expect.soft(main.getByRole('region', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  expect.soft(await browser.evaluate(gateStatus)).toEqual({ status: '403', legacy: 0, actions: ['العودة إلى الرئيسية'] });
  await main.getByRole('button', 'العودة إلى الرئيسية').tap();
  await expect(browser).toHaveURL('/store/');
});

test('store dashboard explains an admin role denial in the saved staff language', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/staff/login');
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Appearance').selectOption({ value: 'light' });
  await screen.getByLabel('Email address').fill(admin.username);
  await screen.getByLabel('Password').fill(admin.password);
  const loginResponse = browser.waitForResponse('**/api/staff/login');
  await screen.getByRole('button', 'Sign in').tap();
  expect((await loginResponse).status).toBe(200);
  await expect(browser).toHaveURL('/admin/');

  await app.open('/store/');
  await expect(screen.getByRole('heading', 'You do not have permission to view this page')).toBeVisible({ timeout: 10_000 });
  await browser.keyboard.press('Tab');
  await expect(screen.getByRole('link', 'Skip to content')).toBeFocused();
  await browser.keyboard.press('Enter');
  await expect(screen.getByRole('main')).toBeFocused();
  expect.soft(await browser.evaluate(gateStatus)).toEqual({ status: '403', legacy: 0, actions: ['Return to Home'] });
  expect(await browser.evaluate(() => ({
    language: localStorage.getItem('damascene.auth.staff.language.v1'),
    theme: localStorage.getItem('damascene.auth.staff.theme.v1'),
    scheme: getComputedStyle(document.querySelector('.auth-theme-surface')!).colorScheme,
  }))).toEqual({ language: 'en', theme: 'light', scheme: 'light' });
  await screen.getByRole('button', 'Return to Home').tap();
  await expect(browser).toHaveURL('/admin/');
});

test('online manager product image API reuses one staff upload bootstrap across concurrent calls', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });

  await browser.evaluate(() => {
    document.cookie = 'XSRF-STAFF=; Max-Age=0; Path=/; SameSite=Lax';
  });
  expect(await browser.evaluate(() => document.cookie.includes('XSRF-STAFF='))).toBe(false);

  let releaseBootstrap = () => {};
  let markBootstrapStarted = () => {};
  const bootstrapStarted = new Promise<void>((resolve) => { markBootstrapStarted = resolve; });
  const bootstrapGate = new Promise<void>((resolve) => { releaseBootstrap = resolve; });
  let bootstrapRequests = 0;
  let uploadRequests = 0;
  await browser.route('**/sanctum/staff/csrf-cookie', async (route) => {
    bootstrapRequests += 1;
    markBootstrapStarted();
    await bootstrapGate;
    await route.continue();
  });
  await browser.route('**/api/online-manager/products/1/images', async (route) => {
    uploadRequests += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });

  try {
    await browser.evaluate(async () => {
      const moduleUrl = new URL('src/api/productImagesApi.js', `${window.location.origin}/store/`).href;
      const { upload } = await import(moduleUrl);
      const pending: Promise<unknown>[] = [];
      const start = (name: string) => {
        const file = new File([name], `${name}.png`, { type: 'image/png' });
        pending.push(upload(1, [file], { onProgress: () => {} }));
      };
      Object.assign(window, {
        __managerProductImageUploads: pending,
        __startManagerProductImageUpload: start,
      });
      start('first');
    });
    await bootstrapStarted;
    await browser.evaluate(() => Reflect.get(window, '__startManagerProductImageUpload')('second'));
    releaseBootstrap();
    await browser.evaluate(async () => Promise.all(Reflect.get(window, '__managerProductImageUploads')));

    expect(bootstrapRequests).toBe(1);
    expect(uploadRequests).toBe(2);
  } finally {
    releaseBootstrap();
  }
});

// #243: a refused sign-out says so; the session and the live connection stay until one succeeds.
test('#243 a failed sign-out says so and keeps the branch session and its live updates', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/');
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
  await expect(screen.getByRole('group', 'قائمة الحساب')).toBeHidden();
  releaseSignOut();

  // The failure is reported even after the account menu is closed.
  await expect(screen.getByRole('alert').filter({ hasText: 'تعذّر تسجيل الخروج، أعد المحاولة.' })).toBeVisible();
  expect(signOutRequests).toBe(1);
  expect(await socketState()).toBe('connected');
  await expect(screen.getByRole('banner').getByText('الرئيسية', { visible: true })).toBeVisible();
  expect(await browser.evaluate(async () => (await fetch('/api/staff/me', { credentials: 'include' })).status)).toBe(200);
});
