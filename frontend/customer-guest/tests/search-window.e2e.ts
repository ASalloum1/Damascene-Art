import { afterEach, test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { lookProblems } from '../../tests/support/pageLook.mjs';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { banner, openMenu, openSearch, searchButton, searchWindow } from './support/header.ts';
import { pageLook, saveLook } from './support/looks.ts';
import { cardNames } from './support/shop.ts';

// The search window of the header (src/seek/FindWindow.tsx), as the owner approved it on 28 Dec 2026. The search by a photo
// goes through the real backend with the stand-in of visual-search.e2e.ts, where the photos are explained.
afterEach(removeRealSizePhotos);

const MATCHING_PHOTO = 'tests/fixtures/reference.png';
const SEEDED_MATCHES = ['Copper Tray', 'E2E Scene Gallery Product', 'Mosaic Mirror'];
const PHOTO_SEARCH = '**/api/visual-search';

/** The products in the window, by name. */
const rows = (browser: Browser) => browser.locator('.fw-row strong');
const all = (screen: Screen, name: string) => searchWindow(screen).getByRole('link', name).or(searchWindow(screen).getByRole('button', name));
/** What has the keyboard: the label of a button or a field, or the words of a link. */
const focused = (browser: Browser) => browser.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.querySelector('strong, span')?.textContent ?? document.activeElement?.tagName);

test('the search window opens from the header or with Ctrl+K, and closing it goes back to where the customer was', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/shop');
  await expect(browser.locator('ul.grid > li:not([aria-hidden])').first()).toBeVisible({ timeout: 10_000 });
  const first = (await cardNames(browser).allTextContents()).slice(0, 4);
  const find = searchWindow(screen);

  // Before a word: the first four products of the shop, as the shop orders them, and the way to all of them.
  let field = await openSearch(screen);
  await expect.poll(() => rows(browser).allTextContents()).toEqual(first);
  await expect(all(screen, 'اعرض كل المنتجات')).toHaveAttribute('href', '/shop');
  // Enter without a word does nothing, and Ctrl+K while it is open takes nothing away.
  await field.press('Enter');
  await field.fill('Wooden');
  await browser.keyboard.press('Control+k');
  await expect(field).toHaveValue('Wooden');
  await expect(browser).toHaveURL('/shop');

  // The three ways to close it. The keyboard is on the button of the header again.
  const { left, top } = await browser.evaluate(() => document.querySelector('.fw')!.getBoundingClientRect().toJSON());
  const closings: [string, () => Promise<unknown>][] = [['Escape', () => browser.keyboard.press('Escape')], ['X', () => find.getByRole('button', 'إغلاق').tap()], ['a press outside', async () => { await browser.mouse.move(left - 40, top + 200); await browser.mouse.down(); await browser.mouse.up(); }]];
  for (const [way, close] of closings) {
    if (!await find.count()) field = await openSearch(screen);
    await close();
    await expect(find, way).toHaveCount(0);
    await expect(searchButton(screen), way).toBeFocused();
  }

  // From the keyboard, wherever the customer is on the page, and back to the same place.
  const filter = screen.getByRole('main').getByRole('button', 'تصفية وترتيب');
  await filter.focus();
  await browser.keyboard.press('Control+k');
  await expect(find.getByRole('textbox', 'البحث')).toBeFocused();
  await expect(find.getByRole('textbox', 'البحث')).toHaveValue('');
  await browser.keyboard.press('Escape');
  await expect(filter).toBeFocused();

  // On a phone the menu keeps its search. The window does not come over the menu, or over any other dialog.
  await browser.setViewport({ width: 390, height: 844 });
  const menu = await openMenu(screen);
  await expect(menu.getByRole('searchbox', 'ابحث في المنتجات')).toBeVisible();
  await browser.keyboard.press('Control+k');
  await expect(menu).toBeVisible();
  await expect(find).toHaveCount(0);
});

test('typing in the search window finds products, and the keyboard opens one of them or all', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/');
  const main = screen.getByRole('main'), find = searchWindow(screen);
  let field = await openSearch(screen);
  await expect(rows(browser)).toHaveCount(4, { timeout: 10_000 });
  const height = () => browser.evaluate(() => Math.round(document.querySelector('.fw')!.getBoundingClientRect().height));
  const before = await height();
  await field.fill('Copper');
  await expect.poll(() => rows(browser).allTextContents()).toEqual(['Copper Tray']);
  await expect(all(screen, 'اعرض كل النتائج')).toHaveAttribute('href', '/search?q=Copper');
  expect(await height()).toBe(before);

  // Down to the product, down to all of them, up to the field again, and Enter opens the marked one.
  const path: string[] = [];
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowDown']) { await browser.keyboard.press(key); path.push(await focused(browser)); }
  expect(path).toEqual(['Copper Tray', 'اعرض كل النتائج', 'اعرض كل النتائج', 'Copper Tray', 'البحث', 'Copper Tray']);
  await browser.keyboard.press('Enter');
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(find).toHaveCount(0);

  // With none marked, Enter opens all the results.
  field = await openSearch(screen);
  await field.fill('Wooden');
  await field.press('Enter');
  await expect(browser).toHaveURL('/search?q=Wooden');
  await expect(find).toHaveCount(0);
  await expect(main.getByRole('link', /^Wooden Box/)).toBeVisible({ timeout: 10_000 });

  // Nothing found: one line, and the way by a photo.
  field = await openSearch(screen);
  await field.fill('zzz');
  await expect(find.getByText(/^لا يوجد عندنا منتج باسم «.?zzz.?». جرّب كلمة أخرى، أو ابحث بصورة\.$/).last()).toBeVisible({ timeout: 10_000 });
  await expect(find.getByRole('button', 'ابحث بصورة')).toHaveCount(2);
  await expect(all(screen, 'اعرض كل المنتجات')).toBeVisible();
});

