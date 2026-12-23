import { test } from '@e2e-dev/web';
import type { Screen } from 'e2e';
import { credentials, expect } from 'e2e';
import { createStaffJar } from './support/staff-jar.mjs';
import { toast } from './support/toast.ts';

async function expectStaffLoginToast(screen: Screen, message: string) {
  const notice = toast(screen, message);
  await expect(notice).toHaveText(message);
  await expect(notice).toHaveAttribute('aria-live', 'polite');
  await expect(notice.getByRole('link')).toHaveCount(0);
  await expect(notice.getByRole('button')).toHaveCount(1);
  await expect(notice.getByRole('button', 'إغلاق الإشعار')).toBeVisible();
  await expect(screen.getByRole('main').getByText(message)).toHaveCount(0);
  return notice;
}

test('staff login has its own panel and both public exits', async ({ app, browser, screen }) => {
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await expect(screen.getByRole('banner')).toHaveCount(0);
  await expect(screen.getByRole('contentinfo')).toHaveCount(0);
  await expect(screen.getByRole('button', 'المساعد الذكي، Damascene Art')).toHaveCount(0);
  const panel = screen.getByRole('complementary');
  await expect(panel.getByText('Damascene Art')).toBeVisible();
  await expect(panel.getByRole('list')).toHaveCount(0);
  await panel.getByRole('link', 'العودة إلى المتجر').tap();
  await expect(browser).toHaveURL('/');
  await expect(screen.getByRole('banner')).toBeVisible();
  await expect(screen.getByRole('contentinfo')).toBeVisible();
  await expect(screen.getByRole('button', 'المساعد الذكي، Damascene Art')).toBeVisible();
  await app.open('/staff/login');
  await screen.getByRole('link', 'دخول الزبائن').tap();
  await expect(browser).toHaveURL('/login');
  await expect(screen.getByRole('main').getByRole('heading', 'تسجيل الدخول')).toBeVisible();
});

test('staff login keeps both preferences beside the store link on desktop', async ({ app, browser, screen }) => {
  await app.open('/staff/login');
  const panel = screen.getByRole('complementary');
  await expect(panel.getByRole('link', 'العودة إلى المتجر')).toBeVisible();
  for (const language of ['ar', 'en']) {
    if (language === 'en') await panel.getByLabel('اللغة').selectOption({ value: 'en' });
    await expect(panel.getByRole('link', language === 'ar' ? 'العودة إلى المتجر' : 'Back to store')).toBeVisible();
    for (const width of [1440, 901]) {
      await browser.setViewport({ width, height: 900 });
      expect(await browser.evaluate(async () => {
        await document.fonts.ready;
        const panel = document.querySelector('aside')!;
        const bounds = panel.getBoundingClientRect();
        const link = panel.querySelector('a')!.getBoundingClientRect();
        const selects = [...panel.querySelectorAll('select')];
        return selects.length === 2 && selects.every((select) => {
          const rect = select.getBoundingClientRect();
          return rect.height === 44 && rect.left >= bounds.left && rect.right <= bounds.right
            && Math.abs(rect.y + rect.height / 2 - link.y - link.height / 2) < 1;
        });
      })).toBe(true);
    }
  }
});

test('staff login focuses the first invalid field and keeps both credentials LTR', async ({ app, browser, screen }) => {
  await app.open('/staff/login');
  const email = screen.getByLabel('البريد الإلكتروني');
  const password = screen.getByLabel('كلمة المرور');
  const submit = screen.getByRole('button', 'تسجيل الدخول');
  await submit.tap();
  const main = screen.getByRole('main');
  const notice = await expectStaffLoginToast(screen, 'راجع الحقول المظلّلة ثم أعد المحاولة.');
  await expect(main.getByRole('alert').filter({ hasText: 'أدخل البريد الإلكتروني.' })).toBeVisible();
  await expect(main.getByRole('alert').filter({ hasText: 'أدخل كلمة المرور.' })).toBeVisible();
  await expect(email).toBeFocused();
  await notice.getByRole('button', 'إغلاق الإشعار').tap();
  await expect(notice).toBeHidden();
  await expect(main.getByText('أدخل البريد الإلكتروني.')).toBeVisible();
  await email.fill('invalid');
  await expect(email).toBeFocused();
  await submit.tap();
  await expect(screen.getByText('أدخل بريداً إلكترونياً صحيحاً.')).toBeVisible();
  await expect(email).toBeFocused();
  await email.fill('admin@example.com');
  await submit.tap();
  await expect(password).toBeFocused();
  await expect(email).toHaveAttribute('dir', 'ltr');
  const direction = () => browser.evaluate(() => getComputedStyle(document.querySelector('input[autocomplete="current-password"]')!).direction);
  expect(await direction()).toBe('ltr');
  await screen.getByRole('button', 'إظهار الأحرف').tap();
  await expect(browser.locator('input[type="text"][autocomplete="current-password"][dir="ltr"]')).toBeVisible();
  expect(await direction()).toBe('ltr');
  await screen.getByRole('button', 'إخفاء الأحرف').tap();
  await expect(screen.getByRole('button', 'إظهار الأحرف')).toBeVisible();
  expect(await direction()).toBe('ltr');
});

