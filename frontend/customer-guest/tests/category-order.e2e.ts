import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Seeded by backend/database/seeders/E2ECustomerCategoryOrderSeeder.php: the saved order puts
// «رف فارغ» (no product) and «منتجات مخفية» (only a product hidden online) between visible
// categories. Customers see only categories with a product they can see, in the saved order.
const SAVED_ORDER = ['Seasonal Collection', 'Traditional Gifts', 'Home Accessories', 'Handmade Decor', 'Checkout E2E Fixtures'];
const HIDDEN = ['رف فارغ', 'منتجات مخفية'];

const categoryCardNames = () => [...document.querySelectorAll('main article[role="button"]')]
  .map((card) => card.getAttribute('aria-label'))
  .filter((name): name is string => Boolean(name));

test('a guest sees the categories in the saved order, without empty ones', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  const homeCard = (name: string) => main.getByRole('button', name, { exact: true });
  await expect(homeCard(SAVED_ORDER[0])).toBeVisible({ timeout: 15_000 });
  expect((await browser.evaluate(categoryCardNames)).filter((name) => SAVED_ORDER.includes(name) || HIDDEN.includes(name))).toEqual(SAVED_ORDER);
  // The home cards count only the products a customer can see.
  await expect(homeCard('Traditional Gifts')).toContainText('2 منتج');
  await expect(homeCard('Checkout E2E Fixtures')).toContainText('1 منتج');
  for (const name of HIDDEN) await expect(homeCard(name)).toHaveCount(0);

  await app.open('/categories');
  await expect(homeCard(SAVED_ORDER[0])).toBeVisible({ timeout: 15_000 });
  expect(await browser.evaluate(categoryCardNames)).toEqual(SAVED_ORDER);
  // «غير مصنف» is not a category a customer can open.
  await expect(main.getByRole('button', 'غير مصنف')).toHaveCount(0);
});
