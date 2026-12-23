import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #179: the controls every staff page shares; src/components/ui here is a copy of Admin's, whose
// tests/shared-controls.e2e.ts covers the rest of them.
test('the products table stays on the page it was turned to, and still searches', { session: 'online-manager' }, async ({ app, screen }) => {
  await app.open('/store/products?tab=catalog');
  const main = screen.getByRole('main');
  const position = main.getByText(/^\d+ \/ \d+$/);
  await main.getByRole('button', 'الصفحة التالية').tap();
  await expect(position).toHaveText(/^2 \/ \d+$/);
  // The search box used to repeat its empty search 300 ms later, which went back to page 1.
  await new Promise((resolve) => { setTimeout(resolve, 1000); });
  await expect(position).toHaveText(/^2 \/ \d+$/);

  const search = main.getByRole('searchbox', 'بحث عن منتج أو رمز QR...');
  await search.fill('لا يوجد منتج بهذا الاسم');
  await expect(main.getByText(/^2 \/ \d+$/)).toHaveCount(0);
  await expect(main.getByRole('button', 'خيارات')).toHaveCount(0);
  await main.getByRole('button', /مسح الفلاتر/).tap();
  await expect(search).toHaveValue('');
  await expect(position).toHaveText(/^1 \/ \d+$/);
  await expect(main.getByRole('button', 'خيارات').first()).toBeVisible();
});