test('the search window says when a search fails, and is silent about it before a word', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await browser.route(/\/api\/customers\/(products|search)(\?|$)/, (route) => route.fulfill({ status: 500, json: {} }));
  await app.open('/faq');
  const find = searchWindow(screen), field = await openSearch(screen);
  await expect(all(screen, 'اعرض كل المنتجات')).toBeVisible({ timeout: 10_000 });
  await expect(browser.locator('.fw-wait')).toHaveCount(0, { timeout: 10_000 });
  await expect(find.getByRole('alert')).toHaveCount(0);
  await field.fill('Copper');
  await expect(find.getByRole('alert')).toContainText('تعذّر البحث الآن', { timeout: 10_000 });
  await browser.unroute(/\/api\/customers\/(products|search)(\?|$)/);
  await find.getByRole('button', 'إعادة المحاولة').tap();
  await expect.poll(() => rows(browser).allTextContents()).toEqual(['Copper Tray']);
});

test('a photo is searched inside the window, and its results open on their page without a second upload', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/');
  const main = screen.getByRole('main'), find = searchWindow(screen);
  let sent = 0;
  await browser.route(PHOTO_SEARCH, (route) => { sent += 1; return route.fallback(); });

  await openSearch(screen);
  await find.getByRole('button', 'ابحث بصورة').setInputFiles(MATCHING_PHOTO);
  await expect(find.getByRole('heading', 'الأقرب إلى صورتك')).toBeVisible({ timeout: 10_000 });
  await expect(find.getByText('صورتك', { exact: true })).toBeVisible();
  expect((await rows(browser).allTextContents()).sort()).toEqual(SEEDED_MATCHES);
  await expect(browser).toHaveURL('/');

  // The largest photo the shop takes, through the real backend: nothing in the shop is like it.
  const [answer] = await Promise.all([
    browser.waitForResponse(PHOTO_SEARCH, { timeout: 30_000 }),
    find.getByRole('button', 'غيّر الصورة').setInputFiles(realSizePhoto('tests/fixtures/visual-search-no-match.png', 'large-window.png', laravelMaxBytes(10240))),
  ]);
  expect(answer.status).toBe(200);
  await expect(find.getByRole('heading', 'لم نجد منتجاً يشبه صورتك')).toBeVisible({ timeout: 10_000 });
  await expect(rows(browser)).toHaveCount(0);

  await find.getByRole('button', 'غيّر الصورة').setInputFiles(MATCHING_PHOTO);
  await expect(rows(browser)).toHaveCount(3, { timeout: 10_000 });
  expect(sent).toBe(3);
  await all(screen, 'اعرض كل النتائج').tap();
  await expect(browser).toHaveURL('/visual-search');
  await expect(find).toHaveCount(0);
  await expect(main.getByRole('heading', 'الأقرب إلى صورتك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('img', 'صورتك')).toBeVisible();
  await expect(browser.locator('.ph-others').getByRole('link')).toHaveCount(2);
  expect(sent).toBe(3);
});

test('closing the search window during a photo search leaves nothing behind', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/');
  const find = searchWindow(screen);
  let answerNow = () => {}, asked = () => {};
  const held = new Promise<void>((resolve) => { answerNow = resolve; }), arrived = new Promise<void>((resolve) => { asked = resolve; });
  await browser.route(PHOTO_SEARCH, async (route) => { asked(); await held; await route.fallback().catch(() => {}); });
  await openSearch(screen);
  await find.getByRole('button', 'ابحث بصورة').setInputFiles(MATCHING_PHOTO);
  await arrived;
  await expect(find.getByRole('heading', 'نبحث بين منتجاتنا…')).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(find).toHaveCount(0);
  answerNow();

  const field = await openSearch(screen);
  await expect(field).toHaveValue('');
  await expect(rows(browser)).toHaveCount(4, { timeout: 10_000 });
  await expect(find.getByText('صورتك', { exact: true })).toHaveCount(0);
  // Nor on the page of the photo search.
  await browser.keyboard.press('Escape');
  await app.open('/visual-search');
  await expect(screen.getByRole('main').getByRole('heading', 'ابحث بصورة', { level: 1 })).toBeVisible({ timeout: 10_000 });
});

test('the search window reads well in English on a small dark screen', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 768, height: 900 });
  await app.open('/faq');
  await saveLook(browser, 'en', 'dark');
  await app.open('/faq');
  await expect(banner(screen)).toBeVisible();
  const find = searchWindow(screen), field = await openSearch(screen);
  const problems = async (where: string) => lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where });
  await expect(rows(browser)).toHaveCount(4, { timeout: 10_000 });
  expect(await problems('before a word')).toEqual([]);
  await browser.setViewport({ width: 390, height: 844 });
  expect(await problems('on a phone')).toEqual([]);
  await field.fill('zzz');
  await expect(find.getByText(/^We have no product called/).last()).toBeVisible({ timeout: 10_000 });
  expect(await problems('nothing found')).toEqual([]);
  await find.getByRole('button', 'Search with a photo').first().setInputFiles(MATCHING_PHOTO);
  await expect(rows(browser)).toHaveCount(3, { timeout: 10_000 });
  expect(await problems('a photo')).toEqual([]);
});
