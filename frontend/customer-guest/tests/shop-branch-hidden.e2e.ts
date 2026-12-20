import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// ADR 0041 (#322): customers browse one online assortment and never see or choose
// the supplying branch. Seeded by backend/database/seeders/CatalogSeeder.php:
// "Damascene Art Downtown" holds Wooden Box (42 $) and "Damascene Art Coast" holds
// the «إكسسوارات منزلية» category with Ceramic Vase (39 $), plus Ramadan Candle Set
// (29 $), the cheapest product. Catalog pages are public, so this runs as a guest.
const BRANCHES = ['Damascene Art Downtown', 'Damascene Art Coast'];

test('a guest browses from an old branch link to a product and never sees a branch', async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const products = main.getByRole('list', 'المنتجات').getByRole('listitem');

  const expectNoBranch = async () => {
    for (const branch of BRANCHES) {
      await expect(main).not.toContainText(branch);
    }
  };

  // An old shop link with a branch keeps its other filters and sort, and drops the branch.
  await app.open('/shop?store=2&store_id=1&min_rating=4&sort=price-asc');
  await expect(browser).toHaveURL('/shop?min_rating=4&sort=price-asc', { timeout: 10_000 });
  await expect(main.getByLabel('ترتيب حسب')).toHaveValue('price-asc');
  // Products from both branches stay listed: the branch in the link filters nothing.
  await expect(products.nth(0).getByRole('button', 'Ramadan Candle Set')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('list', 'المنتجات').getByRole('button', 'Wooden Box')).toBeVisible();
  const filters = main.getByRole('complementary', 'الفلاتر');
  await expect(filters).toBeVisible();
  await expect(filters.getByRole('group', 'المتجر')).toHaveCount(0);
  await expect(filters.getByRole('checkbox', 'المتوفر فقط')).toHaveCount(0);
  await expectNoBranch();

  // A branch name alone matches no product; a product name still does.
  const search = header.getByRole('searchbox', 'البحث');
  await search.fill(BRANCHES[1]);
  await search.press('Enter');
  await expect(main.getByRole('heading', 'لا توجد نتائج')).toBeVisible({ timeout: 10_000 });

  await main.getByLabel('ابحث عن منتج').fill('Ceramic Vase');
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('button', 'Ceramic Vase')).toBeVisible({ timeout: 10_000 });
  await expectNoBranch();

  // The category page has no «منتجات من <branch>» line, and the product page names no branch.
  await app.open('/categories');
  await main.getByRole('button', 'إكسسوارات منزلية').tap();
  await expect(main.getByRole('heading', 'إكسسوارات منزلية', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'Ceramic Vase')).toBeVisible({ timeout: 10_000 });
  await expect(main).not.toContainText('منتجات من');
  await expectNoBranch();

  await main.getByRole('button', 'Ceramic Vase').tap();
  await expect(main.getByRole('heading', 'Ceramic Vase', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expectNoBranch();
});
