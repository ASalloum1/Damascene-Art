import { readFileSync } from 'node:fs';
import { afterEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { MAX_AI_PHOTO_BYTES } from '../../shared/aiPhoto.mjs';
import { realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import {
  ALLOWANCE,
  AR,
  ARABIC_INDIC_DIGITS,
  GENERATE,
  LANDSCAPE_PHOTO,
  PREVIEW,
  SAVE,
  SQUARE_PHOTO,
  chooseTheme,
  createProduct,
  galleryCounts,
  galleryOf,
  openCatalog,
  openScenePage,
  setPreferences,
  tapCatalogProduct,
} from './support/marketingScene';

// Spec #337 / ticket #345: the flows the #280 design A adds to «توليد المشهد التسويقي». A scene
// without a product offers only download and zoom and enters no gallery; a scene with a product is
// saved to its gallery, keeps the primary, and retries a pending publication (ADR 0011). Scenes come
// from the e2e stack's scene-generation stand-in (a 480x320 PNG), never the real service.

// The size check makes a photo just over the 10 MB limit; remove it when each test ends.
afterEach(removeRealSizePhotos);

function toasts(screen, english = false) {
  return screen.getByRole('region', english ? 'Notifications' : 'الإشعارات');
}

/** Where the preview's pinned controls sit inside the preview stage, in CSS pixels (page scroll aside). */
async function cornerBoxes(browser) {
  return browser.evaluate(() => {
    const toggle = document.querySelector('main [data-testid="scene-view-toggle"]');
    const actions = document.querySelector('main [data-testid="scene-stage-actions"]');
    const stage = toggle?.parentElement;
    if (!toggle || !actions || !stage || !stage.contains(actions)) throw new Error('cornerBoxes: the pinned controls are missing');
    const origin = stage.getBoundingClientRect();
    const box = (node: Element) => {
      const rect = node.getBoundingClientRect();
      return [rect.left - origin.left, rect.top - origin.top, rect.width, rect.height].map(Math.round);
    };
    return { stage: [Math.round(origin.width), Math.round(origin.height)], toggle: box(toggle), actions: box(actions) };
  });
}

/** Drops a photo on the drop zone the way a browser drop does, with the file in `dataTransfer`. */
async function dropPhoto(browser, label: string, photo: string) {
  await browser.evaluate(([name, base64]: [string, string]) => {
    const zone = [...document.querySelectorAll('button')].find((node) => node.textContent?.includes(name));
    if (!zone) throw new Error(`dropPhoto: no drop zone named ${name}`);
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'dropped-piece.png', { type: 'image/png' }));
    for (const type of ['dragover', 'drop']) {
      zone.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }
  }, [label, readFileSync(photo).toString('base64')]);
}

