import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { sceneTheme } from '../../tests/support/sceneTheme.mjs';

// #97 §3 / #119: on «توليد المشهد التسويقي» the chosen product's primary photo is the scene source by
// default, a quick picker (ported from the approved «مشهد تسويقي» section, #98 prototype @ e13c4f18)
// selects any other photo, and an upload remains the fallback for a product without photos.
const UPLOAD = 'tests/fixtures/product-request.png';
// The theme the scene steps choose, by the names the scene service gives it.
const THEME = sceneTheme('old_damascus_wall');
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/zX8AAAAASUVORK5CYII=';
const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;

type GalleryRow = { id: number; is_primary: boolean };

async function setPreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark', marker: string) {
  await app.open(`/?scene-source=${marker}-initial`);
  await browser.evaluate(([lang, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/?scene-source=${marker}`);
}

async function productGallery(browser, name: string) {
  return browser.evaluate(async (productName: string) => {
    const products = (await (await fetch('/api/admin/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const product = products.find((item: { name: string }) => item.name === productName);
    if (!product) throw new Error(`The catalog product ${productName} is missing.`);
    const response = await fetch(`/api/admin/products/${product.id}/images`, { headers: { Accept: 'application/json' } });
    return { id: product.id as number, images: (await response.json()).data.images as GalleryRow[] };
  }, name);
}

/** Answers scene generation with a one-pixel scene and keeps each multipart body for inspection. */
async function captureGeneration(browser) {
  const bodies: string[] = [];
  await browser.route('**/api/staff/scene/marketing', async (route) => {
    bodies.push(route.request.postData ?? '');
    await route.fulfill({ status: 200, json: { id: `e2e-source-scene-${bodies.length}`, image_url: PIXEL } });
  });
  return bodies;
}

async function choose(main, name: string) {
  await main.getByLabel('ابحث عن منتج').fill(name);
  await main.getByRole('option', new RegExp(name)).tap();
}

test('the scene page preselects the primary photo and generates from another picked photo', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'pick-ar-light');
  const tray = await productGallery(browser, 'Copper Tray');
  expect(tray.images.length).toBeGreaterThanOrEqual(2);
  const primary = tray.images.findIndex((image) => image.is_primary);
  const other = tray.images.findIndex((image) => !image.is_primary);
  const mirror = await productGallery(browser, 'Mosaic Mirror');
  const mirrorPrimary = mirror.images.findIndex((image) => image.is_primary);
  const bodies = await captureGeneration(browser);

  await screen.getByRole('navigation').getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await choose(main, 'Copper Tray');
  const picker = main.getByRole('group', 'اختيار صورة المصدر للمشهد التسويقي');
  await expect(picker.getByRole('button')).toHaveCount(tray.images.length, { timeout: 10_000 });
  const thumb = (index: number) => picker.getByRole('button', new RegExp(`^صورة ${index + 1}`));
  await expect(thumb(primary)).toHaveAttribute('aria-pressed', 'true');
  await expect(thumb(other)).toHaveAttribute('aria-pressed', 'false');
  await expect(main.getByText('سيُنشأ المشهد من الصورة الأساسية تلقائياً (أو اختر صورة أخرى أعلاه).')).toBeVisible();
  const theme = main.getByRole('button', `اختيار النمط: ${THEME.name_ar}`);
  await theme.tap();
  await expect(main.getByRole('button', 'توليد المشهد')).toBeEnabled();

  // An upload overrides the picked photo until a thumb is picked again.
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles(UPLOAD);
  await expect(main.getByText('سيُنشأ المشهد من الصورة المرفوعة.')).toBeVisible();
  await expect(thumb(primary)).toHaveAttribute('aria-pressed', 'false');
  await thumb(other).tap();
  await expect(thumb(other)).toHaveAttribute('aria-pressed', 'true');
  await expect(thumb(primary)).toHaveAttribute('aria-pressed', 'false');
  await expect(main.getByRole('img', 'معاينة الصورة المرفوعة')).toHaveCount(0);
  await expect(main.getByText('سيُنشأ المشهد من الصورة المختارة كمصدر.')).toBeVisible();
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  await app.screenshot('scene-source-picked-ar-light-1280');

  await main.getByRole('button', 'توليد المشهد').tap();
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 15_000 });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatch(new RegExp(`filename="scene-source-${tray.images[other].id}\\.`));

  // The chosen product shows as a card instead of the search; "Change product" clears it and its source.
  await expect(main.getByLabel('ابحث عن منتج')).toHaveCount(0);
  await expect(main.getByText('Copper Tray', { exact: true })).toBeVisible();
  await main.getByRole('button', 'تغيير المنتج').tap();
  await expect(picker).toHaveCount(0);
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toHaveCount(0);

  // Another product starts again from its own primary photo.
  await choose(main, 'Mosaic Mirror');
  await expect(picker.getByRole('button')).toHaveCount(mirror.images.length, { timeout: 10_000 });
  await expect(thumb(mirrorPrimary)).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('button', 'تغيير المنتج').tap();
  await choose(main, 'Copper Tray');
  await expect(thumb(primary)).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await browser.unroute('**/api/staff/scene/marketing');
});

test('the scene page falls back to an uploaded photo for a product without photos at 390 wide in English dark', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'en', 'dark', 'fallback-en-dark');
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
  const box = await productGallery(browser, 'Wooden Box');
  // A product whose gallery is empty: the seeded catalog always has a legacy photo, so the list is stubbed.
  await browser.route(`**/api/admin/products/${box.id}/images`, (route) => route.fulfill({ status: 200, json: { data: { images: [], fingerprint: 'empty' } } }));
  const bodies = await captureGeneration(browser);

  await screen.getByRole('navigation').getByRole('button', 'Marketing Scene').tap();
  await expect(main.getByRole('heading', 'Marketing Scene Generator', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await main.getByLabel('Search for a product').fill('Wooden Box');
  await main.getByRole('option', /Wooden Box/).tap();
  await expect(main.getByText('This product has no photos. Upload one to generate the scene.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('group', 'Choose source photo for marketing scene')).toHaveCount(0);
  await main.getByRole('button', `Choose theme: ${THEME.name_en}`).tap();
  await expect(main.getByRole('button', 'Generate Scene')).toBeDisabled();

  await main.getByRole('button', 'Photo upload area').setInputFiles(UPLOAD);
  await expect(main.getByText('Will generate from the uploaded photo.')).toBeVisible();
  const text = await main.textContent() ?? '';
  expect(ARABIC_INDIC_DIGITS.test(text)).toBe(false);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await browser.evaluate(() => [...document.querySelectorAll('h2')].find((node) => node.textContent === 'Choose the source photo')?.scrollIntoView({ block: 'start' }));
  await app.screenshot('scene-source-upload-fallback-en-dark-390');
  await main.getByRole('button', 'Generate Scene').tap();
  await expect(main.getByRole('img', 'Generated marketing scene')).toBeVisible({ timeout: 15_000 });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toContain('filename="product-request.png"');
  await browser.unroute('**/api/staff/scene/marketing');
  await browser.unroute(`**/api/admin/products/${box.id}/images`);
});

test('an unreadable source photo shows the source error and sends nothing to scene generation', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'unreadable-ar-light');
  const tray = await productGallery(browser, 'Copper Tray');
  // The chosen photo's own URL answers 500, so `sceneSourceFile` fails before any generation call.
  const UNREADABLE = '/storage/e2e-scene-source/unreadable-primary.png';
  await browser.route(`**/api/admin/products/${tray.id}/images`, (route) => route.fulfill({ status: 200, json: { data: { fingerprint: 'unreadable', images: [
    { id: 990001, is_primary: true, sort_order: 0, source: 'uploaded', image_url: UNREADABLE },
  ] } } }));
  let photoReads = 0;
  await browser.route(`**${UNREADABLE}`, (route) => {
    photoReads += 1;
    return route.fulfill({ status: 500, json: { message: 'Server Error' } });
  });
  const bodies = await captureGeneration(browser);

  await screen.getByRole('navigation').getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await choose(main, 'Copper Tray');
  const picker = main.getByRole('group', 'اختيار صورة المصدر للمشهد التسويقي');
  await expect(picker.getByRole('button', /^صورة 1/)).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await main.getByRole('button', `اختيار النمط: ${THEME.name_ar}`).tap();
  const readsBeforeGenerate = photoReads;
  await main.getByRole('button', 'توليد المشهد').tap();

  await expect(main.getByRole('alert')).toContainText('تعذّر قراءة صورة المصدر. اختر صورة أخرى أو ارفع صورة.', { timeout: 10_000 });
  expect(photoReads).toBeGreaterThan(readsBeforeGenerate);
  expect(bodies).toHaveLength(0);
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toHaveCount(0);
  // Nothing reached the scene service, so the page lets the manager retry at once.
  await expect(main.getByRole('button', 'توليد المشهد')).toBeEnabled();
  await browser.unroute('**/api/staff/scene/marketing');
  await browser.unroute(`**${UNREADABLE}`);
  await browser.unroute(`**/api/admin/products/${tray.id}/images`);
});
