import { readFileSync } from 'node:fs';
import { afterEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { MAX_AI_PHOTO_BYTES } from '../../shared/aiPhoto.mjs';
import { realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import {
  AR,
  ARABIC_INDIC_DIGITS,
  GENERATE,
  LANDSCAPE_PHOTO,
  PREVIEW,
  SAVE,
  SQUARE_PHOTO,
  chooseTheme,
  expectScenePage,
  galleryCounts,
  openCatalog,
  openScenePage,
  productGallery,
  setPreferences,
  tapCatalogProduct,
  toasts,
} from './support/marketingScene';

// Spec #337 / ticket #347: the online manager has every flow of the Admin page. A scene without a
// product offers only download and zoom and enters no gallery; an expired preview link says so in an
// inform-only toast; a scene from a photo uploaded with `+` is saved to the linked product's gallery
// alone. Scenes come from the e2e stack's scene-generation stand-in (an 8x8 PNG).

// The largest source photo SceneController's `image` rule accepts, mirrored by MAX_AI_PHOTO_BYTES.
const SCENE_PHOTO_BYTES = MAX_AI_PHOTO_BYTES;

afterEach(removeRealSizePhotos);

test('a scene without a product offers only download and zoom, downloads as a file, enters no gallery, and an expired link says so', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'no-product-ar-light');
  const before = await galleryCounts(browser);
  // The direct link opens the page as the sidebar item does.
  await app.open('/store/marketing-scene');
  const main = await expectScenePage(screen);

  await main.getByRole('button', AR.dropZone).setInputFiles(LANDSCAPE_PHOTO);
  await expect(main.getByRole('img', AR.original)).toBeVisible();
  await expect(main.getByRole('group', AR.strip)).toHaveCount(0);
  await chooseTheme(main);
  const [generated] = await Promise.all([
    browser.waitForResponse(GENERATE, { timeout: 60_000 }),
    main.getByRole('button', AR.generate).tap(),
  ]);
  expect(generated.status).toBe(200);
  const draftId = (await generated.json()).id;
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => browser.evaluate(() => (document.querySelector('main img[alt="المشهد التسويقي المُولَّد"]') as HTMLImageElement | null)?.naturalWidth ?? 0)).toBe(8);

  const actions = main.getByTestId('scene-stage-actions');
  await expect(actions.getByRole('button')).toHaveCount(2);
  await expect(actions.getByRole('button', AR.downloadScene)).toBeVisible();
  await expect(actions.getByRole('button', AR.zoom)).toBeVisible();
  await expect(main.getByRole('button', AR.save)).toHaveCount(0);
  await expect(main.getByRole('button', AR.discard)).toHaveCount(0);
  await expect(main.getByRole('status')).toContainText('بلا منتج لا يُحفظ هنا، ومعاينته تنتهي بعد 30 دقيقة، فنزّله.');
  await app.screenshot('scene-no-product-ar-light-1280');

  // The download is the scene itself, named after its draft, with its image type's extension.
  const download = await browser.waitForDownload(() => actions.getByRole('button', AR.downloadScene).tap());
  expect(download.suggestedFilename).toBe(`damascene-marketing-scene-${draftId}.png`);
  const bytes = readFileSync(download.absolutePath);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(bytes.equals(readFileSync(SQUARE_PHOTO))).toBe(true);
  expect(await galleryCounts(browser)).toEqual(before);

  // The signed link has expired: only the preview request is refused, as Laravel's `signed` does.
  await browser.route(PREVIEW, (route) => route.fulfill({ status: 403, json: { message: 'Invalid signature.' } }));
  await browser.evaluate(() => {
    (window as unknown as { openedTabs: number }).openedTabs = 0;
    window.open = () => {
      (window as unknown as { openedTabs: number }).openedTabs += 1;
      return null;
    };
  });
  await actions.getByRole('button', AR.downloadScene).tap();
  const toast = toasts(screen).getByRole('alert');
  await expect(toast).toContainText('انتهت صلاحية المعاينة، ولّد المشهد من جديد');
  // Inform only: the close X is its one button.
  await expect(toast.getByRole('button')).toHaveCount(1);
  await expect(toast.getByRole('button', 'إغلاق الإشعار')).toBeVisible();
  expect(await browser.evaluate(() => (window as unknown as { openedTabs: number }).openedTabs)).toBe(0);
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  await browser.unroute(PREVIEW);
});