test('a scene without a product offers only download and zoom, downloads as a file and enters no gallery', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'no-product-ar-light');
  const before = await galleryCounts(browser);
  const main = await openScenePage(screen);
  const dropZone = main.getByRole('button', /اسحب صورة المنتج هنا/);

  // Refused before sending: a file that is not JPEG, PNG or WebP, and a photo over 10 MB.
  await dropZone.setInputFiles('package.json');
  await expect(main.getByRole('alert')).toContainText('نوع الملف غير مدعوم. اختر صورة JPEG أو PNG أو WEBP.');
  await dropZone.setInputFiles(realSizePhoto(LANDSCAPE_PHOTO, 'over-limit.png', MAX_AI_PHOTO_BYTES + 1));
  await expect(main.getByRole('alert')).toContainText('حجم الصورة (10.00 MB) يتجاوز الحد الأقصى 10 ميغابايت.');
  await expect(main.getByRole('img', AR.original)).toHaveCount(0);

  // A dropped photo becomes the source, with no product linked.
  await dropPhoto(browser, 'اسحب صورة المنتج هنا', SQUARE_PHOTO);
  await expect(main.getByRole('img', AR.original)).toBeVisible();
  await expect(main.getByRole('alert')).toHaveCount(0);
  await expect(main.getByRole('group', AR.strip)).toHaveCount(0);
  await chooseTheme(main);
  const [generated] = await Promise.all([
    browser.waitForResponse(GENERATE, { timeout: 60_000 }),
    main.getByRole('button', AR.generate).tap(),
  ]);
  expect(generated.status).toBe(200);
  const draftId = (await generated.json()).id;
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  // The 5-second wait between two generations shows on the button.
  await expect(main.getByRole('button', /^انتظر \d ث$/)).toBeDisabled();

  const actions = main.getByTestId('scene-stage-actions');
  await expect(actions.getByRole('button')).toHaveCount(2);
  await expect(actions.getByRole('button', AR.downloadScene)).toBeVisible();
  await expect(actions.getByRole('button', AR.zoom)).toBeVisible();
  await expect(main.getByRole('button', AR.save)).toHaveCount(0);
  await expect(main.getByRole('button', AR.discard)).toHaveCount(0);
  await expect(main.getByRole('status')).toContainText('بلا منتج لا يُحفظ هنا، ومعاينته تنتهي بعد 30 دقيقة، فنزّله.');

  // The switch and the buttons stay put between the 480x320 scene and the 8x8 original.
  const shapes = await browser.evaluate(() => [...document.querySelectorAll('main img')]
    .filter((image) => image.getAttribute('alt') === 'المشهد التسويقي المُولَّد' || image.getAttribute('alt') === 'صورة المصدر الأصلية')
    .map((image) => [image.getAttribute('alt'), (image as HTMLImageElement).naturalWidth, (image as HTMLImageElement).naturalHeight]));
  expect(shapes.find(([alt]) => alt === AR.result)).toEqual([AR.result, 480, 320]);
  const onResult = await cornerBoxes(browser);
  await main.getByRole('group', AR.toggle).getByRole('button', 'الأصل').tap();
  await expect(main.getByRole('img', AR.original).last()).toBeVisible();
  await expect(main.getByRole('img', AR.result)).toHaveCount(0);
  expect(await cornerBoxes(browser)).toEqual(onResult);

  // Zoom shows the photo on screen: the original, then the result.
  await actions.getByRole('button', AR.zoom).tap();
  let zoomed = screen.getByRole('dialog', 'معاينة مكبّرة: الأصل');
  await expect(zoomed).toBeVisible();
  await zoomed.getByRole('button', 'إغلاق المعاينة').tap();
  await main.getByRole('group', AR.toggle).getByRole('button', 'النتيجة').tap();
  await expect(main.getByRole('img', AR.result)).toBeVisible();
  expect(await cornerBoxes(browser)).toEqual(onResult);
  await actions.getByRole('button', AR.zoom).tap();
  zoomed = screen.getByRole('dialog', 'معاينة مكبّرة: النتيجة');
  await expect(zoomed).toBeVisible();
  await zoomed.getByRole('button', 'إغلاق المعاينة').tap();

  // The download is the scene itself, named after its draft, with its image type's extension.
  const download = await browser.waitForDownload(() => actions.getByRole('button', AR.downloadScene).tap());
  expect(download.suggestedFilename).toBe(`damascene-marketing-scene-${draftId}.png`);
  const bytes = readFileSync(download.absolutePath);
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(bytes.equals(readFileSync(LANDSCAPE_PHOTO))).toBe(true);

  expect(await galleryCounts(browser)).toEqual(before);
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
});

test('an expired preview link shows an inform-only toast instead of opening a tab', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'expired-ar-light');
  const main = await openScenePage(screen);
  await main.getByRole('button', /اسحب صورة المنتج هنا/).setInputFiles(SQUARE_PHOTO);
  await chooseTheme(main);
  await main.getByRole('button', AR.generate).tap();
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => browser.evaluate(() => (document.querySelector('main img[alt="المشهد التسويقي المُولَّد"]') as HTMLImageElement | null)?.naturalWidth ?? 0)).toBe(480);

  // The signed link has expired: only the preview request is refused, as Laravel's `signed` does.
  await browser.route(PREVIEW, (route) => route.fulfill({ status: 403, json: { message: 'Invalid signature.' } }));
  await browser.evaluate(() => {
    (window as unknown as { openedTabs: number }).openedTabs = 0;
    window.open = () => {
      (window as unknown as { openedTabs: number }).openedTabs += 1;
      return null;
    };
  });
  await main.getByTestId('scene-stage-actions').getByRole('button', AR.downloadScene).tap();

  const toast = toasts(screen).getByRole('alert');
  await expect(toast).toContainText('انتهت صلاحية المعاينة، ولّد المشهد من جديد');
  // Inform only: the close X is its one button.
  await expect(toast.getByRole('button')).toHaveCount(1);
  await expect(toast.getByRole('button', 'إغلاق الإشعار')).toBeVisible();
  expect(await browser.evaluate(() => (window as unknown as { openedTabs: number }).openedTabs)).toBe(0);
  await browser.unroute(PREVIEW);
});

