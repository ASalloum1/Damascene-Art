import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { cardNames, productLink, searchFor } from './support/shop.ts';

// ADR 0041 (#322): customers browse one online assortment and never see or choose
// the supplying branch. Seeded by backend/database/seeders/CatalogSeeder.php:
// "Damascene Art Downtown" holds Wooden Box (42 $) and "Damascene Art Coast" holds
// the «إكسسوارات منزلية» category with Ceramic Vase (39 $), plus Ramadan Candle Set
// (29 $), the cheapest product. Catalog pages are public, so this runs as a guest.
const BRANCHES = ['Damascene Art Downtown', 'Damascene Art Coast'];

test('a guest browses from an old branch link to a product and never sees a branch', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const expectNoBranch = async () => {
    for (const branch of BRANCHES) await expect(main).not.toContainText(branch);
  };

  // An old shop link with a branch keeps its other filters and its order, and drops the branch.
  await app.open('/shop?store=2&store_id=1&min_rating=4&sort=price-asc');
  await expect(browser).toHaveURL('/shop?min_rating=4&sort=price-asc', { timeout: 10_000 });
  await expect(main.getByRole('button', 'الأقل سعراً')).toHaveAttribute('aria-pressed', 'true');
  // Products from both branches stay listed: the branch in the link filters nothing.
  await expect(cardNames(browser).first()).toHaveText('Ramadan Candle Set', { timeout: 10_000 });
  await expect(productLink(main, 'Wooden Box')).toBeVisible();
  // The filters are the price, the rating and the order: none for a branch or its stock.
  await expect(browser.locator('main .narrow legend')).toHaveText(['السعر', 'التقييم', 'الترتيب']);
  await expect(main.getByText('المتوفر فقط')).toHaveCount(0);
  await expectNoBranch();

  // A branch name alone matches no product; a product name still does.
  await searchFor(screen, BRANCHES[1]);
  await expect(main.getByRole('status').filter({ hasText: 'لم نجد شيئاً' })).toBeVisible({ timeout: 10_000 });
  await expect(cardNames(browser)).toHaveCount(0);
  await main.getByRole('searchbox').fill('Ceramic Vase');
  await main.getByRole('button', 'ابحث').tap();
  await expect(productLink(main, 'Ceramic Vase')).toBeVisible({ timeout: 10_000 });
  await expectNoBranch();

  // The category page has no «منتجات من <branch>» line, and the product page names no branch.
  await app.open('/categories');
  await main.getByRole('link', /^إكسسوارات منزلية/).tap();
  await expect(main.getByRole('heading', 'إكسسوارات منزلية', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(productLink(main, 'Ceramic Vase')).toBeVisible({ timeout: 10_000 });
  await expect(main).not.toContainText(/منتجات من\s/);
  await expectNoBranch();
  await productLink(main, 'Ceramic Vase').tap();
  await expect(main.getByRole('heading', 'Ceramic Vase', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expectNoBranch();
});
