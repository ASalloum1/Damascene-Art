import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { sceneTheme } from '../../tests/support/sceneTheme.mjs';

// #97 §3 / #119: on the online manager's «توليد المشهد التسويقي» page the chosen product's primary photo
// is the scene source by default, a quick picker (ported from the approved «مشهد تسويقي» section, #98
// prototype @ e13c4f18) selects any other photo, and an upload remains the fallback without photos.
const UPLOAD = 'tests/fixtures/product-request.png';
// The theme the scene steps choose, by the names the scene service gives it.
const THEME = sceneTheme('old_damascus_wall');
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/zX8AAAAASUVORK5CYII=';
const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;

type GalleryRow = { id: number; is_primary: boolean };

async function usePreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await app.open('/store/');
  await browser.evaluate(([lang, mode]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/store/?scene-source=${language}-${theme}`);
}

async function productGallery(browser, name: string) {
  return browser.evaluate(async (productName: string) => {
    const products = (await (await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const product = products.find((item: { name: string }) => item.name === productName);
    if (!product) throw new Error(`The catalog product ${productName} is missing.`);
    const response = await fetch(`/api/online-manager/products/${product.id}/images`, { headers: { Accept: 'application/json' } });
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

async function noHorizontalScroll(browser) {
  return browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

async function scrollToHeading(browser, text: string) {
  await browser.evaluate((heading: string) => [...document.querySelectorAll('h2')].find((node) => node.textContent === heading)?.scrollIntoView({ block: 'start' }), text);
}

test('an online manager generates a scene from a picked product photo in English dark at 390 wide', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 800 });
  await usePreferences(app, browser, 'en', 'dark');
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
  const tray = await productGallery(browser, 'Copper Tray');
  expect(tray.images.length).toBeGreaterThanOrEqual(2);
  const primary = tray.images.findIndex((image) => image.is_primary);
  const other = tray.images.findIndex((image) => !image.is_primary);
  const bodies = await captureGeneration(browser);

  await screen.getByRole('navigation', 'Main navigation').getByRole('button', 'Marketing Scene').tap();
  await expect(main.getByRole('heading', 'Marketing Scene Generator', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await main.getByLabel('Search for a product').fill('Copper Tray');
  await main.getByRole('option', /Copper Tray/).tap();
  const picker = main.getByRole('group', 'Choose source photo for marketing scene');
  await expect(picker.getByRole('button')).toHaveCount(tray.images.length, { timeout: 10_000 });
  const thumb = (index: number) => picker.getByRole('button', new RegExp(`^Photo ${index + 1}`));
  await expect(thumb(primary)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('Will generate from the Primary photo (or pick another above).')).toBeVisible();
  await thumb(other).tap();
  await expect(thumb(other)).toHaveAttribute('aria-pressed', 'true');
  await expect(thumb(primary)).toHaveAttribute('aria-pressed', 'false');
  await expect(main.getByText('Will generate from your selected source photo.')).toBeVisible();
  await main.getByRole('button', `Choose theme: ${THEME.name_en}`).tap();
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  expect(await noHorizontalScroll(browser)).toBe(true);
  await scrollToHeading(browser, 'Choose the source photo');
  await app.screenshot('scene-source-picked-en-dark-390');

  await main.getByRole('button', 'Generate Scene').tap();
  await expect(main.getByRole('img', 'Generated marketing scene')).toBeVisible({ timeout: 15_000 });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatch(new RegExp(`filename="scene-source-${tray.images[other].id}\\.`));
  await browser.unroute('**/api/staff/scene/marketing');
});

test('an online manager falls back to an uploaded photo for a product without photos in Arabic light', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 800 });
  await usePreferences(app, browser, 'ar', 'light');
  const box = await productGallery(browser, 'Wooden Box');
  // A product whose gallery is empty: the seeded catalog always has a legacy photo, so the list is stubbed.
  await browser.route(`**/api/online-manager/products/${box.id}/images`, (route) => route.fulfill({ status: 200, json: { data: { images: [], fingerprint: 'empty' } } }));
  const bodies = await captureGeneration(browser);

  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await expect(main.getByText('اختر منتجاً لعرض صوره، أو ارفع صورة.')).toBeVisible();
  await main.getByLabel('ابحث عن منتج').fill('Wooden Box');
  await main.getByRole('option', /Wooden Box/).tap();
  await expect(main.getByText('لا توجد صور لهذا المنتج. ارفع صورة لتوليد المشهد.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('group', 'اختيار صورة المصدر للمشهد التسويقي')).toHaveCount(0);
  await main.getByRole('button', `اختيار النمط: ${THEME.name_ar}`).tap();
  await expect(main.getByRole('button', 'توليد المشهد')).toBeDisabled();

  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles(UPLOAD);
  await expect(main.getByText('سيُنشأ المشهد من الصورة المرفوعة.')).toBeVisible();
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  expect(await noHorizontalScroll(browser)).toBe(true);
  await scrollToHeading(browser, 'اختر صورة المصدر');
  await app.screenshot('scene-source-upload-fallback-ar-light-390');
  await main.getByRole('button', 'توليد المشهد').tap();
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 15_000 });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toContain('filename="product-request.png"');
  await browser.unroute('**/api/staff/scene/marketing');
  await browser.unroute(`**/api/online-manager/products/${box.id}/images`);
});
