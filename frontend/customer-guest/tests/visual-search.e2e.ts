import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App } from 'e2e';
import { lookProblems } from '../../tests/support/pageLook.mjs';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { ARABIC_INDIC_DIGITS } from './support/digits.ts';
import { pageLook, saveLook } from './support/looks.ts';
import { shown } from './support/still.ts';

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
// The largest photo AiPhoto::MAX_KILOBYTES (10240) accepts (#203): far above
// PHP's 2 MB default, so it only passes with the stack's php/uploads.ini.
const largeNoMatchPhoto = () => realSizePhoto('tests/fixtures/visual-search-no-match.png', 'large-no-match.png', laravelMaxBytes(10240));
const TOO_LARGE_PHOTO = generatedPhoto('too-large.png', Buffer.concat([noMatchPng, Buffer.alloc(10 * 1024 * 1024)]));
const BROKEN_PHOTO = generatedPhoto('not-really.png', Buffer.from('plain text pretending to be a photo'));

async function openPhotoSearch(app: App, browser: Browser, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await app.open('/faq');
  await saveLook(browser, language, theme);
  await app.open('/visual-search');
}

test('an Arabic customer finds each product once and opens the closest one', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await openPhotoSearch(app, browser, 'ar', 'light');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'ابحث بصورة', { level: 1 })).toBeVisible();

  const [searchResponse] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    main.getByRole('button', 'اختر صورة من جهازك').setInputFiles(MATCHING_PHOTO),
  ]);
  expect(searchResponse.status).toBe(200);
  const body = await searchResponse.json();
  // Copper Tray has two matching gallery images but is found once.
  expect(body.results.map((result) => result.product.name).sort()).toEqual(SEEDED_MATCHES);
  expect(body.results[0].product.currency).toBe('USD');

  // The closest product stands beside the photo, under «الأقرب إلى صورتك», and the others follow
  // under «منتجات قريبة».
  const best = body.results[0].product;
  const closest = browser.locator('.ph-closest');
  const others = browser.locator('.ph-others');
  await expect(main.getByRole('heading', 'الأقرب إلى صورتك', { level: 1 })).toBeVisible();
  await expect(closest.getByText(best.name, { exact: true })).toBeVisible();
  await expect(closest.getByText('يشبه صورتك بنسبة 97%', { exact: true })).toBeVisible();
  await expect(closest.getByText(`$${best.price}`, { exact: true })).toBeVisible();
  await expect(others.getByRole('heading', 'منتجات قريبة')).toBeVisible();
  await expect(others.getByRole('link')).toHaveCount(2);
  for (const name of SEEDED_MATCHES) await expect(main.getByText(name, { exact: true })).toHaveCount(1);
  const resultsText = await browser.evaluate(() => document.querySelector('main')?.innerText ?? '');
  expect(resultsText).toContain('97%');
  expect(resultsText).not.toMatch(ARABIC_INDIC_DIGITS);

  await main.getByRole('link', 'افتح صفحة المنتج').tap();
  await expect(main.getByRole('heading', best.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL(new RegExp(`/products/${best.id}$`));
});

// What a locator cannot judge about the same results: which product looks like the main one.
// The seeded photos are plain gold, so the customer's photo and the closest product's look like one wide
// picture. The test above checks which product is the closest one.
test('the photo search results show one large picture above two smaller ones', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  // High enough for the large picture and the ones under it to show at once.
  await browser.setViewport({ width: 1440, height: 1400 });
  await openPhotoSearch(app, browser, 'ar', 'light');
  await screen.getByRole('main').getByRole('button', 'اختر صورة من جهازك').setInputFiles(MATCHING_PHOTO);
  await expect(browser.locator('.ph-others').getByRole('link')).toHaveCount(2);
  await shown(browser);
  await agent.assert(
    'At the top of the page stands one wide gold picture. Beside it stand a large Arabic title, a product name, a price in dollars and a percentage. Lower on the page stand two smaller gold pictures, each with a product name, a price and a percentage under it. The wide picture is clearly the main one, and no text overlaps other text.',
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
      // The closest, the three next closest, then the others of its kind, as the server orders them (ADR 0068).
      group: ['closest', 'close', 'close', 'close'][first + index] ?? 'same_kind',
      similarity_score: 0.9 - (first + index) / 100,
      product_image_id: first + index + 1,
      matched_image_url: null,
      // No product of the shop has these numbers: in English the page would take its name.
      product: { id: 9001 + first + index, name: `Match ${first + index + 1}`, price: 10, currency: 'USD', in_stock: true, thumbnail_url: null, category: null },
    })),
    pagination: { page, per_page: 10, total_pages: 3, total_results: total },
  };
}

