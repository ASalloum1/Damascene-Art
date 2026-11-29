import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('standalone signed-out root reaches the shared staff login route', async ({ app, browser, screen }) => {
  await app.open('/');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  expect(new URL(await browser.url()).pathname).toBe('/staff/login');
});

test('wrong-role login remains retryable when its standalone dashboard is offline', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  await browser.setViewport({ width: 375, height: 812 });
  await browser.emulateMedia({ colorScheme: 'dark' });
  await app.open('/staff/login');
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible();
  await screen.getByRole('button', 'English').tap();
  await screen.getByLabel('Email address').fill(admin.username);
  await screen.getByLabel('Password').fill(admin.password);
  await screen.getByRole('button', 'Sign in').tap();

  await expect(screen.getByRole('alert')).toContainText('Your dashboard is unavailable.', { timeout: 10_000 });
  await expect(screen.getByRole('link', 'Try again')).toBeVisible();
  await expect(screen.getByText(/Signed in as/)).toBeVisible();
  expect(new URL(await browser.url()).pathname).toBe('/staff/login');

  await browser.reload();
  await expect(screen.getByRole('alert')).toContainText('لوحة دورك غير متاحة حالياً.', { timeout: 10_000 });
  await expect(screen.getByRole('link', 'حاول مجدداً')).toBeVisible();
  await expect(screen.getByText(/تم تسجيل الدخول باسم/)).toBeVisible();
  expect(new URL(await browser.url()).pathname).toBe('/staff/login');
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
