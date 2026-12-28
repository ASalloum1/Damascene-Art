import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App } from 'e2e';
import { lookProblems } from '../../tests/support/pageLook.mjs';
import { openSearch, searchWindow } from './support/header.ts';
import { pageLook, saveLook } from './support/looks.ts';

// Marking a small piece on the photo of the photo search (src/seek/MarkPiece.tsx, #402). The photo is a green room of
// 1200 x 900 with a red piece of 60 x 90 in it. The stack's visual-search stand-in knows no photo but the seeded ones, so
// the first search finds nothing, as a real one does with a piece this small. What a marked piece finds is answered here.
const SEARCH = '**/api/visual-search';
const PIECE = { left: 420, top: 540, right: 480, bottom: 630 }, ROOM = { width: 1200, height: 900 };

/** A PNG of one colour with the piece on it. */
function roomPhoto() {
  const chunk = (type: string, data: Buffer) => { const all = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4); size.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(all)); return Buffer.concat([size, all, sum]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(ROOM.width, 0); head.writeUInt32BE(ROOM.height, 4); head.set([8, 2, 0, 0, 0], 8);
  const row = (piece: boolean) => Buffer.concat([Buffer.from([0]), ...Array.from({ length: ROOM.width }, (_, x) => Buffer.from(piece && x >= PIECE.left && x < PIECE.right ? [220, 20, 20] : [60, 140, 60]))]);
  const rows = Array.from({ length: ROOM.height }, (_, y) => y >= PIECE.top && y < PIECE.bottom), room = row(false), withPiece = row(true);
  const bytes = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(rows.map((piece) => (piece ? withPiece : room))))), chunk('IEND', Buffer.alloc(0))]);
  mkdirSync('.e2e/photo-piece', { recursive: true });
  writeFileSync('.e2e/photo-piece/room.png', bytes);
  return '.e2e/photo-piece/room.png';
}
const PHOTO = roomPhoto();

/** What was sent to the search, in its order: the size of each picture, the colours of its middle and of its first pixel, and the page of matches. */
type Sent = { width: number; height: number; middle: string; first: string; page: string };
const sent = (browser: Browser) => browser.evaluate(() => (window as unknown as { __sent: Sent[] }).__sent);
/** A route does not see the file of a form, so the page itself looks at it on its way. */
const watchPhotos = (browser: Browser) => browser.addInitScript(`(() => {
  const original = window.fetch.bind(window);
  window.__sent = [];
  window.fetch = async (input, init) => {
    const file = init?.body instanceof FormData ? init.body.get('file') : null;
    if (file) {
      const picture = await createImageBitmap(file), canvas = new OffscreenCanvas(picture.width, picture.height), ink = canvas.getContext('2d');
      ink.drawImage(picture, 0, 0);
      const colour = (x, y) => { const [r, g] = ink.getImageData(x, y, 1, 1).data; return r > 150 && g < 80 ? 'red' : g > 100 && r < 100 ? 'green' : r + ' ' + g; };
      window.__sent.push({ width: picture.width, height: picture.height, middle: colour(picture.width >> 1, picture.height >> 1), first: colour(0, 0), page: init.body.get('page') });
    }
    return original(input, init);
  };
})();`);
/** The server's shape for 12 matches (CustomerVisualSearchService::search). */
const matches = (page: number) => ({
  query_id: 1, service_available: true, pagination: { page, per_page: 10, total_pages: 2, total_results: 12 },
  results: Array.from({ length: page === 1 ? 10 : 2 }, (_, i) => {
    const rank = (page - 1) * 10 + i + 1;
    return { rank, group: rank === 1 ? 'closest' : 'same_kind', similarity_score: 0.9 - rank / 100, product_image_id: rank, matched_image_url: null, product: { id: 9000 + rank, name: `Match ${rank}`, price: 10, currency: 'USD', in_stock: true, thumbnail_url: null, category: null } };
  }),
});