test('staff login toasts follow the selected appearance and keep the message and close X readable', async ({ app, browser, screen }) => {
  await app.open('/staff/login');
  for (const [theme, system, dark] of [
    ['light', 'dark', false],
    ['dark', 'light', true],
    ['system', 'dark', true],
    ['system', 'light', false],
  ] as const) {
    await browser.emulateMedia({ colorScheme: system });
    await screen.getByLabel('المظهر').selectOption({ value: theme });
    await screen.getByRole('button', 'تسجيل الدخول').tap();
    const notice = await expectStaffLoginToast(screen, 'راجع الحقول المظلّلة ثم أعد المحاولة.');
    const colors = await browser.evaluate(() => {
      const close = document.querySelector('button[aria-label="إغلاق الإشعار"]')!;
      const toast = close.closest('[role="alert"]')!;
      const luminance = (color: string) => {
        const [r, g, b] = (color.match(/[\d.]+/g) ?? []).map(Number).map((value) => {
          const c = value / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return r * 0.2126 + g * 0.7152 + b * 0.0722;
      };
      const background = luminance(getComputedStyle(toast).backgroundColor);
      const contrast = (element: Element) => {
        const foreground = luminance(getComputedStyle(element).color);
        return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
      };
      const message = toast.querySelector('span')!;
      return { dark: background < luminance(getComputedStyle(message).color), text: contrast(message), close: contrast(close) };
    });
    expect(colors.dark).toBe(dark);
    expect(colors.text).toBeGreaterThanOrEqual(4.5);
    expect(colors.close).toBeGreaterThanOrEqual(4.5);
    await notice.getByRole('button', 'إغلاق الإشعار').tap();
    await expect(notice).toHaveCount(0);
  }
});

test('staff login reports invalid credentials without starting a session', async ({ app, screen }) => {
  await app.open('/staff/login');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await main.getByLabel('البريد الإلكتروني').fill('admin@example.com');
  await main.getByLabel('كلمة المرور').fill('incorrect-password');
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expectStaffLoginToast(screen, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.');
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveValue('admin@example.com');
});

test('staff login directs a customer to customer sign-in from the alert', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(customer.username);
  await screen.getByLabel('كلمة المرور').fill(customer.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  const alert = screen.getByRole('main').getByRole('alert');
  await expect(alert).toContainText('هذا الحساب مخصّص للزبائن.');
  await alert.getByRole('link', 'دخول الزبائن').tap();
  await expect(browser).toHaveURL('/login');
  await expect(screen.getByRole('main').getByRole('heading', 'تسجيل الدخول')).toBeVisible();
});

test('staff login explains how a disabled staff member can get help', async ({ app, screen }) => {
  const staff = createStaffJar(app.baseUrl);
  await staff.login(credentials.user('admin').username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');
  const email = 'disabled-manager@example.com';
  const password = crypto.randomUUID();
  const created = await staff.request('/api/admin/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      first_name: 'Disabled', last_name: 'Manager', role: 'store-manager', status: 'disabled',
      email, password, password_confirmation: password,
    }),
  });
  expect(created.status).toBe(201);
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(email);
  await screen.getByLabel('كلمة المرور').fill(password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expectStaffLoginToast(screen, 'هذا الحساب معطّل. تواصل مع مدير المتاجر.');
  await expect(screen.getByLabel('البريد الإلكتروني')).toHaveValue(email);
});

test('staff login reports a network failure on submit and allows another attempt', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  await browser.route('**/api/staff/login', (route) => route.abort());
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  const submit = screen.getByRole('button', 'تسجيل الدخول');
  await submit.tap();
  await expectStaffLoginToast(screen, 'تعذّر الاتصال بالخادم، تحقّق من الاتصال وحاول مرة أخرى.');
  await expect(screen.getByLabel('البريد الإلكتروني')).toHaveValue(admin.username);
  await expect(submit).toBeEnabled();
});

test('staff login supports English and digits on a narrow dark screen', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/staff/login');
  const main = screen.getByRole('main');
  const panel = main.getByRole('complementary');
  await panel.getByLabel('اللغة').selectOption({ value: 'en' });
  await panel.getByLabel('Appearance').selectOption({ value: 'dark' });
  await expect(panel.getByRole('link', 'Back to store')).toBeVisible();
  await expect(main.getByRole('link', 'Customer sign in')).toBeVisible();
  await expect(browser.locator('main [lang="en"][dir="ltr"][data-auth-theme="dark"]')).toBeVisible();
  await expect(main.getByRole('heading', 'Staff sign in')).toBeVisible();
  await main.getByLabel('Email address').fill('staff0123456789@example.com');
  await expect(main.getByLabel('Email address')).toHaveValue('staff0123456789@example.com');
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('staff-login-en-dark-mobile');
});

