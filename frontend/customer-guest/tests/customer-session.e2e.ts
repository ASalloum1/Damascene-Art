import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('staff login reports invalid credentials without starting a session', async ({ app, screen }) => {
  await app.open('/staff/login');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await main.getByLabel('البريد الإلكتروني').fill('admin@example.com');
  await main.getByLabel('كلمة المرور').fill('incorrect-password');
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('alert')).toContainText('البريد الإلكتروني أو كلمة المرور غير صحيحة');
});

test('staff login supports English and digits on a narrow dark screen', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/staff/login');
  const main = screen.getByRole('main');
  await main.getByRole('button', 'English').tap();
  await expect(main.getByRole('heading', 'Staff sign in')).toBeVisible();
  await main.getByLabel('Email address').fill('staff0123456789@example.com');
  await expect(main.getByLabel('Email address')).toHaveValue('staff0123456789@example.com');
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('staff-login-en-dark-mobile');
});

test('customer remembers a session across reload and signs out', async ({ app, browser, screen }) => {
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
  await header.getByRole('button', 'الدخول').tap();
  await app.screenshot('customer-login-ar-light');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByLabel('تذكرني').check();
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });
  const cookies = await browser.cookies();
  expect(cookies.some((cookie) => cookie.name === 'damascene_customer_session' && cookie.httpOnly)).toBe(true);
  expect(await browser.evaluate(() => localStorage.getItem('token'))).toBe(null);
  expect(await browser.evaluate(() => localStorage.getItem('user'))).toBe(null);
  const firstName = main.getByLabel('الاسم الأول');
  await expect(firstName).toHaveValue('Rama', { timeout: 10_000 });
  await firstName.fill('Layla');
  await main.getByRole('button', 'حفظ التغييرات').tap();
  await expect(main.getByText('تم حفظ معلوماتك الشخصية')).toBeVisible();
  await firstName.fill('Rama');
  await main.getByRole('button', 'حفظ التغييرات').tap();
  await expect(firstName).toHaveValue('Rama');
  expect(await browser.evaluate(() => (window as typeof window & { customerAuthHeaders: string[] }).customerAuthHeaders.every((value) => value === ''))).toBe(true);
  await browser.reload();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('button', 'حسابي').tap();
  await main.getByRole('button', 'تسجيل الخروج').tap();
  await expect(header.getByRole('button', 'الدخول')).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => localStorage.getItem('token'))).toBe(null);
  await browser.reload();
  await expect(header.getByRole('button', 'الدخول')).toBeVisible({ timeout: 10_000 });
});

test('customer login supports English on a narrow dark screen', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/login');
  const main = screen.getByRole('main');
  await main.getByRole('button', 'English').tap();
  await expect(main.getByRole('heading', 'Sign in')).toBeVisible();
  await main.getByLabel('Email address').fill('customer0123456789@example.com');
  await expect(main.getByLabel('Email address')).toHaveValue('customer0123456789@example.com');
  await main.getByLabel('Password').fill('wrong0123456789');
  await main.getByRole('button', 'Sign in').tap();
  await expect(main.getByRole('alert')).toContainText('Email or password is incorrect.');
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
  await expect(main.getByRole('alert')).toContainText('هذا الحساب مخصّص للمدراء.');
  await expect(main.getByRole('alert').getByRole('link', 'دخول المدراء')).toHaveAttribute('href', '/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });
});