/** Where the photo and the frame on it stand on the screen. */
const places = (browser: Browser) => browser.evaluate(() => { const at = (name: string) => document.querySelector(name)!.getBoundingClientRect().toJSON() as DOMRect; return { photo: at('.mark-photo'), frame: at('.mark-frame') }; });
/** The frame in pixels of the photo. */
async function framed(browser: Browser) {
  const { photo, frame } = await places(browser), one = ROOM.width / photo.width;
  return { left: Math.round((frame.left - photo.left) * one), top: Math.round((frame.top - photo.top) * one), right: Math.round((frame.right - photo.left) * one), bottom: Math.round((frame.bottom - photo.top) * one) };
}
/** Both numbers belong to the same place: a pixel of the screen is up to two and a half of the photo. */
const close = (got: number, wanted: number) => expect(Math.abs(got - wanted), `${got} instead of ${wanted}`).toBeLessThanOrEqual(3);

async function openPhotoSearch(app: App, browser: Browser, language: 'ar' | 'en', theme: 'light' | 'dark') {
  await watchPhotos(browser);
  await app.open('/faq');
  await saveLook(browser, language, theme);
  await app.open('/visual-search');
}

test('a customer marks a small piece with the mouse, and it alone is searched for', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  const answers = [null, matches(1), matches(2), matches(1), matches(2)];
  await browser.route(SEARCH, (route) => { const answer = answers.shift(); return answer ? route.fulfill({ status: 200, json: answer }) : route.fallback(); });
  await openPhotoSearch(app, browser, 'ar', 'light');
  const main = screen.getByRole('main'), mark = screen.getByRole('dialog', 'ضع الإطار حول القطعة التي تريدها');
  await main.getByRole('button', 'اختر صورة من جهازك').setInputFiles(PHOTO);
  await expect(main.getByRole('heading', 'لم نجد منتجاً يشبه صورتك')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('هل القطعة صغيرة في صورتك؟ حدّد مكانها، ونبحث عنها وحدها.', { exact: true }).last()).toBeVisible();
  await expect(main.getByRole('button', 'اختر صورة أخرى')).toBeVisible();
  await main.getByRole('button', 'حدّد القطعة في الصورة').tap();

  // A press on the piece brings the frame there, with the size it had.
  await expect(browser.locator('.mark-frame')).toBeVisible();
  const { photo, frame } = await places(browser), scale = photo.width / ROOM.width;
  const at = (x: number, y: number): [number, number] => [photo.left + x * scale, photo.top + y * scale];
  await browser.mouse.move(...at(450, 585)); await browser.mouse.down(); await browser.mouse.up();
  await expect.poll(async () => { const { left, right } = await framed(browser); return Math.abs((left + right) / 2 - 450); }).toBeLessThanOrEqual(3);
  const there = await framed(browser);
  close((there.top + there.bottom) / 2, 585);
  close(there.right - there.left, Math.round(frame.width / scale));

  // Two corners make it as small as the piece. A corner is held from outside, 20 pixels away from the frame.
  const pull = async (corner: { x: number; y: number; away: 1 | -1 }, to: [number, number]) => {
    const from = at(corner.x, corner.y), out = 20 * corner.away, [x, y] = at(...to);
    await browser.mouse.move(from[0] + out, from[1] + out); await browser.mouse.down();
    await browser.mouse.move(from[0], from[1]); await browser.mouse.move(x + out, y + out); await browser.mouse.up();
  };
  await pull({ x: there.left, y: there.top, away: -1 }, [PIECE.left, PIECE.top]);
  await pull({ x: there.right, y: there.bottom, away: 1 }, [PIECE.right, PIECE.bottom]);
  const small = await framed(browser);
  for (const side of ['left', 'top', 'right', 'bottom'] as const) close(small[side], PIECE[side]);
  await mark.getByRole('button', 'ابحث عن هذه القطعة').tap();

  // The piece was cut out of the photo itself: at the photo's own size, with nothing of the room around it.
  await expect(mark).toHaveCount(0);
  await expect(main.getByRole('heading', 'الأقرب إلى صورتك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('heading', 'الأقرب إلى صورتك', { level: 1 })).toBeFocused();
  const [whole, piece] = await sent(browser);
  expect(whole).toMatchObject({ ...ROOM, middle: 'green' });
  expect(piece.middle).toBe('red');
  close(piece.width, 60); close(piece.height, 90);
  // Beside the closest product stands the piece with its frame, in the middle of the customer's half.
  await expect(main.getByRole('img', 'القطعة التي حدّدتها في صورتك')).toBeVisible();
  const shownAt = await browser.evaluate(() => { const at = (name: string) => document.querySelector(name)!.getBoundingClientRect(); const own = at('.ph-own'), marks = at('.ph-own .frame-marks'); return { across: ((marks.left + marks.right) / 2 - own.left) / own.width, high: marks.height / own.height }; });
  expect(shownAt.across).toBeGreaterThan(0.4); expect(shownAt.across).toBeLessThan(0.6);
  expect(shownAt.high).toBeGreaterThan(0.5); expect(shownAt.high).toBeLessThan(0.7);

  // The next page of matches is of the same piece, and so it is after Back.
  const others = browser.locator('.ph-others');
  await others.getByRole('button', 'الصفحة التالية').tap();
  await expect(others.getByRole('link').filter({ hasText: 'Match 12' })).toBeVisible();
  expect((await sent(browser))[2]).toEqual({ ...piece, page: '2' });
  await others.getByRole('link').filter({ hasText: 'Match 12' }).tap();
  await expect(browser).toHaveURL(/\/products\/9012$/);
  await browser.back();
  await expect(main.getByRole('img', 'القطعة التي حدّدتها في صورتك')).toBeVisible({ timeout: 10_000 });
  expect(await sent(browser)).toHaveLength(3);

  // Another place: the photo opens with the last frame, which is moved to the room beside the piece.
  await main.getByRole('button', 'غيّر المكان').tap();
  await expect(browser.locator('.mark-frame')).toBeVisible();
  const again = await framed(browser);
  for (const side of ['left', 'top', 'right', 'bottom'] as const) close(again[side], small[side]);
  await browser.mouse.move(...at(450, 585)); await browser.mouse.down(); await browser.mouse.move(...at(500, 560)); await browser.mouse.move(...at(650, 485)); await browser.mouse.up();
  const moved = await framed(browser);
  close(moved.left, small.left + 200); close(moved.top, small.top - 100); close(moved.right - moved.left, 60);
  await mark.getByRole('button', 'ابحث عن هذه القطعة').tap();
  await expect(mark).toHaveCount(0);
  await expect.poll(async () => (await sent(browser)).length).toBe(4);
  expect((await sent(browser))[3]).toMatchObject({ middle: 'green', page: '1' });

  // Another photo begins again without a frame.
  await main.getByRole('button', 'ابحث بصورة أخرى').setInputFiles(PHOTO);
  await expect(main.getByRole('img', 'صورتك', { exact: true })).toBeVisible();
  expect((await sent(browser))[4]).toMatchObject(ROOM);
  // Something was found for it, and the button on the photo opens it with the frame of the beginning.
  await main.getByRole('button', 'حدّد القطعة', { exact: true }).tap();
  await expect(browser.locator('.mark-frame')).toBeVisible();
  const first = await framed(browser);
  close((first.left + first.right) / 2, ROOM.width / 2); close((first.top + first.bottom) / 2, ROOM.height / 2);
  await mark.getByRole('button', 'إغلاق').tap();
  await expect(mark).toHaveCount(0);
  await expect(main.getByRole('button', 'حدّد القطعة', { exact: true })).toBeFocused();
});

test('a customer marks the piece with the keyboard, in English on a dark phone', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await openPhotoSearch(app, browser, 'en', 'dark');
  const main = screen.getByRole('main'), mark = screen.getByRole('dialog', 'Put the frame around the piece you want');
  const problems = async (where: string) => lookProblems(await pageLook(browser), { language: 'en', theme: 'dark', where }).filter((one: string) => !one.endsWith('light area, solid'));
  await main.getByRole('button', 'Choose a photo from your device').setInputFiles(PHOTO);
  const opener = main.getByRole('button', 'Mark the piece in the photo');
  await expect(opener).toBeVisible({ timeout: 10_000 });
  expect(await problems('nothing found')).toEqual([]);

  // The arrow keys move the whole frame at once, and Escape goes back to the button.
  await opener.press('Enter');
  const whole = mark.getByRole('button', 'The whole frame, moves with the arrow keys');
  await expect(whole).toBeFocused();
  expect(await problems('marking')).toEqual([]);
  const start = await framed(browser);
  for (let step = 0; step < 5; step += 1) await browser.keyboard.press('ArrowLeft');
  const left = await framed(browser);
  expect(left.left).toBeLessThan(start.left - 40);
  close(left.right - left.left, start.right - start.left);
  // At the edge of the screen too a finger finds every corner.
  const { frame } = await places(browser), [x, y] = [(frame.left + frame.right) / 2, (frame.top + frame.bottom) / 2];
  await browser.mouse.move(x, y); await browser.mouse.down(); await browser.mouse.move(x - 60, y); await browser.mouse.move(2, y); await browser.mouse.up();
  await expect.poll(async () => (await framed(browser)).left).toBe(0);
  const corners = await browser.evaluate(() => [...document.querySelectorAll('[data-grip]:not([data-grip="all"])')].map((one) => { const { left, right, width, height } = one.getBoundingClientRect(); return Math.min(width, height) >= 44 && left >= 0 && right <= innerWidth; }));
  expect(corners).toEqual([true, true, true, true]);
  await browser.keyboard.press('Escape');
  await expect(mark).toHaveCount(0);
  await expect(opener).toBeFocused();

  // A corner makes the frame smaller, and the corner across from it stays.
  await opener.press('Enter');
  await expect(whole).toBeFocused();
  const before = await framed(browser), corner = mark.getByRole('button', 'Bottom right corner, moves with the arrow keys');
  for (let step = 0; step < 6; step += 1) await corner.press('ArrowUp');
  for (let step = 0; step < 6; step += 1) await corner.press('ArrowLeft');
  const after = await framed(browser);
  close(after.left, before.left); close(after.top, before.top);
  expect(after.right).toBeLessThan(before.right - 50); expect(after.bottom).toBeLessThan(before.bottom - 50);
  await mark.getByRole('button', 'Search for this piece').press('Enter');
  await expect(mark).toHaveCount(0);

  // Nothing is like the green room, and that a place was marked already is known: only another photo helps.
  await expect(main.getByRole('button', 'Change the place')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Try a photo that the product fills, in clearer light or from another angle.', { exact: true })).toBeVisible();
  await expect(opener).toHaveCount(0);
  await expect(main.getByRole('heading', 'We found no product like your photo')).toBeFocused();
  const [, piece] = await sent(browser);
  close(piece.width, after.right - after.left); close(piece.height, after.bottom - after.top);
  expect(await problems('nothing found in the frame')).toEqual([]);
});

test('from the search window the photo opens on its page to mark the piece', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await watchPhotos(browser);
  await app.open('/');
  const find = searchWindow(screen);
  await openSearch(screen);
  await find.getByRole('button', 'ابحث بصورة').setInputFiles(PHOTO);
  await find.getByRole('button', 'حدّد القطعة في الصورة').tap();
  await expect(browser).toHaveURL('/visual-search');
  const mark = screen.getByRole('dialog', 'ضع الإطار حول القطعة التي تريدها');
  await expect(browser.locator('.mark-frame')).toBeVisible({ timeout: 10_000 });
  await expect(find).toHaveCount(0);
  await mark.getByRole('button', 'إلغاء').tap();
  await expect(screen.getByRole('main').getByRole('heading', 'لم نجد منتجاً يشبه صورتك')).toBeVisible();
  // The photo was sent once, by the window.
  expect(await sent(browser)).toHaveLength(1);
});