test.setup('customer remembers a session across reload', { sessions: ['customer'] }, async ({ app, browser, screen, session }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('token', 'staff-token-sentinel');
    localStorage.setItem('user', '{"type":"store-manager"}');
    localStorage.setItem('damascene-staff-session-event', 'preserved-event');
    localStorage.setItem('sidebarCollapsed', 'true');
  });
  await browser.reload();
  expect(await browser.evaluate(() => localStorage.getItem('token'))).toBe(null);
  expect(await browser.evaluate(() => localStorage.getItem('user'))).toBe(null);
  expect(await browser.evaluate(() => localStorage.getItem('damascene-staff-session-event'))).toBe('preserved-event');
  expect(await browser.evaluate(() => localStorage.getItem('sidebarCollapsed'))).toBe('true');
  await browser.evaluate(() => {
    const original = window.fetch;
    const audit = window as typeof window & { customerAuthHeaders: string[] };
    audit.customerAuthHeaders = [];
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/api/customers/')) audit.customerAuthHeaders.push(new Headers(init?.headers).get('Authorization') || '');
      return original(input, init);
    };
  });
  await header.getByRole('button', 'الدخول قائمة الحساب').tap();
  await header.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'تسجيل الدخول')).toBeVisible();
  await app.screenshot('customer-login-ar-light');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('checkbox', /تذكرني/).check();
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });
  const cookies = await browser.cookies();
  expect(cookies.some((cookie) => cookie.name === 'damascene_customer_session' && cookie.httpOnly)).toBe(true);
  expect(cookies.some((cookie) => cookie.name === 'XSRF-CUSTOMER' && !cookie.httpOnly)).toBe(true);
  expect(await browser.evaluate(() => localStorage.getItem('token'))).toBe(null);
  expect(await browser.evaluate(() => localStorage.getItem('user'))).toBe(null);
  const editProfile = main.getByRole('region', 'المعلومات الشخصية').getByRole('button', 'تعديل');
  await editProfile.tap();
  const firstName = main.getByLabel('الاسم الأول');
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  await firstName.fill('Layla');
  await main.getByRole('button', 'حفظ التغييرات').tap();
  await expect(main.getByText('تم حفظ معلوماتك الشخصية.')).toBeVisible();
  await expect(header.getByRole('button', 'Layla قائمة الحساب')).toBeVisible();
  await editProfile.tap();
  await firstName.fill('Rama');
  await main.getByRole('button', 'حفظ التغييرات').tap();
  await expect(main.getByRole('region', 'المعلومات الشخصية').getByText('Rama')).toBeVisible();
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible();
  expect(await browser.evaluate(() => (window as typeof window & { customerAuthHeaders: string[] }).customerAuthHeaders.every((value) => value === ''))).toBe(true);
  await browser.reload();
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('navigation', 'أقسام الحساب').getByRole('button', /^المفضلة\s*1$/).tap();
  await expect(browser).toHaveURL('/wishlist');
  await expect(main.getByRole('button', 'إزالة Copper Tray من المفضلة')).toBeVisible();
  await header.getByRole('button', 'Rama قائمة الحساب').tap();
  await header.getByRole('button', 'حسابي').tap();
  await expect(browser).toHaveURL('/account');
  await editProfile.tap();
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  await browser.evaluate(() => {
    localStorage.removeItem('damascene-staff-session-event');
    localStorage.removeItem('sidebarCollapsed');
  });
  await session.save('customer');
});