test('the English catalog shows English names, searches both names and fits 390 wide in the dark theme', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'en', 'dark', 'english-en-dark');
  const stamp = Date.now();
  const arabic = `صينية نحاس للمشهد ${stamp}`;
  const english = `Scene Brass Platter ${stamp}`;
  await createProduct(browser, { name: arabic, nameEn: english, photos: [LANDSCAPE_PHOTO, SQUARE_PHOTO] });

  const main = await openScenePage(screen, true);
  await browser.setViewport({ width: 390, height: 844 });
  expect(await browser.evaluate(() => document.querySelector('main h1')?.closest('[data-staff-theme]')?.getAttribute('data-staff-theme'))).toBe('dark');
  const catalog = await openCatalog(screen, true);
  await catalog.getByLabel('Search catalog').fill(`نحاس للمشهد ${stamp}`);
  await expect(catalog.getByRole('option')).toHaveCount(1);
  await expect(catalog.getByRole('option').nth(0)).toContainText(english);
  await expect(catalog.getByRole('option').nth(0)).not.toContainText(arabic);
  await catalog.getByLabel('Search catalog').fill(`brass platter ${stamp}`);
  await expect(catalog.getByRole('option')).toHaveCount(1);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  expect(ARABIC_INDIC_DIGITS.test(await catalog.textContent() ?? '')).toBe(false);
  await catalog.getByRole('option').nth(0).tap();
  const photos = catalog.getByRole('listbox', english).getByRole('option');
  await expect(photos).toHaveCount(2);
  await expect(photos.nth(0)).toContainText('Primary');
  await photos.nth(0).tap();
  await expect(catalog).toHaveCount(0);

  // The preview card and the strip name the product in English, isolated in <bdi>.
  await expect(main.getByRole('region', 'Preview').getByText(english, { exact: true })).toBeVisible();
  await expect(main.getByText('2/5 photos')).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate((name: string) => [...document.querySelectorAll('main bdi')].filter((node) => node.textContent === name).length, english)).toBeGreaterThanOrEqual(2);
  await chooseTheme(main, true);
  await main.getByRole('button', 'Generate Scene').tap();
  await expect(main.getByRole('img', 'Generated marketing scene')).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('button', 'Save to Product Gallery')).toBeVisible();
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('a pending publication keeps the scene and its retry saves it once, and a full gallery refuses it', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'publish-ar-light');
  const stamp = Date.now();
  const pendingName = `مصباح النشر المعلق ${stamp}`;
  const pendingId = await createProduct(browser, { name: pendingName, photos: [LANDSCAPE_PHOTO] });
  const fullName = `مزهرية المعرض الممتلئ ${stamp}`;
  const fullId = await createProduct(browser, { name: fullName, photos: [LANDSCAPE_PHOTO, SQUARE_PHOTO, LANDSCAPE_PHOTO, SQUARE_PHOTO, LANDSCAPE_PHOTO] });
  const pendingBefore = await galleryOf(browser, pendingId);
  const main = await openScenePage(screen);

  let catalog = await openCatalog(screen);
  await tapCatalogProduct(catalog, pendingName);
  await expect(main.getByText('1/5 صور')).toBeVisible({ timeout: 10_000 });
  await chooseTheme(main);
  await main.getByRole('button', AR.generate).tap();
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });

  // The scene is approved but its publication fails (ADR 0011): it stays, with a retry and no discard.
  await browser.route(SAVE, (route) => route.fulfill({
    status: 503,
    json: { ok: false, publication_pending: true, error_code: 'scene.publication_pending', message: 'اعتُمد المشهد، لكن تعذّر نشره في معرض المنتج الآن.' },
  }));
  await main.getByRole('button', AR.save).tap();
  await expect(main.getByText('اعتُمد المشهد، لكنه ينتظر النشر في معرض المنتج. بقيت صورته محفوظة للمحاولة مجدداً.').first()).toBeVisible();
  await expect(main.getByRole('button', AR.discard)).toHaveCount(0);
  await expect(main.getByRole('img', AR.result)).toBeVisible();
  expect((await galleryOf(browser, pendingId)).images).toHaveLength(1);
  await browser.unroute(SAVE);
  const [retried] = await Promise.all([
    browser.waitForResponse(SAVE),
    main.getByRole('button', 'إكمال نشر المشهد').tap(),
  ]);
  expect(retried.status).toBe(200);
  await expect(main.getByText(AR.saved, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', AR.save)).toHaveCount(0);
  await expect(main.getByText('2/5 صور')).toBeVisible({ timeout: 10_000 });
  const pendingAfter = await galleryOf(browser, pendingId);
  expect(pendingAfter.images.map((image) => [image.is_primary, image.source])).toEqual([[true, 'uploaded'], [false, 'marketing_scene']]);
  expect(pendingAfter.images[0].id).toBe(pendingBefore.images[0].id);
  expect(pendingAfter.mirror).toBe(pendingBefore.mirror);

  // A full gallery: the hint says so, and the server's refusal shows in the staff member's language.
  catalog = await openCatalog(screen);
  await tapCatalogProduct(catalog, fullName);
  await catalog.getByRole('listbox', fullName).getByRole('option').nth(0).tap();
  await expect(main.getByText('اكتمل المعرض بـ 5 صور. احذف صورة من صفحة المنتج قبل حفظ مشهد جديد.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', AR.generateAnother)).toBeEnabled({ timeout: 10_000 });
  await main.getByRole('button', AR.generateAnother).tap();
  await expect(main.getByRole('button', AR.save)).toBeVisible({ timeout: 15_000 });
  await main.getByRole('button', AR.save).tap();
  // The refusal stays by the scene until the next try, because a photo has to be deleted elsewhere first.
  await expect(main.getByRole('alert')).toContainText('لم يُحفظ المشهد');
  await expect(main.getByRole('alert')).toContainText('اكتمل المعرض بخمس صور. احذف صورة ثم احفظ المشهد.');
  await expect(main.getByRole('img', AR.result)).toBeVisible();
  expect((await galleryOf(browser, fullId)).images).toHaveLength(5);
});

