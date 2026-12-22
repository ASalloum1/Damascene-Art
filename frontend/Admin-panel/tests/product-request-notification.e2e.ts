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
  const product = await browser.evaluate(async () => {
    const response = await fetch('/api/store-manager/products', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const { data } = await response.json();
    const found = data.products.find((item: { name: string }) => item.name !== 'Mosaic Mirror');
    return { id: found.id as number, name: found.name as string };
  });
  const edit = await sendFromBranch(browser, { type: 'modification', product_id: product.id, price: 91 });
  const restock = await sendFromBranch(browser, { type: 'restock', items: [{ product_id: product.id, quantity: 4 }] });
  await signInStaff(browser, credentials.user('admin'));

  await app.open('/');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 15_000 });
  const bell = screen.getByRole('button', /^الإشعارات/);
  const panel = screen.getByRole('dialog', 'لوحة الإشعارات');
  for (const [title, label, number] of [['طلب تعديل جديد', 'طلب تعديل', edit], ['طلب تعبئة جديد', 'طلب تعبئة', restock]]) {
    await bell.tap();
    const entry = panel.getByRole('button').filter({ hasText: title }).filter({ hasText: product.name });
    await expect(entry).toHaveCount(1, { timeout: 10_000 });
    // ADR 0039: each name sits in a Unicode isolate.
    await expect(entry).toContainText(`${label} من \u2068${BRANCH}\u2069: \u2068${product.name}\u2069.`);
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
  await expect(english.getByRole('button').filter({ hasText: 'New edit request' })).toContainText(`Edit request from \u2068${BRANCH}\u2069: \u2068${product.name}\u2069.`);
  await expect(english.getByRole('button').filter({ hasText: 'New restock request' })).toContainText(`Restock request from \u2068${BRANCH}\u2069: \u2068${product.name}\u2069.`);
});