test('customer login supports English on a narrow dark screen', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/login');
  const main = screen.getByRole('main');
  await screen.getByRole('banner').getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('dialog', 'القائمة').getByRole('radio', 'English').tap();
  const drawer = screen.getByRole('dialog', 'Menu');
  await drawer.getByRole('radio', 'Dark').tap();
  await drawer.getByRole('button', 'Close menu').tap();
  await expect(main.getByRole('heading', 'Sign in')).toBeVisible();
  await expect(screen.getByRole('contentinfo')).toContainText(/©\s+\d{4}/);
  await main.getByLabel('Email address').fill('customer0123456789@example.com');
  await expect(main.getByLabel('Email address')).toHaveValue('customer0123456789@example.com');
  await main.getByLabel('Password').fill('wrong0123456789');
  await main.getByRole('button', 'Sign in').tap();
  await expect(toast(screen, 'Email or password is incorrect.')).toBeVisible();
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('customer-login-en-dark-mobile');
});

test('staff credentials explain the correct portal and leave customer login usable', async ({ app, screen }) => {
  const staff = credentials.user('admin');
  const customer = credentials.user('customer');
  await app.open('/login');
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(staff.username);
  await main.getByLabel('كلمة المرور').fill(staff.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  const notice = toast(screen, 'هذا الحساب مخصّص لمدخل المدراء.');
  await expect(notice).toBeVisible();
  await expect(notice.getByRole('link')).toHaveCount(0);
  await expect(main.getByRole('link', 'دخول المدراء')).toHaveAttribute('href', '/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });
});

test('customer session preferences persist through an outage and stay separate from staff preferences', async ({ app, browser, screen }) => {
  await browser.emulateMedia({ colorScheme: 'dark' });
  await browser.addInitScript("localStorage.setItem('damascene.auth.staff.language.v1', 'ar');");
  let releaseFirstCheck = () => {};
  let markFirstCheckSeen = () => {};
  const firstCheckSeen = new Promise<void>((resolve) => { markFirstCheckSeen = resolve; });
  const heldFirstCheck = new Promise<void>((resolve) => { releaseFirstCheck = resolve; });
  let checkCount = 0;
  await browser.route('**/api/customers/me', async (route) => {
    checkCount += 1;
    if (checkCount === 1) {
      markFirstCheckSeen();
      await heldFirstCheck;
      await route.abort();
    } else {
      await route.continue();
    }
  });

  await app.open('/login');
  await firstCheckSeen;
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');
  try {
    await expect(main.getByRole('status')).toContainText('جارٍ التحقق من الجلسة');
    await expect(main.getByRole('combobox')).toHaveCount(0);
    await header.getByRole('button', 'الدخول قائمة الحساب').tap();
    await header.getByRole('radio', 'English').tap();
    await header.getByRole('radio', 'Light').tap();
    await browser.keyboard.press('Escape');
    await expect(main.getByRole('status')).toContainText('Checking your session...');
  } finally {
    releaseFirstCheck();
  }

  await expect(main.getByRole('alert')).toContainText('Could not verify your session.');
  await expect(main.getByRole('combobox')).toHaveCount(0);
  expect(await browser.evaluate(() => getComputedStyle(document.querySelector('.auth-theme-surface')!).colorScheme)).toBe('light');
  await main.getByRole('button', 'Try again').tap();
  await expect(main.getByRole('heading', 'Sign in')).toBeVisible();
  await header.getByRole('button', 'Sign in Account menu').tap();
  await expect(header.getByRole('radio', 'English')).toHaveAttribute('aria-checked', 'true');
  await expect(header.getByRole('radio', 'Light')).toHaveAttribute('aria-checked', 'true');
  expect(await browser.evaluate(() => ({
    customerLanguage: localStorage.getItem('damascene.auth.customer.language.v1'),
    customerTheme: localStorage.getItem('damascene.auth.customer.theme.v1'),
    staffLanguage: localStorage.getItem('damascene.auth.staff.language.v1'),
  }))).toEqual({ customerLanguage: 'en', customerTheme: 'light', staffLanguage: 'ar' });
});

test('staff session preferences survive an outage and do not change customer language', async ({ app, browser, screen }) => {
  await browser.emulateMedia({ colorScheme: 'dark' });
  let releaseFirstCheck = () => {};
  let releaseRetryCheck = () => {};
  let markFirstCheckSeen = () => {};
  let markRetryCheckSeen = () => {};
  const firstCheckSeen = new Promise<void>((resolve) => { markFirstCheckSeen = resolve; });
  const heldFirstCheck = new Promise<void>((resolve) => { releaseFirstCheck = resolve; });
  const retryCheckSeen = new Promise<void>((resolve) => { markRetryCheckSeen = resolve; });
  const heldRetryCheck = new Promise<void>((resolve) => { releaseRetryCheck = resolve; });
  let checkCount = 0;
  await browser.route('**/api/staff/me', async (route) => {
    checkCount += 1;
    if (checkCount === 1) {
      markFirstCheckSeen();
      await heldFirstCheck;
      await route.abort();
    } else if (checkCount === 2) {
      markRetryCheckSeen();
      await heldRetryCheck;
      await route.continue();
    } else {
      await route.continue();
    }
  });

  await app.open('/staff/login');
  await firstCheckSeen;
  let main = screen.getByRole('main');
  try {
    await expect(main.getByRole('status')).toContainText('جارٍ التحقق من الجلسة');
    await main.getByLabel('اللغة').selectOption({ value: 'en' });
    await main.getByLabel('Appearance').selectOption({ value: 'light' });
  } finally {
    releaseFirstCheck();
  }

  await expect(main.getByRole('alert')).toContainText('Unable to reach the server to verify your session.');
  expect(await browser.evaluate(() => getComputedStyle(document.querySelector('main [data-auth-theme]')!).colorScheme)).toBe('light');
  await main.getByRole('button', 'Try again').tap();
  await retryCheckSeen;
  try {
    await expect(main.getByRole('status')).toContainText('Checking your current session…');
  } finally {
    releaseRetryCheck();
  }
  await expect(main.getByRole('heading', 'Staff sign in')).toBeVisible();
  await expect(main.getByLabel('Language')).toHaveValue('en');
  await expect(main.getByLabel('Appearance')).toHaveValue('light');
  expect(await browser.evaluate(() => localStorage.getItem('damascene.auth.staff.language.v1'))).toBe('en');

  await app.open('/login');
  main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'تسجيل الدخول')).toBeVisible();
  await expect(main.getByLabel('اللغة')).toHaveCount(0);
  const header = screen.getByRole('banner');
  await header.getByRole('button', 'الدخول قائمة الحساب').tap();
  await expect(header.getByRole('radio', 'العربية')).toHaveAttribute('aria-checked', 'true');
  expect(await browser.evaluate(() => localStorage.getItem('damascene.auth.customer.language.v1'))).toBe(null);
});

