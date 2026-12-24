import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInStaff, staffXsrfToken } from './support/staffSignIn.ts';

// #375: a branch manager's product request rings the admin's bell, and pressing it opens the
// review page. The branch manager sends both requests through the API with their own session.
const BRANCH = 'Damascene Art Downtown';

/** Sends one request and returns its number, which the review card shows. */
async function sendFromBranch(browser, body: unknown): Promise<string> {
  const token = await staffXsrfToken(browser);
  const sent = await browser.evaluate(async ([json, xsrf]: [string, string]) => {
    const response = await fetch('/api/store-manager/product-requests', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf },
      body: json,
    });
    const payload = await response.json().catch(() => null);
    return { status: response.status, number: payload?.data?.request?.number ?? '' };
  }, [JSON.stringify(body), token]);
  expect(sent.status).toBe(201);
  expect(sent.number).toMatch(/^(PR|RR)-\d+$/);
  return sent.number;
}

test('the admin is notified of a branch product request and opens the review page', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/api/staff/me');
  await signInStaff(browser, credentials.user('manager'));
  // Products no earlier test asked for, so the bell holds one entry for each of them.
  const products = await browser.evaluate(async () => {
    const read = (path: string) => fetch(`/api/store-manager/${path}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const asked = JSON.stringify(await (await read('product-requests')).json());
    const { data } = await (await read('products')).json();
    return (data.products as { id: number; name: string; name_en: string | null }[]).filter(({ name }) => !asked.includes(name)).slice(0, 5)
      .map(({ id, name, name_en }) => ({ id, name, english: name_en || name }));
  });
  const [product] = products;
  expect(products).toHaveLength(5);
  const edit = await sendFromBranch(browser, { type: 'modification', product_id: product.id, price: 91 });
  const restock = await sendFromBranch(browser, { type: 'restock', items: products.map(({ id }) => ({ product_id: id, quantity: 4 })) });
  // A long request names its first three products and counts the rest.
  const named = (names: string[], separator: string) => `${names.slice(0, 3).map((name) => `\u2068${name}\u2069`).join(separator)} (+2)`;
  await signInStaff(browser, credentials.user('admin'));

  await app.open('/');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const bell = screen.getByRole('button', /^الإشعارات/);
  const panel = screen.getByRole('dialog', 'لوحة الإشعارات');
  for (const [title, label, names, number] of [
    ['طلب تعديل جديد', 'طلب تعديل', `\u2068${product.name}\u2069`, edit],
    ['طلب تعبئة جديد', 'طلب تعبئة', named(products.map(({ name }) => name), '، '), restock],
  ]) {
    await bell.tap();
    const entry = panel.getByRole('button').filter({ hasText: title }).filter({ hasText: product.name });
    await expect(entry).toHaveCount(1, { timeout: 10_000 });
    // ADR 0039: each name sits in a Unicode isolate.
    await expect(entry).toContainText(`${label} من \u2068${BRANCH}\u2069: ${names}.`);
    await entry.tap();
    await expect(browser).toHaveURL(/\/products\?(?=.*tab=requests)/, { timeout: 10_000 });
    await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
    await expect(main.getByRole('article').filter({ hasText: number })).toBeVisible();
    await app.open('/');
  }

  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await browser.reload();
  await screen.getByRole('button', /^Notifications/).tap();
  const english = screen.getByRole('dialog', 'Notifications panel');
  // A product with an English name shows it here.
  const entry = (title: string) => english.getByRole('button').filter({ hasText: title }).filter({ hasText: product.english });
  await expect(entry('New edit request')).toContainText(`Edit request from \u2068${BRANCH}\u2069: \u2068${product.english}\u2069.`);
  await expect(entry('New restock request')).toContainText(`Restock request from \u2068${BRANCH}\u2069: ${named(products.map((item) => item.english), ', ')}.`);
});
