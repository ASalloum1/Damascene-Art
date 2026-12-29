import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { goTo } from './support/header.ts';
import { escaped } from './support/regexp.mjs';
import { addPlacePhoto, expectSceneInOrder, LAST_ONES, madePicture, makeButton, orderLink, picturePaths, prepareScene, shownPath, whereField } from './support/scene.ts';

// «الصور التي صنعتها» (#231): the page «المنتج في غرفتك» shows the customer's last 3 pictures, read from
// the backend. Pictures run through the real backend route and the e2e stack's scene-service stand-in
// (scripts/e2e-stack.js), which holds a "[slow]" prompt's answer (SLOW_SCENE_MS) long enough to leave
// the page while it is made.
// Earlier tests make pictures as the same customer, so each test checks its own by their image paths
// rather than counting the list from zero.

type Made = { id: number; path: string; prompt: string };
type SavedEdit = { id: number; image_url: string; prompt: string };

const stamp = () => String(Date.now());

/** The last pictures, in order, as same-origin paths. */
const lastPaths = (browser: Browser) => picturePaths(browser, `${LAST_ONES} img`);
/** Those of them that are marked as on show. */
const markedPaths = (browser: Browser) => picturePaths(browser, `${LAST_ONES}[aria-pressed="true"] img`);

async function make(screen: Screen, browser: Browser, prompt: string): Promise<Made> {
  await whereField(screen).fill(prompt);
  // The page makes the customer wait between two pictures.
  await expect(makeButton(screen)).toBeEnabled({ timeout: 10_000 });
  const [response] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/scene\/customer-edit$/),
    makeButton(screen).tap(),
  ]);
  expect(response.status).toBe(200);
  const scene = await response.json() as { id: number; image_url: string };
  await expect(madePicture(screen, prompt)).toBeVisible({ timeout: 10_000 });
  return { id: scene.id, path: new URL(scene.image_url).pathname, prompt };
}

test('a picture that is finished after the customer left the page is there when they come back', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const prompt = `[slow] مشهد اكتمل بعد المغادرة ${stamp()}`;
  await browser.addInitScript(`(() => {
    window.__sceneGenerationsSent = 0;
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (new URL(rawUrl, window.location.href).pathname === '/api/customers/scene/customer-edit' && method === 'POST') {
        window.__sceneGenerationsSent += 1;
      }
      return originalFetch(input, init);
    };
  })();`);

  await Promise.all([browser.waitForResponse(/\/api\/customers\/scene\/customer-edits$/), app.open('/scene-editor')]);
  await prepareScene(screen, prompt);
  await makeButton(screen).tap();
  await expect.poll(() => browser.evaluate('window.__sceneGenerationsSent')).toBe(1);

  // Leave while the stand-in still holds the picture: the page aborts its request.
  await goTo(screen, 'المتجر');
  await expect(main.getByRole('heading', 'المتجر', { level: 1 })).toBeVisible();
  await expect(whereField(screen)).toHaveCount(0);

  // The backend finishes the paid picture without the page and saves it.
  let saved: SavedEdit | undefined;
  await expect.poll(async () => {
    const edits = await browser.evaluate(async () => {
      const response = await fetch('/api/customers/scene/customer-edits', { headers: { Accept: 'application/json' } });
      return response.ok ? (await response.json()).edits : [];
    }) as SavedEdit[];
    saved = edits[0];
    return saved?.prompt;
  }, { timeout: 20_000, interval: 500 }).toBe(prompt);
  const path = new URL(saved!.image_url).pathname;

  // Coming back, it opens by itself, and it is the first of my pictures.
  await goTo(screen, 'المنتج في غرفتك');
  await expect(madePicture(screen, prompt)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'صورتك').getByRole('status')).toHaveText('صورتك جاهزة.');
  expect(await shownPath(browser)).toBe(path);
  await expect.poll(async () => (await lastPaths(browser))[0], { timeout: 10_000 }).toBe(path);
  const region = main.getByRole('region', 'الصور التي صنعتها');
  await expect(region.getByRole('heading', 'الصور التي صنعتها')).toBeVisible();
  expect(await markedPaths(browser)).toEqual([path]);
  await expect(region.getByText('معروض الآن')).toBeVisible();
  // It was made once: coming back did not ask for a second one.
  expect(await browser.evaluate('window.__sceneGenerationsSent')).toBe(1);
});