test('theme failures retry, and the server limit, an outage and a refused role show their messages', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'failures-ar-light');

  // The styles fail to load until the service is back, then load on retry.
  let themesDown = true;
  await browser.route('**/api/staff/scene/themes', async (route) => {
    if (themesDown) {
      await route.fulfill({ status: 500, json: { message: 'Server Error' } });
      return;
    }
    await route.continue();
  });
  const main = screen.getByRole('main');
  await screen.getByRole('navigation').getByRole('link', AR.title).tap();
  await expect(main.getByRole('heading', AR.title, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('alert').filter({ hasText: 'إعادة المحاولة' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('radio')).toHaveCount(0);
  themesDown = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('radio')).toHaveCount(7, { timeout: 10_000 });
  await browser.unroute('**/api/staff/scene/themes');

  await main.getByRole('button', /اسحب صورة المنتج هنا/).setInputFiles(SQUARE_PHOTO);
  await chooseTheme(main);
  await browser.route(GENERATE, (route) => route.fulfill({ status: 429, json: { error_code: 'scene.rate_limited', message: 'Too many attempts.' } }));
  await main.getByRole('button', AR.generate).tap();
  // A failure stays on the stage, in the page's language, with the way to go on.
  const failure = main.getByRole('alert');
  await expect(failure).toContainText('انتظر دقيقة ثم حاول من جديد.');
  await expect(failure).not.toContainText('محسوبة من حدّك');
  await expect(toasts(screen).getByRole('alert')).toHaveCount(0);
  await browser.unroute(GENERATE);
  // The same scene from another tab: the true reason, no count, and no button that would pay for it again.
  await expect(main.getByRole('button', AR.generate)).toBeEnabled({ timeout: 10_000 });
  await browser.route(GENERATE, (route) => route.fulfill({ status: 409, json: { error_code: 'scene.in_progress', message: 'Being drawn.' } }));
  await main.getByRole('button', AR.generate).tap();
  await expect(failure).toContainText('هذا المشهد قيد الرسم الآن. انتظر حتى يكتمل.');
  await expect(failure).not.toContainText('محسوبة من حدّك');
  await expect(failure.getByRole('button', AR.retry)).toHaveCount(0);
  await browser.unroute(GENERATE);
  await expect(main.getByRole('button', AR.generate)).toBeEnabled({ timeout: 10_000 });
  await browser.route(GENERATE, (route) => route.fulfill({ status: 503, json: { error_code: 'scene.down' } }));
  await main.getByRole('button', AR.generate).tap();
  await expect(failure).toContainText('الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.');
  await expect(failure).not.toContainText('محسوبة من حدّك');
  await browser.unroute(GENERATE);
  await expect(main.getByRole('button', AR.generate)).toBeEnabled({ timeout: 10_000 });
  await browser.route(GENERATE, (route) => route.fulfill({ status: 503, json: { error_code: 'scene.unavailable', message: 'upstream model error at http://scene.internal:18003' } }));
  await main.getByRole('button', AR.generate).tap();
  await expect(failure).toContainText('خدمة توليد المشاهد غير متاحة حالياً. يرجى المحاولة بعد قليل.');
  await expect(failure).toContainText('محسوبة من حدّك');
  await expect(failure).not.toContainText('scene.internal');
  await browser.unroute(GENERATE);

  // The retry brings the scene. When the next one fails, the first stays on the stage.
  await expect(failure.getByRole('button', AR.retry)).toBeEnabled({ timeout: 10_000 });
  await failure.getByRole('button', AR.retry).tap();
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  await expect(failure).toHaveCount(0);
  await browser.route(GENERATE, (route) => route.abort());
  await expect(main.getByRole('button', AR.generateAnother)).toBeEnabled({ timeout: 10_000 });
  await main.getByRole('button', AR.generateAnother).tap();
  await expect(failure).toContainText('انقطع الاتصال قبل وصول المشهد.');
  await expect(main.getByRole('img', AR.result)).toBeVisible();
  await browser.unroute(GENERATE);
  const actions = main.getByTestId('scene-stage-actions');
  await browser.waitForDownload(() => actions.getByRole('button', AR.downloadScene).tap());

  // A role the server refuses sees a card in place of the workspace.
  await browser.route('**/api/staff/scene/themes', (route) => route.fulfill({ status: 403, json: { message: 'This action is not allowed for your account type.' } }));
  await app.open('/marketing-scene?marketing-scene=forbidden');
  await expect(main.getByRole('heading', 'ليست لديك الصلاحية')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', AR.generate)).toHaveCount(0);
  await browser.unroute('**/api/staff/scene/themes');
});

test('keyboard focus stays on the catalog option while a toast leaves the screen', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'focus-ar-light');
  const main = await openScenePage(screen);
  await main.getByRole('button', /اسحب صورة المنتج هنا/).setInputFiles(SQUARE_PHOTO);
  await chooseTheme(main);
  await main.getByRole('button', AR.generate).tap();
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  // An ended preview raises a toast that leaves after its 4 seconds.
  await browser.route(PREVIEW, (route) => route.fulfill({ status: 403, json: { message: 'Invalid signature.' } }));
  await main.getByRole('button', AR.downloadScene).tap();
  const toast = toasts(screen).getByRole('alert');
  await expect(toast).toHaveCount(1);
  await browser.unroute(PREVIEW);

  const catalog = await openCatalog(screen);
  const search = catalog.getByLabel(AR.search);
  await search.fill('Wooden Box');
  await search.press('Tab');
  const focused = () => browser.evaluate(() => document.activeElement?.getAttribute('role') ?? document.activeElement?.tagName ?? null);
  expect(await focused()).toBe('option');
  await expect(toast).toHaveCount(0, { timeout: 10_000 });
  expect(await focused()).toBe('option');
  await browser.keyboard.press('Enter');
  await expect(catalog).toHaveCount(0);
  await expect(main.getByRole('group', AR.strip)).toBeVisible();
});