for (const [language, choose, next, headings] of [
  ['ar', 'اختر صورة من جهازك', 'الصفحة التالية', ['منتجات قريبة', 'من النوع نفسه']],
  ['en', 'Choose a photo from your device', 'Next page', ['Close matches', 'The same kind']],
] as const) {
  test(`the closest products come before the others of the same kind, each group under its heading (${language})`, async ({ app, browser, screen }) => {
    await browser.setViewport({ width: 1280, height: 800 });
    const pages = [1, 2];
    await browser.route('**/api/visual-search', (route) => route.fulfill({ status: 200, json: pageOfMatches(pages.shift()!) }));
    await openPhotoSearch(app, browser, language, 'light');
    await screen.getByRole('main').getByRole('button', choose).setInputFiles(MATCHING_PHOTO);

    const others = browser.locator('.ph-others');
    // Every heading with the names under it, in the order of the page.
    const groups = () => browser.evaluate(() => [...document.querySelectorAll<HTMLElement>('.ph-others h2')].map((h2) => [h2.innerText, ...[...h2.nextElementSibling!.querySelectorAll('strong')].map((name) => name.textContent)]));
    const names = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `Match ${from + i}`);
    await expect(others.getByRole('link')).toHaveCount(9);
    expect(await groups()).toEqual([[headings[0], ...names(2, 4)], [headings[1], ...names(5, 10)]]);
    // The next page goes on with the same kind: it has one heading, and is read from it.
    await others.getByRole('button', next).tap();
    await expect(others.getByRole('link')).toHaveCount(10);
    expect(await groups()).toEqual([[headings[1], ...names(11, 20)]]);
    await expect(others.getByRole('heading', headings[1])).toBeFocused();
  });
}

test('the count that is read aloud is of every match, not just the page on screen', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  const pages = [1, 3];
  await browser.route('**/api/visual-search', (route) => route.fulfill({ status: 200, json: pageOfMatches(pages.shift()!) }));
  await openPhotoSearch(app, browser, 'ar', 'light');
  const main = screen.getByRole('main');
  await main.getByRole('button', 'اختر صورة من جهازك').setInputFiles(MATCHING_PHOTO);

  const others = browser.locator('.ph-others');
  await expect(others.getByText('الصفحة 1 من 3')).toBeVisible();
  await expect(main.getByRole('status')).toHaveText('الأقرب إلى صورتك: Match 1. 23 منتجاً مشابهاً');
  // The answer to the next page is the last one, with three results; the count must not follow it.
  await others.getByRole('button', 'الصفحة التالية').tap();
  await expect(others.getByRole('link').filter({ hasText: 'Match 23' })).toBeVisible();
  await expect(others.getByText('الصفحة 3 من 3')).toBeVisible();
  await expect(main.getByRole('status')).toHaveText('الأقرب إلى صورتك: Match 1. 23 منتجاً مشابهاً');
});

test('a photo with no match says so and leads to the search by words', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await openPhotoSearch(app, browser, 'ar', 'light');
  const main = screen.getByRole('main');

  const [searchResponse] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    main.getByRole('button', 'اختر صورة من جهازك').setInputFiles(largeNoMatchPhoto()),
  ]);
  expect(searchResponse.status).toBe(200);
  expect((await searchResponse.json()).results).toEqual([]);

  await expect(main.getByRole('heading', 'لم نجد منتجاً يشبه صورتك')).toBeVisible();
  await main.getByRole('link', 'ابحث بالكلمات').tap();
  await expect(browser).toHaveURL(/\/search$/);
});

