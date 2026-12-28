import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { kindButton, kindList } from './support/shop.ts';

// Seeded by backend/database/seeders/E2ECustomerCategoryOrderSeeder.php: the saved order puts
// «رف فارغ» (no product) and «منتجات مخفية» (only a product hidden online) between visible
// categories. Customers see only categories with a product they can see, in the saved order.
// The category of the home page's products (E2ECustomerSceneProductsSeeder) comes first.
const SAVED_ORDER = ['منتجات الصفحة الرئيسية', 'مجموعة موسمية', 'هدايا تقليدية', 'إكسسوارات منزلية', 'ديكور يدوي', 'منتجات اختبار الدفع'];
const HIDDEN = ['رف فارغ', 'منتجات مخفية', 'غير مصنف'];

test('a guest sees the categories in the saved order, without empty ones', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  for (const page of ['/', '/shop']) {
    await app.open(page);
    await kindButton(screen).tap({ timeout: 15_000 });
    await expect(browser.locator('.kind-menu li span:not(.sr):not([aria-hidden])')).toHaveText(['الكل', ...SAVED_ORDER]);
    // The list counts only the products a customer can see.
    await expect(kindList(screen).getByRole('link', /^هدايا تقليدية\s*منتجان$/)).toBeVisible();
    await expect(kindList(screen).getByRole('link', /^منتجات اختبار الدفع\s*منتج واحد$/)).toBeVisible();
    for (const name of HIDDEN) await expect(main.getByRole('link', new RegExp(name))).toHaveCount(0);
  }

  await app.open('/categories');
  await expect(browser.locator('main .kd-band strong')).toHaveText(SAVED_ORDER);
  await expect(main.getByRole('link', /^هدايا تقليدية\s*منتجان$/)).toHaveAttribute('href', /^\/categories\/\d+$/);
});
