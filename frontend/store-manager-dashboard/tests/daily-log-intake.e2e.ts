import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function signInAs(app, browser, screen, user) {
  const logoutStatus = await browser.evaluate(async () => {
    await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
    const cookie = document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='));
    if (!cookie) throw new Error('Staff CSRF cookie is unavailable.');
    const response = await fetch('/api/staff/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(cookie.slice('XSRF-STAFF='.length)) },
    });
    return response.status;
  });
  expect(logoutStatus).toBe(204);

  await app.open('/staff/login');
  await screen.getByLabel('البريد الإلكتروني').fill(user.username);
  await screen.getByLabel('كلمة المرور').fill(user.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL(user.username === credentials.user('admin').username ? '/admin/' : '/store/');
}

async function browserApi(browser, path, method = 'GET', body) {
  return browser.evaluate(async ({ path, method, body }) => {
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') {
      let cookie = document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='));
      if (!cookie) {
        await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
        cookie = document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='));
      }
      if (!cookie) throw new Error('Staff CSRF cookie is unavailable.');
      headers['Content-Type'] = 'application/json';
      headers['X-XSRF-TOKEN'] = decodeURIComponent(cookie.slice('XSRF-STAFF='.length));
    }
    const response = await fetch(path, {
      method,
      credentials: 'include',
      headers,
      body: body == null ? undefined : JSON.stringify(body),
    });
    return { status: response.status, payload: await response.json().catch(() => null) };
  }, { path, method, body: body ?? null });
}

test('an approved intake appears as actual incoming in the branch daily log', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/daily-log');
  const products = await browserApi(browser, '/api/store-manager/products');
  expect(products.status).toBe(200);
  const product = products.payload.data.products.find((item) => item.name === 'Copper Tray');
  expect(product).toBeTruthy();
  const submitted = await browserApi(browser, '/api/store-manager/product-requests', 'POST', { type: 'addition', product_id: product.id, quantity: 3 });
  expect(submitted.status).toBe(201);
  const intake = submitted.payload.data.request;

  await signInAs(app, browser, screen, credentials.user('admin'));
  const reviewed = await browserApi(browser, `/api/admin/product-requests/${intake.id}/review`, 'POST', { decision: 'approve' });
  expect(reviewed.status).toBe(200);
  expect(reviewed.payload.data.request.status).toBe('approved');

  await signInAs(app, browser, screen, credentials.user('manager'));
  await app.open('/store/daily-log');
  const row = screen.getByRole('main').getByRole('row').filter({ hasText: intake.number });
  await expect(row.getByRole('cell').nth(1)).toHaveText('Copper Tray');
  await expect(row.getByRole('cell').nth(2)).toHaveText('توريد مخزون');
  await expect(row.getByRole('cell').nth(3)).toHaveText('3');
  await expect(row.getByRole('cell').nth(4)).toHaveText('0');
  await app.screenshot('daily-log-approved-intake');
});