test('#404 the cost and the scenes left are said before the press, and a used-up day closes the button', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'cost-ar-light');
  const main = await openScenePage(screen);
  await expect(main.getByText('كل توليد يكلّف المتجر، حتى إن لم تُستخدم النتيجة.')).toBeVisible();
  const left = async () => Number((await main.getByText(/^بقي لك \d+ من \d+ خلال 24 ساعة\.$/).textContent())!.match(/\d+/)![0]);
  const before = await left();
  await main.getByRole('button', /اسحب صورة المنتج هنا/).setInputFiles(SQUARE_PHOTO);
  await chooseTheme(main);
  await main.getByRole('button', AR.generate).tap();
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  await expect.poll(left).toBe(before - 1);
  await browser.waitForDownload(() => main.getByRole('button', AR.downloadScene).tap());

  await browser.route(ALLOWANCE, (route) => route.fulfill({ status: 200, json: { daily_limit: 60, remaining: 0, resets_at: '2099-01-05T13:26:00.000000Z' } }));
  await app.open('/marketing-scene');
  await expect(main.getByText('استعملت حدّك لـ 24 ساعة: 60 مشهداً. يمكنك التوليد من جديد ابتداءً من 05/01/2099 · 04:26 م.')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /اسحب صورة المنتج هنا/).setInputFiles(SQUARE_PHOTO);
  await chooseTheme(main);
  await expect(main.getByRole('button', AR.generate)).toBeDisabled();
  await browser.unroute(ALLOWANCE);
});

