import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import {
  AR,
  ARABIC_INDIC_DIGITS,
  COPPER_TRAY_OPTION,
  GENERATE,
  SQUARE_PHOTO,
  chooseTheme,
  openCatalog,
  openScenePage,
  productGallery,
  setPreferences,
  tapCatalogProduct,
} from './support/marketingScene';

// Spec #337 / ticket #345: on «توليد المشهد التسويقي» (#280 design A, prototype/280-marketing-scene
// @ 4ffe58c5) the source is one photo: an upload, or a photo of a product chosen in the catalog
// window. A product with one photo gives it at once; a product with several opens its photos. The
// chosen product's photos stay in a strip with a `+` tile for a photo used for the scene only.

/** Lets each generation through to the stand-in and keeps its multipart body for inspection. */
async function recordGeneration(browser) {
  const bodies: string[] = [];
  await browser.route(GENERATE, async (route) => {
    bodies.push(route.request.postData ?? '');
    await route.continue();
  });
  return bodies;
}

test('the catalog picks a one-photo product at once, opens a gallery, and generates from the chosen photo', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'source-ar-light');
  const box = await productGallery(browser, 'Wooden Box');
  expect(box.images).toHaveLength(1);
  const tray = await productGallery(browser, 'Copper Tray');
  expect(tray.images.length).toBeGreaterThanOrEqual(2);
  const primary = tray.images.findIndex((image) => image.is_primary);
  const other = tray.images.findIndex((image) => !image.is_primary);
  const trayListing = await browser.evaluate(async (id: number) => {
    const products = (await (await fetch('/api/admin/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const product = products.find((item: { id: number }) => item.id === id);
    return { category: typeof product.category === 'string' ? product.category : product.category?.name ?? '' };
  }, tray.id);
  const bodies = await recordGeneration(browser);

  const main = await openScenePage(screen);
  const generate = main.getByRole('button', AR.generate);
  await expect(generate).toBeDisabled();
  await expect(main.getByText('اختر منتجاً أو ارفع صورة، واختر نمطاً من الأسفل للمتابعة.')).toBeVisible();

  // One photo: the card picks it and closes the window.
  let catalog = await openCatalog(screen);
  await tapCatalogProduct(catalog, 'Wooden Box');
  await expect(catalog).toHaveCount(0);
  const strip = main.getByRole('group', AR.strip);
  await expect(strip.getByRole('button', /^#/)).toHaveCount(1, { timeout: 10_000 });
  await expect(strip.getByRole('button', /^#1/)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('1/5 صور')).toBeVisible();
  const plus = await strip.getByRole('button', AR.addPhoto).boundingBox();
  expect([Math.round(plus.width), Math.round(plus.height)]).toEqual([56, 56]);

  // Several photos: the card opens them, with the primary and each photo's number, and leads back.
  catalog = await openCatalog(screen);
  await catalog.getByLabel(AR.search).fill(`DA-${String(tray.id).padStart(3, '0')}`);
  await expect(catalog.getByRole('option')).toHaveCount(1);
  if (trayListing.category) {
    await catalog.getByLabel(AR.search).fill(trayListing.category);
    await expect(catalog.getByRole('option', COPPER_TRAY_OPTION)).toBeVisible();
  }
  await tapCatalogProduct(catalog, 'Copper Tray', COPPER_TRAY_OPTION);
  const photos = catalog.getByRole('listbox', 'Copper Tray').getByRole('option');
  await expect(photos).toHaveCount(tray.images.length);
  await expect(photos.nth(0)).toContainText('الأساسية');
  for (let index = 0; index < tray.images.length; index += 1) {
    await expect(photos.nth(index)).toContainText(`#${index + 1}`);
  }
  await catalog.getByRole('button', 'العودة لكل المنتجات').tap();
  await expect(catalog.getByRole('option', COPPER_TRAY_OPTION)).toBeVisible();
  await tapCatalogProduct(catalog, 'Copper Tray', COPPER_TRAY_OPTION);
  // The window lists the primary first, then the others in gallery order.
  const ordered = [tray.images[primary], ...tray.images.filter((image) => !image.is_primary)];
  const pickAt = ordered.findIndex((image) => image.id === tray.images[other].id);
  await photos.nth(pickAt).tap();
  await expect(catalog).toHaveCount(0);

  // The strip shows every photo of the product, with the chosen one marked.
  await expect(strip.getByRole('button', /^#/)).toHaveCount(tray.images.length, { timeout: 10_000 });
  await expect(main.getByText(`${tray.images.length}/5 صور`)).toBeVisible();
  await expect(strip.getByRole('button', /^#/).nth(other)).toHaveAttribute('aria-pressed', 'true');
  await expect(strip.getByRole('button', /^#/).nth(primary)).toHaveAttribute('aria-pressed', 'false');
  await chooseTheme(main);
  await expect(generate).toBeEnabled();
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);

  await generate.tap();
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatch(new RegExp(`filename="scene-source-${tray.images[other].id}\\.`));

  // An upload from `+` becomes the source beside the product's photos; one tap switches back.
  await strip.getByRole('button', AR.addPhoto).setInputFiles(SQUARE_PHOTO);
  const uploaded = strip.getByRole('button', AR.uploadedThumb);
  await expect(uploaded).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('الصورة المرفوعة للتوليد فقط ولا تُضاف لمعرض المنتج؛ النتيجة المولّدة فقط تُحفظ عند الضغط على حفظ.')).toBeVisible();
  await strip.getByRole('button', /^#/).nth(primary).tap();
  await expect(uploaded).toHaveAttribute('aria-pressed', 'false');
  await expect(strip.getByRole('button', /^#/).nth(primary)).toHaveAttribute('aria-pressed', 'true');
  await uploaded.tap();
  await expect(uploaded).toHaveAttribute('aria-pressed', 'true');

  // `×` removes the upload first, then unlinks the product and brings the drop zone back.
  await main.getByRole('button', AR.removePhoto).tap();
  await expect(uploaded).toHaveCount(0);
  await expect(strip).toBeVisible();
  await main.getByRole('button', AR.removePhoto).tap();
  await expect(strip).toHaveCount(0);
  await expect(main.getByRole('button', /اسحب صورة القطعة هنا/)).toBeVisible();
  await browser.unroute(GENERATE);
});

test('a product without photos takes a photo from the + tile at 390 wide in English dark', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'en', 'dark', 'no-photos-en-dark');
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
  const box = await productGallery(browser, 'Wooden Box');
  // The seeded catalog gives every product a photo, so this product's list entry and gallery are emptied.
  await browser.route(/\/api\/admin\/products(\?.*)?$/, async (route) => {
    const listing = await route.fetch();
    const body = await listing.json();
    body.data.products = body.data.products.map((product: { id: number }) => (product.id === box.id ? { ...product, image: null, images: [] } : product));
    await route.fulfill({ status: listing.status, json: body });
  });
  await browser.route(`**/api/admin/products/${box.id}/images`, (route) => route.fulfill({ status: 200, json: { data: { images: [], fingerprint: 'empty' } } }));
  const bodies = await recordGeneration(browser);

  const main = await openScenePage(screen, true);
  await browser.setViewport({ width: 390, height: 844 });
  const catalog = await openCatalog(screen, true);
  await tapCatalogProduct(catalog, 'Wooden Box', 'Wooden Box', true);
  await expect(catalog).toHaveCount(0);
  const strip = main.getByRole('group', 'Selected product photos');
  await expect(main.getByText('0/5 photos')).toBeVisible({ timeout: 10_000 });
  await expect(strip.getByRole('button')).toHaveCount(1);
  await chooseTheme(main, true);
  await expect(main.getByRole('button', 'Generate Scene')).toBeDisabled();
  await expect(main.getByText('Choose a product or upload a photo first.')).toBeVisible();

  await strip.getByRole('button', 'Upload a new photo for generation only').setInputFiles(SQUARE_PHOTO);
  await expect(strip.getByRole('button', 'Uploaded photo (generation only)')).toHaveAttribute('aria-pressed', 'true');
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await main.getByRole('button', 'Generate Scene').tap();
  await expect(main.getByRole('img', 'Generated marketing scene')).toBeVisible({ timeout: 15_000 });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toContain('filename="product-request.png"');
  // A product is linked, so the result can go to its gallery.
  await expect(main.getByRole('button', 'Save to Product Gallery')).toBeVisible();
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await browser.unroute(GENERATE);
  await browser.unroute(`**/api/admin/products/${box.id}/images`);
  await browser.unroute(/\/api\/admin\/products(\?.*)?$/);
});

test('an unreadable source photo shows the source error and sends nothing to scene generation', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'unreadable-ar-light');
  const tray = await productGallery(browser, 'Copper Tray');
  // The chosen photo's own URL answers 500, so reading the source fails before any generation call.
  const UNREADABLE = '/storage/e2e-scene-source/unreadable-primary.png';
  await browser.route(/\/api\/admin\/products(\?.*)?$/, async (route) => {
    const listing = await route.fetch();
    const body = await listing.json();
    body.data.products = body.data.products.map((product: { id: number }) => (product.id === tray.id ? { ...product, image: UNREADABLE, images: [UNREADABLE] } : product));
    await route.fulfill({ status: listing.status, json: body });
  });
  await browser.route(`**/api/admin/products/${tray.id}/images`, (route) => route.fulfill({ status: 200, json: { data: { fingerprint: 'unreadable', images: [
    { id: 990001, is_primary: true, sort_order: 0, source: 'uploaded', image_url: UNREADABLE },
  ] } } }));
  let photoReads = 0;
  await browser.route(`**${UNREADABLE}`, (route) => {
    photoReads += 1;
    return route.fulfill({ status: 500, json: { message: 'Server Error' } });
  });
  const bodies = await recordGeneration(browser);

  const main = await openScenePage(screen);
  const catalog = await openCatalog(screen);
  await tapCatalogProduct(catalog, 'Copper Tray', COPPER_TRAY_OPTION);
  await expect(catalog).toHaveCount(0);
  await expect(main.getByRole('group', AR.strip).getByRole('button', /^#1/)).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await chooseTheme(main);
  const readsBeforeGenerate = photoReads;
  await main.getByRole('button', AR.generate).tap();

  await expect(main.getByRole('alert')).toContainText('تعذّر قراءة صورة المصدر. اختر صورة أخرى أو ارفعها من جهازك.', { timeout: 10_000 });
  expect(photoReads).toBeGreaterThan(readsBeforeGenerate);
  expect(bodies).toHaveLength(0);
  await expect(main.getByRole('img', AR.result)).toHaveCount(0);
  // Nothing reached the scene service, so the page lets the staff member retry at once.
  await expect(main.getByRole('button', AR.generate)).toBeEnabled();
  await browser.unroute(GENERATE);
  await browser.unroute(`**${UNREADABLE}`);
  await browser.unroute(`**/api/admin/products/${tray.id}/images`);
  await browser.unroute(/\/api\/admin\/products(\?.*)?$/);
});
