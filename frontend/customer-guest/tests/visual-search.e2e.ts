import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { ARABIC_INDIC_DIGITS } from './support/digits.ts';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// The stack's visual-search stand-in (scripts/visual-search-stand-in.js) indexes
// the seeded gallery through the real sync command. reference.png has the bytes
// of the seeded gallery photos (Mosaic Mirror, Copper Tray twice, and the E2E
// gallery product); the unavailable fixture makes it answer 503; any other photo
// has no match above min_score.
const MATCHING_PHOTO = 'tests/fixtures/reference.png';
const UNAVAILABLE_PHOTO = 'tests/fixtures/visual-search-unavailable.png';
const SEEDED_MATCHES = ['Copper Tray', 'E2E Scene Gallery Product', 'Mosaic Mirror'];

// Generated at run time so no large files are committed (.e2e/ is git-ignored).
const GENERATED_DIR = '.e2e/visual-search-fixtures';
function generatedPhoto(name: string, bytes: Buffer): string {
  mkdirSync(GENERATED_DIR, { recursive: true });
  const relative = path.join(GENERATED_DIR, name);
  writeFileSync(relative, bytes);
  return relative;
}
const noMatchPng = readFileSync('tests/fixtures/visual-search-no-match.png');
// The largest photo VisualSearchController::MAX_FILE_KILOBYTES (10240) accepts (#203): far above
// PHP's 2 MB default, so it only passes with the stack's php/uploads.ini.
const largeNoMatchPhoto = () => realSizePhoto('tests/fixtures/visual-search-no-match.png', 'large-no-match.png', laravelMaxBytes(10240));
const TOO_LARGE_PHOTO = generatedPhoto('too-large.png', Buffer.concat([noMatchPng, Buffer.alloc(10 * 1024 * 1024)]));
const BROKEN_PHOTO = generatedPhoto('not-really.png', Buffer.from('plain text pretending to be a photo'));

// The results grid scrolls the page; start from the top like a user would.
async function searchAgain({ browser, main }, photo: string) {
  await browser.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await main.getByRole('button', 'Search with another photo').setInputFiles(photo);
}