test('a stopped service says so and leads to the search by words', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await openPhotoSearch(app, browser, 'ar', 'light');
  const main = screen.getByRole('main');

  const [searchResponse] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    main.getByRole('button', 'اختر صورة من جهازك').setInputFiles(UNAVAILABLE_PHOTO),
  ]);
  expect(searchResponse.status).toBe(503);
  expect((await searchResponse.json()).code).toBe('visual_search_unavailable');

  await expect(main.getByRole('heading', 'لا نستطيع البحث بالصورة الآن')).toBeVisible();
  await expect(main.getByRole('alert')).toHaveText('أعد المحاولة بعد قليل، أو ابحث عن المنتج باسمه.');
  await expect(main.getByRole('button', 'إعادة المحاولة')).toBeVisible();
  await main.getByRole('link', 'ابحث بالكلمات').tap();
  await expect(browser).toHaveURL(/\/search$/);
});

test('unsupported and oversized photos get a clear message and a way to choose another', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await openPhotoSearch(app, browser, 'ar', 'light');
  const main = screen.getByRole('main');
  const alert = main.getByRole('alert');
  const another = main.getByRole('button', 'اختر صورة أخرى');

  // The browser calls it a PNG, so only the server can tell: 422.
  const [rejected] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    main.getByRole('button', 'اختر صورة من جهازك').setInputFiles(BROKEN_PHOTO),
  ]);
  expect(rejected.status).toBe(422);
  expect((await rejected.json()).code).toBe('unsupported_file');
  await expect(main.getByRole('heading', 'لم يكتمل البحث')).toBeVisible();
  await expect(alert).toHaveText('نوع الملف غير مدعوم. اختر صورة بصيغة JPEG أو PNG أو WebP.');

  // Over 10 MB is refused before uploading, with the same copy the server's 413 maps to.
  await another.setInputFiles(TOO_LARGE_PHOTO);
  await expect(alert).toHaveText('حجم الصورة أكبر من 10 ميغابايت. اختر صورة أصغر.');
  await expect(main.getByRole('heading', 'لم يكتمل البحث')).toBeVisible();

  await another.setInputFiles(MATCHING_PHOTO);
  await expect(main.getByRole('heading', 'الأقرب إلى صورتك')).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test('an English customer on a dark phone screen gets every state of the photo search in English', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await openPhotoSearch(app, browser, 'en', 'dark');
  const main = screen.getByRole('main');
  // What reads badly on the open page, in this language and theme, a page wider than the phone too.
  // The main button is light on dark by design, and as wide as the phone.
  const problems = async (where: string) => lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where }).filter((one: string) => !one.endsWith('light area, solid'));
  await expect(main.getByRole('heading', 'Search with a photo', { level: 1 })).toBeVisible();
  expect(await problems('before a photo')).toEqual([]);

  await main.getByRole('button', 'Choose a photo from your device').setInputFiles(MATCHING_PHOTO);
  await expect(main.getByRole('heading', 'Closest to your photo')).toBeVisible();
  await expect(browser.locator('.ph-closest').getByText('97% like your photo', { exact: true })).toBeVisible();
  const others = browser.locator('.ph-others');
  await expect(others.getByRole('heading', 'Close matches')).toBeVisible();
  await expect(others.getByRole('link')).toHaveCount(2);
  const resultsText = await browser.evaluate(() => document.querySelector('main')?.innerText ?? '');
  expect(resultsText).toContain('97%');
  expect(resultsText).not.toMatch(ARABIC_INDIC_DIGITS);
  expect(await problems('results')).toEqual([]);

  await main.getByRole('button', 'Search with another photo').setInputFiles(largeNoMatchPhoto());
  await expect(main.getByRole('heading', 'We found no product like your photo')).toBeVisible();
  await expect(main.getByRole('link', 'Search with words')).toBeVisible();
  expect(await problems('no match')).toEqual([]);

  await main.getByRole('button', 'Choose another photo').setInputFiles(UNAVAILABLE_PHOTO);
  await expect(main.getByRole('heading', 'We cannot search by photo right now')).toBeVisible();
  await expect(main.getByRole('alert')).toHaveText('Try again shortly, or search our products by name.');
  expect(await problems('service away')).toEqual([]);

  await main.getByRole('button', 'Remove the photo and start over').tap();
  await main.getByRole('button', 'Choose a photo from your device').setInputFiles(TOO_LARGE_PHOTO);
  await expect(main.getByRole('heading', 'The search could not finish')).toBeVisible();
  await expect(main.getByRole('alert')).toHaveText('The photo is larger than 10 MB. Choose a smaller one.');
});