// A phone that locks its screen drops the connection. The picture is paid for all the same, and a second press would pay again.
test('a picture whose connection was lost comes by itself, and is asked for once', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const prompt = `مشهد انقطع اتصاله ${stamp()}`;
  // The server gets the request and makes the picture; only its answer never reaches the page.
  await browser.addInitScript(`(() => {
    window.__sceneAsked = 0;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
      const answer = await originalFetch(input, init);
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(rawUrl, window.location.href).pathname;
      if (window.__sceneAsked && path === '/api/customers/scene/customer-edits') {
        // Two newer pictures from another tab, one with a different prompt and one of a different product.
        const body = await answer.json();
        const [made] = body.edits;
        body.edits = [{ ...made, id: made.id + 2, prompt: 'مكان آخر' },
          { ...made, id: made.id + 1, product_id: made.product_id + 1, image_url: '/other.jpg' }, made];
        return Response.json(body);
      }
      if (path !== '/api/customers/scene/customer-edit') return answer;
      window.__sceneAsked += 1;
      throw new TypeError('Failed to fetch');
    };
  })();`);
  await Promise.all([browser.waitForResponse(/\/api\/customers\/scene\/customer-edits$/), app.open('/scene-editor')]);
  await prepareScene(screen, prompt);
  await makeButton(screen).tap();

  await expect(main.getByRole('alert')).toHaveText('انقطع الاتصال. إن وصلنا طلبك فستظهر الصورة هنا خلال دقيقة، وإن لم تظهر فأعد المحاولة.', { timeout: 10_000 });
  await expect(madePicture(screen, prompt)).toBeVisible({ timeout: 15_000 });
  expect(await shownPath(browser)).not.toBe('/other.jpg');
  expect(await markedPaths(browser)).toEqual([await shownPath(browser)]);
  await expect(main.getByRole('region', 'صورتك').getByRole('status')).toHaveText('صورتك جاهزة.');
  await expect(main.getByRole('alert')).toHaveCount(0);
  expect(await browser.evaluate('window.__sceneAsked')).toBe(1);
});

test('my pictures keep the last 3 after a reload, and a fourth pushes out the oldest', { session: 'customer' }, async ({ app, browser, screen }) => {
  const run = stamp();
  await app.open('/scene-editor');
  await prepareScene(screen, run);
  const scenes: Made[] = [];
  for (const n of [1, 2, 3]) scenes.push(await make(screen, browser, `مشهد محفوظ ${n} ${run}`));
  await expect.poll(() => lastPaths(browser), { timeout: 10_000 })
    .toEqual([scenes[2].path, scenes[1].path, scenes[0].path]);

  await app.open('/scene-editor');
  await expect(whereField(screen)).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => lastPaths(browser), { timeout: 10_000 })
    .toEqual([scenes[2].path, scenes[1].path, scenes[0].path]);
  await expect(screen.getByRole('main').getByRole('region', 'الصور التي صنعتها').getByRole('heading', 'الصور التي صنعتها')).toBeVisible();

  // The reload took only the photo of the place.
  await addPlacePhoto(screen);
  scenes.push(await make(screen, browser, `مشهد محفوظ 4 ${run}`));
  await expect.poll(() => lastPaths(browser), { timeout: 10_000 })
    .toEqual([scenes[3].path, scenes[2].path, scenes[1].path]);
});

test('an earlier picture chosen after a reload continues to a custom order and is marked used', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const run = stamp();
  await app.open('/scene-editor');
  await prepareScene(screen, run);
  const older = await make(screen, browser, `مشهد أقدم للطلب الخاص ${run}`);
  const newer = await make(screen, browser, `مشهد أحدث ${run}`);

  await app.open('/scene-editor');
  await expect.poll(async () => (await lastPaths(browser)).slice(0, 2), { timeout: 10_000 })
    .toEqual([newer.path, older.path]);
  await main.getByRole('button', `أظهر الصورة: ${older.prompt}`).tap();
  await expect(madePicture(screen, older.prompt)).toBeVisible();
  expect(await shownPath(browser)).toBe(older.path);
  expect(await markedPaths(browser)).toEqual([older.path]);

  // The keepalive mark outlives the page change, so the backend answer is read through the route.
  const marks: { path: string; status: number; body: unknown }[] = [];
  await browser.route(/\/api\/customers\/scene\/customer-edit\/\d+\/used-in-order$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    marks.push({ path: new URL(route.request.url).pathname, status: response.status, body });
    await route.fulfill({ status: response.status, json: body });
  });
  // Both pictures are the stand-in's, so the one the order takes is known by its address.
  const taken: string[] = [];
  await browser.route(new RegExp(`(${escaped(older.path)}|${escaped(newer.path)})(\\?|$)`), async (route) => {
    taken.push(new URL(route.request.url).pathname);
    await route.continue();
  });
  await orderLink(screen).tap();
  await expect.poll(() => marks.length).toBe(1);
  expect(marks[0]).toEqual({
    path: `/api/customers/scene/customer-edit/${older.id}/used-in-order`,
    status: 200,
    body: { ok: true },
  });

  // The product is the picture's own: since the reload none is chosen on the page.
  await expectSceneInOrder(screen);
  // React's strict mode of the dev server may ask twice.
  expect([...new Set(taken)]).toEqual([older.path]);
});