async function openVisualSearch({ app, browser }, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await app.open('/?visual-search-preferences=initial');
  await browser.evaluate(([lang, mode]) => {
    localStorage.setItem('damascene.auth.customer.language.v1', lang);
    localStorage.setItem('damascene.auth.customer.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/visual-search?preferences=${language}-${theme}`);
}

test('an Arabic customer finds one card per product and opens the matching product', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await openVisualSearch({ app, browser }, 'ar', 'light');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'البحث بالصورة', { level: 1 })).toBeVisible();

  const [searchResponse] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    main.getByRole('button', 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك').setInputFiles(MATCHING_PHOTO),
  ]);
  expect(searchResponse.status).toBe(200);
  const body = await searchResponse.json();
  // Copper Tray has two matching gallery images but gets one card.
  expect(body.results.map((result) => result.product.name).sort()).toEqual(SEEDED_MATCHES);
  expect(body.results[0].product.currency).toBe('USD');

  // Design C (#255): the closest product stands beside the photo in «الأقرب إلى صورتك», and
  // the other close products follow as rows in «منتجات قريبة أخرى».
  const results = main.getByRole('region', 'نتائج البحث بالصورة');
  const others = main.getByRole('region', /^منتجات قريبة أخرى/);
  await expect(results.getByRole('link', /^عرض المنتج: /)).toHaveCount(1);
  await expect(others.getByRole('link', /^عرض المنتج: /)).toHaveCount(2);
  await expect(main.getByRole('link', /^عرض المنتج: /)).toHaveCount(3);
  await expect(main.getByRole('link', 'عرض المنتج: Copper Tray', { exact: false })).toHaveCount(1);
  await expect(results.getByText('97%', { exact: true })).toBeVisible();
  expect(await browser.evaluate(() => document.querySelectorAll('main [aria-label="نسبة التطابق 97 بالمئة"]').length)).toBe(1);
  await expect(results.getByText(`$${body.results[0].product.price}`)).toBeVisible();
  const resultsText = await browser.evaluate(() => document.querySelector('main')?.innerText ?? '');
  expect(resultsText).not.toMatch(ARABIC_INDIC_DIGITS);

  const firstName = body.results[0].product.name;
  const best = results.getByRole('link', `عرض المنتج: ${firstName}`, { exact: false });
  await expect(best).toHaveAttribute('href', `/products/${body.results[0].product.id}`);
  await best.tap();
  await expect(main.getByRole('heading', firstName, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL(new RegExp(`/products/${body.results[0].product.id}$`));
});

// What a locator cannot judge about the same results: which product looks like the main one.
// The seeded photos are plain gold, so the title and the judgment speak of boxes. The test above checks
// which box is the closest product: the model mixes up the two small labels.
test('the photo search results show two large boxes above a list with small ones', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  // High enough for the two frames and the rows under them to show in one picture.
  await browser.setViewport({ width: 1440, height: 1400 });
  await openVisualSearch({ app, browser }, 'ar', 'light');
  const main = screen.getByRole('main');
  await main.getByRole('button', 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك').setInputFiles(MATCHING_PHOTO);
  await expect(main.getByRole('link', /^عرض المنتج: /)).toHaveCount(3);
  await agent.assert(
    'Two equally large gold boxes stand side by side at the top of the page, and one of them holds a white strip with a product name and a price. Under them is a list of rows, and the gold box in each row is much smaller than the two large ones.',
    { vision: 'only', timeout: 120_000 },
  );
});

// The seeded gallery has three matches, one page. This answer has the server's shape
// (CustomerVisualSearchService::search) for 23 matches, so the total differs from a page's size.
function pageOfMatches(page: number) {
  const total = 23;
  const first = (page - 1) * 10;
  return {
    query_id: 1,
    service_available: true,
    results: Array.from({ length: Math.min(10, total - first) }, (_, index) => ({
      rank: first + index + 1,
      similarity_score: 0.9 - (first + index) / 100,
      product_image_id: first + index + 1,
      matched_image_url: null,
      product: { id: first + index + 1, name: `Match ${first + index + 1}`, price: 10, currency: 'USD', in_stock: true, thumbnail_url: null, category: null },
    })),
    pagination: { page, per_page: 10, total_pages: 3, total_results: total },
  };
}

test('the heading counts every match, not just the page on screen', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  const pages = [1, 3];
  await browser.route('**/api/visual-search', (route) => route.fulfill({ status: 200, json: pageOfMatches(pages.shift()!) }));
  await openVisualSearch({ app, browser }, 'ar', 'light');
  const main = screen.getByRole('main');
  await main.getByRole('button', 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك').setInputFiles(MATCHING_PHOTO);

  const others = main.getByRole('region', /^منتجات قريبة أخرى/);
  await expect(others.getByText('23 منتجاً مشابهاً', { exact: true })).toBeVisible();
  // The last page holds three results; the count must not follow it.
  await main.getByRole('button', 'الصفحة 3').tap();
  await expect(others.getByRole('link', 'عرض المنتج: Match 23', { exact: false })).toBeVisible();
  await expect(others.getByText('23 منتجاً مشابهاً', { exact: true })).toBeVisible();
});

test('a photo with no match shows the empty state and leads to text search', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await openVisualSearch({ app, browser }, 'ar', 'light');
  const main = screen.getByRole('main');

  const [searchResponse] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    main.getByRole('button', 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك').setInputFiles(largeNoMatchPhoto()),
  ]);
  expect(searchResponse.status).toBe(200);
  expect((await searchResponse.json()).results).toEqual([]);

  await expect(main.getByRole('heading', 'لم نجد منتجات مطابقة')).toBeVisible();
  await main.getByRole('button', 'ابحث عن منتجاتنا بالاسم').tap();
  await expect(browser).toHaveURL(/\/search/);
});

test('a stopped service shows the unavailable state with the text-search fallback', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await openVisualSearch({ app, browser }, 'ar', 'light');
  const main = screen.getByRole('main');

  const [searchResponse] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    main.getByRole('button', 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك').setInputFiles(UNAVAILABLE_PHOTO),
  ]);
  expect(searchResponse.status).toBe(503);
  expect((await searchResponse.json()).code).toBe('visual_search_unavailable');

  const alert = main.getByRole('alert');
  await expect(alert.getByRole('heading', 'خدمة البحث بالصورة غير متاحة حالياً')).toBeVisible();
  await expect(alert.getByRole('button', 'إعادة المحاولة')).toBeVisible();
  await alert.getByRole('button', 'ابحث عن منتجاتنا بالاسم').tap();
  await expect(browser).toHaveURL(/\/search/);
});