test('a scene from a photo uploaded with + at the size limit is saved to the product gallery alone', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'plus-upload-ar-light');
  const before = await productGallery(browser, 'Mosaic Mirror');
  expect(before.images.length).toBeLessThan(5);
  const primaryBefore = before.images.find((image) => image.is_primary);
  const main = await openScenePage(screen);

  const catalog = await openCatalog(screen);
  await tapCatalogProduct(catalog, 'Mosaic Mirror');
  if (before.listed > 1) await catalog.getByRole('listbox', 'Mosaic Mirror').getByRole('option').nth(0).tap();
  await expect(catalog).toHaveCount(0);
  const strip = main.getByRole('group', AR.strip);
  await expect(main.getByText(`${before.images.length}/5 صور`)).toBeVisible({ timeout: 10_000 });

  // A photo at the largest size the server accepts, for this scene only.
  await strip.getByRole('button', AR.addPhoto).setInputFiles(realSizePhoto(LANDSCAPE_PHOTO, 'online-scene-source.png', SCENE_PHOTO_BYTES));
  await expect(strip.getByRole('button', AR.uploadedThumb)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('الصورة المرفوعة للتوليد فقط ولا تُضاف لمعرض المنتج؛ النتيجة المولّدة فقط تُحفظ عند الضغط على حفظ.')).toBeVisible();
  await chooseTheme(main);
  const [generated] = await Promise.all([
    browser.waitForResponse(GENERATE, { timeout: 60_000 }),
    main.getByRole('button', AR.generate).tap(),
  ]);
  expect(generated.status).toBe(200);
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  expect((await productGallery(browser, 'Mosaic Mirror')).images).toHaveLength(before.images.length);

  const [saved] = await Promise.all([
    browser.waitForResponse(SAVE),
    main.getByRole('button', AR.save).tap(),
  ]);
  expect(saved.status).toBe(200);
  await expect(main.getByText(AR.saved, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', AR.save)).toHaveCount(0);
  await expect(main.getByText(`${before.images.length + 1}/5 صور`)).toBeVisible({ timeout: 10_000 });
  const after = await productGallery(browser, 'Mosaic Mirror');
  // One new row, the generated scene; the uploaded source never enters the gallery.
  expect(after.images).toHaveLength(before.images.length + 1);
  const added = after.images.filter((image) => !before.images.some((old) => old.id === image.id));
  expect(added.map((image) => [image.source, image.is_primary])).toEqual([['marketing_scene', false]]);
  expect(after.images.find((image) => image.is_primary)?.id).toBe(primaryBefore?.id);
});

for (const [session, role] of [['online-manager', 'online manager'], ['store-manager', 'branch manager']]) {
  test(`#179 the arrow keys, Home and End choose a theme on the ${role}'s scene page`, { session }, async ({ app, browser, screen }) => {
    await app.open('/store/marketing-scene');
    const themes = screen.getByRole('main').getByRole('radio');
    await expect(themes.nth(2)).toBeVisible({ timeout: 15_000 });
    const last = (await themes.count()) - 1;
    await themes.first().focus();
    // In Arabic the next theme is on the left. One theme at a time is a Tab stop.
    for (const [key, index] of [['ArrowLeft', 1], ['ArrowDown', 2], ['Home', 0], ['ArrowRight', last], ['ArrowLeft', 0], ['End', last]] as const) {
      await browser.keyboard.press(key);
      await expect(themes.nth(index)).toBeFocused();
      await expect(themes.nth(index)).toHaveAttribute('aria-checked', 'true');
      expect(await browser.evaluate(() => document.querySelectorAll('main [role="radio"][tabindex="0"]').length)).toBe(1);
    }
  });
}
