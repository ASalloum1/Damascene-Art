import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { browserApi, signInStaff, switchStaff } from './support/staffSignIn.ts';

// #375: a branch manager's request to edit a product rings the online manager's bell, and
// pressing it opens «مراجعة الطلبات». A restock request is reviewed by the admin alone, so the
// online manager hears of the edit only.
test('the online manager is notified of a branch product request and opens the review page', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await signInStaff({ app, browser, screen }, credentials.user('manager'));
  // A product no earlier test asked for, so the bell holds one entry for it.
  const asked = JSON.stringify((await browserApi(browser, '/api/store-manager/product-requests')).payload);
  const products = await browserApi(browser, '/api/store-manager/products');
  const product = products.payload.data.products.find((item: { name: string }) => !asked.includes(item.name));
  const send = async (body: unknown) => {
    const sent = await browserApi(browser, '/api/store-manager/product-requests', 'POST', body);
    expect(sent.status).toBe(201);
    return sent.payload.data.request.number as string;
  };
  await send({ type: 'restock', items: [{ product_id: product.id, quantity: 4 }] });
  const number = await send({ type: 'modification', product_id: product.id, price: 91 });

  await switchStaff({ app, browser, screen }, credentials.user('online'));
  await screen.getByRole('button', /^الإشعارات/).tap();
  const panel = screen.getByRole('dialog', 'لوحة الإشعارات');
  const entry = panel.getByRole('button').filter({ hasText: 'طلب تعديل جديد' }).filter({ hasText: product.name });
  await expect(entry).toHaveCount(1, { timeout: 10_000 });
  await expect(panel.getByText('طلب تعبئة جديد')).toHaveCount(0);
  await entry.tap();
  await expect(browser).toHaveURL(/\/store\/products\?(?=.*tab=review-requests)/, { timeout: 10_000 });
  const main = screen.getByRole('main');
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await expect(main.getByRole('article').filter({ hasText: number })).toBeVisible();
});