test('unsupported and oversized photos get a clear message and a way to choose another', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await openVisualSearch({ app, browser }, 'ar', 'light');
  const main = screen.getByRole('main');
  const dropZone = main.getByRole('button', 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك');

  // The browser calls it a PNG, so only the server can tell: 422.
  const [rejected] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    dropZone.setInputFiles(BROKEN_PHOTO),
  ]);
  expect(rejected.status).toBe(422);
  expect((await rejected.json()).code).toBe('unsupported_file');
  const alert = main.getByRole('alert');
  await expect(alert.getByRole('heading', 'تعذّر إكمال البحث')).toBeVisible();
  await expect(alert.getByText('نوع الملف غير مدعوم. اختر صورة بصيغة JPEG أو PNG أو WebP.')).toBeVisible();
  await alert.getByRole('button', 'اختيار صورة أخرى').tap();

  // Over 10 MB is refused before uploading, with the same copy the server's 413 maps to.
  await dropZone.setInputFiles(TOO_LARGE_PHOTO);
  await expect(main.getByRole('alert').getByRole('heading', 'تعذّر إكمال البحث')).toBeVisible();
  await expect(main.getByRole('alert').getByText('حجم الصورة أكبر من 10 ميغابايت. اختر صورة أصغر.')).toBeVisible();
  await main.getByRole('alert').getByRole('button', 'اختيار صورة أخرى').tap();
  await expect(dropZone).toBeVisible();
});

test('an English customer on a dark phone screen gets every visual-search state in English', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await openVisualSearch({ app, browser }, 'en', 'dark');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'Search by photo', { level: 1 })).toBeVisible();
  const surface = await browser.evaluate(() => {
    const page = document.querySelector('main [data-auth-theme]');
    return page && {
      lang: page.getAttribute('lang'),
      dir: page.getAttribute('dir'),
      theme: page.getAttribute('data-auth-theme'),
      background: getComputedStyle(page).backgroundColor,
    };
  });
  // Dark surfaces use the navy-deep token (#111528).
  expect(surface).toEqual({ lang: 'en', dir: 'ltr', theme: 'dark', background: 'rgb(17, 21, 40)' });

  const dropZone = main.getByRole('button', 'Photo upload area. Click to choose a photo or drag one from your device');
  await dropZone.setInputFiles(MATCHING_PHOTO);
  const results = main.getByRole('region', 'Photo search results');
  await expect(results.getByRole('link', /^View product: /)).toHaveCount(1);
  await expect(main.getByRole('region', /^Other close products/).getByRole('link', /^View product: /)).toHaveCount(2);
  await expect(results.getByText('97%', { exact: true })).toBeVisible();
  expect(await browser.evaluate(() => document.querySelectorAll('main [aria-label="97 percent match"]').length)).toBe(1);
  const resultsText = await browser.evaluate(() => document.querySelector('main')?.innerText ?? '');
  expect(resultsText).not.toMatch(ARABIC_INDIC_DIGITS);
  // Each result names its seeded category in English, not in Arabic (spec #320 story 29).
  expect(resultsText).toMatch(/handmade decor|traditional gifts/i);
  expect(resultsText).not.toMatch(/ديكور يدوي|هدايا تقليدية/);
  const fitsPhone = await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fitsPhone).toBe(true);

  await searchAgain({ browser, main }, largeNoMatchPhoto());
  await expect(main.getByRole('heading', 'No matching products found')).toBeVisible();
  await expect(main.getByRole('button', 'Search our products by name')).toBeVisible();

  await searchAgain({ browser, main }, UNAVAILABLE_PHOTO);
  await expect(main.getByRole('alert').getByRole('heading', 'Search by photo is unavailable right now')).toBeVisible();

  await searchAgain({ browser, main }, TOO_LARGE_PHOTO);
  await expect(main.getByRole('alert').getByRole('heading', 'The search could not finish')).toBeVisible();
  await expect(main.getByRole('alert').getByText('The photo is larger than 10 MB. Choose a smaller one.')).toBeVisible();
});
