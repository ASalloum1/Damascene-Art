import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

const DETAILS = '**/api/customers/products/details';

async function openProduct(screen, name: string) {
  const main = screen.getByRole('main');
  await screen.getByRole('banner').getByRole('button', 'البحث').tap();
  await main.getByLabel('ابحث عن منتج').fill(name);
  await main.getByRole('button', 'بحث').tap();
  await main.getByRole('button', name).tap();
}

test('a visitor who adds a product to the cart signs in and comes back to the product', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const customer = credentials.user('customer');

  await app.open('/');
  await openProduct(screen, 'Ceramic Vase');
  await expect(main.getByRole('heading', 'Ceramic Vase', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للسلة').tap();

  // The sign-in form, not the server's «Unauthenticated.».
  await expect(main.getByLabel('البريد الإلكتروني')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Unauthenticated', { exact: false })).toHaveCount(0);
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'Ceramic Vase', { level: 1 })).toBeVisible({ timeout: 10_000 });
});
