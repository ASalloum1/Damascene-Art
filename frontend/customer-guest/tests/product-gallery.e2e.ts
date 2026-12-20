import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('a customer sees the gallery primary first in both languages and themes', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');

  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/?gallery-preferences=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'en');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'dark');
  });
  await app.open('/?gallery-preferences=english-dark');

  // Header B follows the interface language (#253), so its English navigation names are English.
  await header.getByRole('navigation', 'Main navigation').getByRole('button', 'Shop').tap();
  const productCard = main.getByRole('list', 'المنتجات').getByRole('button', 'Copper Tray');
  await expect(productCard).toBeVisible({ timeout: 10_000 });
  const legacyCardImage = await productCard.getByRole('img', 'Copper Tray').getAttribute('src');
  const [detailsResponse] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    productCard.tap(),
  ]);
  expect(detailsResponse.status).toBe(200);
  const product = (await detailsResponse.json()).data.product;
  expect(product.images.length).toBeGreaterThan(0);
  expect(product.image).toBe(product.images[0]);
  expect(new URL(legacyCardImage!, 'http://customer.test').pathname).toBe(new URL(product.image).pathname);

  const gallery = main.getByRole('region', 'Product images');
  await expect(gallery).toHaveAttribute('lang', 'en');
  await expect(gallery).toHaveAttribute('data-auth-theme', 'dark');
  const englishImageSrc = await gallery.getByTestId('product-gallery-primary').getAttribute('src');
  expect(englishImageSrc).toContain(new URL(product.images[0]).pathname);
  const primaryImageLoaded = await browser.evaluate(async () => {
    const image = document.querySelector('[data-testid="product-gallery-primary"]');
    if (!(image instanceof HTMLImageElement)) return false;
    await image.decode().catch(() => undefined);
    return image.complete && image.naturalWidth > 0;
  });
  expect(primaryImageLoaded).toBe(true);

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'ar');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'light');
  });
  await app.open('/?gallery-preferences=arabic-light');
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  const arabicProductCard = main.getByRole('list', 'المنتجات').getByRole('button', 'Copper Tray');
  const [arabicDetailsResponse] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    arabicProductCard.tap(),
  ]);
  const arabicProduct = (await arabicDetailsResponse.json()).data.product;
  const arabicGallery = main.getByRole('region', 'صور المنتج');
  await expect(arabicGallery).toHaveAttribute('lang', 'ar');
  await expect(arabicGallery).toHaveAttribute('data-auth-theme', 'light');
  const arabicImageSrc = await arabicGallery.getByTestId('product-gallery-primary').getAttribute('src');
  expect(arabicImageSrc).toContain(new URL(arabicProduct.images[0]).pathname);
  expect(arabicProduct.image).toBe(arabicProduct.images[0]);
  // Thumbnail labels use Western digits 0–9 in Arabic too.
  const thumbnails = arabicGallery.getByRole('tablist', 'صور المنتج');
  await expect(thumbnails.getByRole('tab', 'صورة 1', { exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(thumbnails.getByRole('tab', 'صورة 2', { exact: true })).toBeVisible();
});

test('an in-stock product shows availability without a shipping time in either language', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/?shipping-copy=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'ar');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'light');
  });
  await app.open('/?shipping-copy=arabic-light');
  // Find the seeded in-stock product regardless of its position in the newest-first shop.
  await screen.getByRole('banner').getByRole('searchbox', 'البحث').press('Enter');
  await main.getByLabel('ابحث عن منتج').fill('Mosaic Mirror');
  await main.getByRole('button', 'بحث').tap();
  const [details] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    main.getByRole('button', 'Mosaic Mirror').tap(),
  ]);
  expect(details.status).toBe(200);
  expect(Number((await details.json()).data.product.amount)).toBeGreaterThan(0);
  for (const language of ['ar', 'en'] as const) {
    if (language === 'en') {
      await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
      await browser.reload();
    }
    await expect(main.getByRole('heading', 'Mosaic Mirror', { level: 1 })).toBeVisible();
    const stock = language === 'ar' ? 'متوفر' : 'In stock';
    await expect.soft(browser.locator('main p').filter({ hasText: stock })).toHaveText(stock);
    await expect.soft(main).not.toContainText(/يُ?شحن خلال|أيام عمل|ships? within|business days|[٠-٩]|—/i);
  }
});
