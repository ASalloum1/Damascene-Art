import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { browserApi, switchStaff } from './support/staffSignIn';

test('an approved intake appears as actual incoming in the branch daily log', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/daily-log');
  const products = await browserApi(browser, '/api/store-manager/products');
  expect(products.status).toBe(200);
  const product = products.payload.data.products.find((item) => item.name === 'Copper Tray');
  expect(product).toBeTruthy();
  const submitted = await browserApi(browser, '/api/store-manager/product-requests', 'POST', { type: 'addition', product_id: product.id, quantity: 3 });
  expect(submitted.status).toBe(201);
  const intake = submitted.payload.data.request;

  await switchStaff({ app, browser, screen }, credentials.user('admin'));
  const reviewed = await browserApi(browser, `/api/admin/product-requests/${intake.id}/review`, 'POST', { decision: 'approve' });
  expect(reviewed.status).toBe(200);
  expect(reviewed.payload.data.request.status).toBe('approved');

  await switchStaff({ app, browser, screen }, credentials.user('manager'));
  await app.open('/store/daily-log');
  const row = screen.getByRole('main').getByRole('row').filter({ hasText: intake.number });
  await expect(row.getByRole('cell').nth(1)).toHaveText('Copper Tray');
  await expect(row.getByRole('cell').nth(2)).toHaveText('توريد مخزون');
  await expect(row.getByRole('cell').nth(3)).toHaveText('3');
  await expect(row.getByRole('cell').nth(4)).toHaveText('0');
  await app.screenshot('daily-log-approved-intake');
});