test('a failed sign-out leaves the customer signed in and reports the error in a toast', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  await app.open('/contact');
  await browser.route('**/api/customers/logout', (route) => route.abort());
  await header.getByRole('button', 'Rama قائمة الحساب').tap();
  await header.getByRole('button', 'تسجيل الخروج').tap();
  const notice = toast(screen, 'تعذّر تسجيل الخروج، حاول مرة أخرى.');
  await expect(notice).toBeVisible();
  await expect(notice.getByRole('button')).toHaveCount(1);
  await notice.getByRole('button', 'إغلاق الإشعار').tap();
  await header.getByRole('button', 'Rama قائمة الحساب').tap();
  await expect(header.getByRole('button', 'تسجيل الخروج')).toBeEnabled();
  await expect(browser).toHaveURL('/contact');
});

test('customer can sign out from desktop and mobile navigation', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const staff = credentials.user('admin');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(staff.username);
  await screen.getByLabel('كلمة المرور').fill(staff.password);
  const staffLoginResponse = browser.waitForResponse('**/api/staff/login');
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  expect((await staffLoginResponse).status).toBe(200);
  await expect(browser).toHaveURL('/admin/');
  await app.open('/');
  expect(await browser.evaluate(async () => (await fetch('/api/staff/me', { credentials: 'include' })).status)).toBe(200);

  await browser.evaluate(() => {
    const originalFetch = window.fetch.bind(window);
    const audit = window as typeof window & { customerLogoutCalls: number };
    audit.customerLogoutCalls = 0;
    window.fetch = (input, init) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (new URL(rawUrl, window.location.href).pathname === '/api/customers/logout') audit.customerLogoutCalls += 1;
      return originalFetch(input, init);
    };
  });

  let releaseDesktopLogout = () => {};
  let markDesktopLogoutSeen = () => {};
  const heldDesktopLogout = new Promise<void>((resolve) => { releaseDesktopLogout = resolve; });
  const desktopLogoutSeen = new Promise<void>((resolve) => { markDesktopLogoutSeen = resolve; });
  let logoutRequests = 0;
  await browser.route('**/api/customers/logout', async (route) => {
    logoutRequests += 1;
    if (logoutRequests === 1) {
      markDesktopLogoutSeen();
      await heldDesktopLogout;
    }
    await route.continue();
  });

  async function signIn() {
    await header.getByRole('button', 'الدخول قائمة الحساب').tap();
    await header.getByRole('button', 'تسجيل الدخول').tap();
    await main.getByLabel('البريد الإلكتروني').fill(customer.username);
    await main.getByLabel('كلمة المرور').fill(customer.password);
    await main.getByRole('button', 'تسجيل الدخول').tap();
    await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  }

  await signIn();
  await header.getByRole('button', 'Rama قائمة الحساب').tap();
  await expect(header.getByRole('button', 'تسجيل الخروج')).toBeVisible();
  const desktopLogoutResponse = browser.waitForResponse('**/api/customers/logout');
  await browser.evaluate(() => {
    const button = [...document.querySelectorAll<HTMLButtonElement>('header[role="banner"] button')]
      .find((item) => item.textContent?.trim() === 'تسجيل الخروج');
    if (!button || button.disabled) throw new Error('Desktop sign-out button is unavailable.');
    button.click();
    button.click();
  });
  try {
    await desktopLogoutSeen;
    expect(logoutRequests).toBe(1);
    expect(await browser.evaluate(() => (window as typeof window & { customerLogoutCalls: number }).customerLogoutCalls)).toBe(1);
  } finally {
    releaseDesktopLogout();
  }
  expect((await desktopLogoutResponse).status).toBe(204);
  await expect(header.getByRole('button', 'الدخول قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => localStorage.getItem('token'))).toBe(null);
  expect(await browser.evaluate(() => localStorage.getItem('user'))).toBe(null);
  expect(await browser.evaluate(async () => {
    const [customerIdentity, staffIdentity] = await Promise.all([
      fetch('/api/customers/me', { credentials: 'include' }),
      fetch('/api/staff/me', { credentials: 'include' }),
    ]);
    return { customer: customerIdentity.status, staff: staffIdentity.status };
  })).toEqual({ customer: 401, staff: 200 });

  await signIn();
  await browser.setViewport({ width: 390, height: 844 });
  await header.getByRole('button', 'فتح القائمة').tap();
  const drawer = screen.getByRole('dialog', 'القائمة');
  const mobileLogoutResponse = browser.waitForResponse('**/api/customers/logout');
  await drawer.getByRole('button', 'تسجيل الخروج').tap();
  expect((await mobileLogoutResponse).status).toBe(204);
  await header.getByRole('button', 'فتح القائمة').tap();
  const signedOutDrawer = screen.getByRole('dialog', 'القائمة');
  await expect(signedOutDrawer.getByRole('button', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
  expect(logoutRequests).toBe(2);
  expect(await browser.evaluate(() => (window as typeof window & { customerLogoutCalls: number }).customerLogoutCalls)).toBe(2);
  expect(await browser.evaluate(() => localStorage.getItem('token'))).toBe(null);
  expect(await browser.evaluate(() => localStorage.getItem('user'))).toBe(null);
  expect(await browser.evaluate(async () => {
    const [customerIdentity, staffIdentity] = await Promise.all([
      fetch('/api/customers/me', { credentials: 'include' }),
      fetch('/api/staff/me', { credentials: 'include' }),
    ]);
    return { customer: customerIdentity.status, staff: staffIdentity.status };
  })).toEqual({ customer: 401, staff: 200 });
  await browser.reload();
  await header.getByRole('button', 'فتح القائمة').tap();
  await expect(screen.getByRole('dialog', 'القائمة').getByRole('button', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
});
