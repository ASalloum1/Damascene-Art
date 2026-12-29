import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { staffLogin } from './support/round';

// Who may reach scene generation, through the real stack. None of these requests reaches the
// scene service: each is refused before it, so the round spends no generation here.
async function statusOf(browser, url: string, method = 'GET', body?: Record<string, string>) {
  return browser.evaluate(async ([target, verb, fields]) => {
    const headers = new Headers({ Accept: 'application/json' });
    const csrf = document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='));
    if (csrf) headers.set('X-XSRF-TOKEN', decodeURIComponent(csrf.slice('XSRF-STAFF='.length)));
    const form = new FormData();
    for (const [key, value] of Object.entries(fields ?? {})) form.append(key, value);
    const response = await fetch(target, { method: verb, headers, body: verb === 'GET' ? undefined : form });
    return response.status;
  }, [url, method, body ?? null]);
}

test('a guest and a branch manager cannot make a picture on the room page', { tags: ['case:permissions'] }, async (fixtures) => {
  const { app, browser, screen } = fixtures;
  const main = screen.getByRole('main');
  await app.open('/');
  expect(await statusOf(browser, '/api/customers/scene/themes')).toBe(401);
  expect(await statusOf(browser, '/api/staff/scene/themes')).toBe(401);
  await app.open('/scene-editor');
  // The page says what it makes and why it needs an account; the button that makes a picture is not there.
  await expect(main.getByRole('link', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'اصنع الصورة')).toHaveCount(0);

  await staffLogin(fixtures, 'manager', '/store/staff/login');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 15_000 });
  expect(await statusOf(browser, '/api/staff/scene/themes')).toBe(200);
  expect(await statusOf(browser, '/api/customers/scene/themes')).toBe(401);
  // A branch manager generates for its own product requests only, never for a catalog product.
  const product = await browser.evaluate(async () => (
    (await (await fetch('/api/store-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products[0].id
  ));
  expect(await statusOf(browser, '/api/staff/scene/marketing', 'POST', { product_id: String(product), theme_id: 'old_damascus_wall' })).toBe(403);
  await app.open('/scene-editor');
  // The page says what it makes and why it needs an account; the button that makes a picture is not there.
  await expect(main.getByRole('link', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'اصنع الصورة')).toHaveCount(0);
});

test('a customer session opens the room page but not staff scene generation', { session: 'customer', tags: ['case:permissions'] }, async ({ app, browser, screen }) => {
  await app.open('/scene-editor');
  await expect(screen.getByRole('main').getByRole('button', 'اصنع الصورة')).toBeVisible({ timeout: 10_000 });
  expect(await statusOf(browser, '/api/customers/scene/themes')).toBe(200);
  expect(await statusOf(browser, '/api/staff/scene/themes')).toBe(401);
  expect(await statusOf(browser, '/api/staff/scene/marketing', 'POST', { theme_id: 'old_damascus_wall' })).toBe(401);
});