test('#404 a scene that is running or not kept is not lost without a question, and stands beside its own photo', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'keep-ar-light');
  const name = `علبة المقارنة ${Date.now()}`;
  await createProduct(browser, { name, photos: [LANDSCAPE_PHOTO] });
  const main = await openScenePage(screen);
  const coupons = screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'الكوبونات');
  await main.getByRole('button', /اسحب صورة المنتج هنا/).setInputFiles(SQUARE_PHOTO);
  await chooseTheme(main);

  let finish = () => {};
  const held = new Promise<void>((resolve) => { finish = resolve; });
  await browser.route(GENERATE, async (route) => { await held; await route.continue(); });
  await main.getByRole('button', AR.generate).tap();
  await expect(main.getByRole('status')).toContainText('إن غادرتها ضاعت النتيجة.');
  await expect(main.getByRole('timer')).toHaveText(/^مضت (?!0)/, { timeout: 5_000 });
  await coupons.tap();
  await screen.getByRole('dialog', 'المشهد لم يكتمل بعد').getByRole('button', 'انتظار المشهد').tap();
  finish();
  await expect(main.getByRole('img', AR.result)).toBeVisible({ timeout: 15_000 });
  await browser.unroute(GENERATE);

  await coupons.tap();
  await screen.getByRole('dialog', 'المشهد غير محفوظ').getByRole('button', 'العودة إلى المشهد').tap();
  // Another product, and no source photo at all, leave the scene with the photo it was made from.
  const catalog = await openCatalog(screen);
  await tapCatalogProduct(catalog, name);
  await expect(main.getByRole('group', AR.strip)).toBeVisible();
  await main.getByRole('group', AR.toggle).getByRole('button', AR.compare).tap();
  const stage = main.getByRole('group', AR.stage);
  await expect(stage.getByRole('img', AR.original)).toBeVisible();
  await expect(stage.getByRole('img', AR.result)).toBeVisible();
  await expect.poll(() => browser.evaluate(() => [...document.querySelectorAll('figure img')].map((image) => (image as HTMLImageElement).naturalWidth))).toEqual([8, 480]);
  await expect(main.getByRole('button', AR.save)).toHaveCount(0);

  // Once it is downloaded, nothing would be lost.
  await browser.waitForDownload(() => main.getByRole('button', AR.downloadScene).tap());
  await coupons.tap();
  await expect(browser).toHaveURL(/\/coupons$/);
});
