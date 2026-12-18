import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import {
  AR,
  ARABIC_INDIC_DIGITS,
  GENERATE,
  SQUARE_PHOTO,
  chooseTheme,
  noHorizontalScroll,
  openCatalog,
  openScenePage,
  productGallery,
  setPreferences,
  tapCatalogProduct,
} from './support/marketingScene';

// Spec #337 / ticket #347: the online manager's «توليد المشهد التسويقي» is the Admin page's workspace
// (#280 design A, prototype/280-marketing-scene @ 4ffe58c5). The source is one photo: any photo of a
// product chosen in the catalog window, or an upload, and a product without photos takes one from
// the `+` tile of its strip.

/** Lets each generation through to the stand-in and keeps its multipart body for inspection. */
async function recordGeneration(browser) {
  const bodies: string[] = [];
  await browser.route(GENERATE, async (route) => {
    bodies.push(route.request.postData ?? '');
    await route.continue();
  });
  return bodies;
}

test('an online manager generates a scene from a picked product photo in English dark at 390 wide', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await setPreferences(app, browser, 'en', 'dark', 'source-en-dark');
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
  const tray = await productGallery(browser, 'Copper Tray');
  expect(tray.images.length).toBeGreaterThanOrEqual(2);
  const primary = tray.images.findIndex((image) => image.is_primary);
  const other = tray.images.findIndex((image) => !image.is_primary);
  const bodies = await recordGeneration(browser);

  const main = await openScenePage(screen, true);
  await browser.setViewport({ width: 390, height: 844 });
  const catalog = await openCatalog(screen, true);
  await tapCatalogProduct(catalog, 'Copper Tray', 'Copper Tray', true);
  // The window lists the primary first, then the others in gallery order.
  const photos = catalog.getByRole('listbox', 'Copper Tray').getByRole('option');
  await expect(photos).toHaveCount(tray.images.length);
  await expect(photos.nth(0)).toContainText('Primary');
  const ordered = [tray.images[primary], ...tray.images.filter((image) => !image.is_primary)];
  await photos.nth(ordered.findIndex((image) => image.id === tray.images[other].id)).tap();
  await expect(catalog).toHaveCount(0);

  // The strip shows every photo of the product, with the picked one marked.
  const strip = main.getByRole('group', 'Selected product photos');
  await expect(strip.getByRole('button', /^#/)).toHaveCount(tray.images.length, { timeout: 10_000 });
  await expect(strip.getByRole('button', /^#/).nth(other)).toHaveAttribute('aria-pressed', 'true');
  await expect(strip.getByRole('button', /^#/).nth(primary)).toHaveAttribute('aria-pressed', 'false');
  await chooseTheme(main, true);
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  expect(await noHorizontalScroll(browser)).toBe(true);
  await app.screenshot('scene-source-picked-en-dark-390');

  await main.getByRole('button', 'Generate Scene').tap();
  await expect(main.getByRole('img', 'Generated marketing scene')).toBeVisible({ timeout: 15_000 });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatch(new RegExp(`filename="scene-source-${tray.images[other].id}\\.`));
  await expect(main.getByRole('button', 'Save to Product Gallery')).toBeVisible();
  expect(await noHorizontalScroll(browser)).toBe(true);
  await browser.unroute(GENERATE);
});

test('an online manager takes a photo from the + tile for a product without photos in Arabic light', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await setPreferences(app, browser, 'ar', 'light', 'no-photos-ar-light');
  const box = await productGallery(browser, 'Wooden Box');
  // The seeded catalog gives every product a photo, so this product's list entry and gallery are emptied.
  await browser.route(/\/api\/online-manager\/products(\?.*)?$/, async (route) => {
    const listing = await route.fetch();
    const body = await listing.json();
    body.data.products = body.data.products.map((product: { id: number }) => (product.id === box.id ? { ...product, image: null, images: [] } : product));
    await route.fulfill({ status: listing.status, json: body });
  });
  await browser.route(`**/api/online-manager/products/${box.id}/images`, (route) => route.fulfill({ status: 200, json: { data: { images: [], fingerprint: 'empty' } } }));
  const bodies = await recordGeneration(browser);

  const main = await openScenePage(screen);
  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByRole('button', AR.generate)).toBeDisabled();
  const catalog = await openCatalog(screen);
  await tapCatalogProduct(catalog, 'Wooden Box');
  await expect(catalog).toHaveCount(0);
  const strip = main.getByRole('group', AR.strip);
  await expect(main.getByText('0/5 صور')).toBeVisible({ timeout: 10_000 });
  await expect(strip.getByRole('button')).toHaveCount(1);
  await chooseTheme(main);
  await expect(main.getByRole('button', AR.generate)).toBeDisabled();

  await strip.getByRole('button', AR.addPhoto).setInputFiles(SQUARE_PHOTO);
  await expect(strip.getByRole('button', AR.uploadedThumb)).toHaveAttribute('aria-pressed', 'true');
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  expect(await noHorizontalScroll(browser)).toBe(true);
  await app.screenshot('scene-source-upload-fallback-ar-light-390');
  await main.getByRole('button', AR.generate).tap();
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toContain('filename="product-request.png"');
  // A product is linked, so the result can go to its gallery.
  await expect(main.getByRole('button', AR.save)).toBeVisible();
  await browser.unroute(GENERATE);
  await browser.unroute(`**/api/online-manager/products/${box.id}/images`);
  await browser.unroute(/\/api\/online-manager\/products(\?.*)?$/);
});
