import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('an online manager uploads and reorders a gallery in English dark mode on mobile', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/store/?gallery-preferences=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await app.open('/store/?gallery-preferences=english-dark');
  await browser.setViewport({ width: 1440, height: 900 });

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await navigation.getByRole('button', 'مصادر البيع للأونلاين').tap();
  const row = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole('button', 'Manage gallery').tap();

  const gallery = main.getByRole('region', 'Product gallery');
  await expect(gallery).toHaveAttribute('lang', 'en');
  await expect(gallery).toHaveAttribute('data-auth-theme', 'dark');
  await expect(gallery.getByRole('listitem')).toHaveCount(1, { timeout: 10_000 });

  await gallery.getByLabel('Add images').setInputFiles([
    'tests/fixtures/product-request.png',
    'tests/fixtures/product-request.png',
  ]);
  await expect(gallery.getByRole('listitem')).toHaveCount(3, { timeout: 10_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await gallery.getByLabel('Move Image 3 earlier').tap();

  const persisted = await browser.evaluate(async () => {
    const productResponse = await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } });
    const products = (await productResponse.json()).data.products;
    const product = products.find((item: { name: string }) => item.name === 'Mosaic Mirror');
    const galleryResponse = await fetch(`/api/online-manager/products/${product.id}/images`, { headers: { Accept: 'application/json' } });
    return (await galleryResponse.json()).data.images;
  });
  expect(persisted).toHaveLength(3);
  expect(persisted[0].is_primary).toBe(true);
  expect(persisted.map((image: { sort_order: number }) => image.sort_order)).toEqual([0, 1, 2]);
  const viewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
});
