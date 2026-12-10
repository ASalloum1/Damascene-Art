import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';

// «توليداتي السابقة» (#231): the scene editor shows the customer's last 3 saved generations,
// read from the backend. Generations run through the real backend route and the e2e stack's
// scene-service stand-in (scripts/e2e-stack.js), which answers a "[slow]" prompt after 3 s.
// Earlier tests generate as the same customer, so each test checks its own generations by
// their image paths rather than counting the strip from zero.

const REFERENCE_IMAGE = 'tests/fixtures/reference.png';
const RESTORE = 'استعادة هذه النتيجة';

type Generation = { id: number; path: string; prompt: string };

const stamp = () => String(Date.now());

/** The strip's thumbnails, in order, as same-origin paths. */
function stripImagePaths(browser: Browser) {
  return browser.evaluate((label: string) => Array.from(
    document.querySelectorAll(`button[aria-label="${label}"] img`),
    (image) => new URL(image.getAttribute('src') ?? '', window.location.href).pathname,
  ), RESTORE);
}

function resultImagePath(browser: Browser) {
  return browser.evaluate(() => {
    const image = document.querySelector('img[alt="المشهد المُولَّد"]');
    return image ? new URL(image.getAttribute('src') ?? '', window.location.href).pathname : null;
  });
}

async function openEditorFromHeader(screen: Screen) {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();
  return main;
}

async function generate(screen: Screen, browser: Browser, prompt: string): Promise<Generation> {
  const main = screen.getByRole('main');
  await main.getByLabel('وصف المشهد').fill(prompt);
  // The editor waits 5 s between generations; the button keeps another label meanwhile.
  const button = main.getByRole('button', 'توليد المشهد');
  await expect(button).toBeEnabled({ timeout: 10_000 });
  const [response] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/scene\/customer-edit$/),
    button.tap(),
  ]);
  expect(response.status).toBe(200);
  const scene = await response.json() as { id: number; image_url: string };
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });
  return { id: scene.id, path: new URL(scene.image_url).pathname, prompt };
}

test('a scene that finishes after the customer left the editor shows in my previous generations', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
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

  await app.open('/');
  let main = await openEditorFromHeader(screen);
  await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  await main.getByLabel('وصف المشهد').fill(prompt);
  await main.getByRole('button', 'توليد المشهد').tap();
  await expect.poll(() => browser.evaluate('window.__sceneGenerationsSent')).toBe(1);

  // Leave while the stand-in still holds the generation: the page aborts its request.
  await main.getByRole('button', 'العودة').tap();
  await expect(main.getByRole('heading', 'محرّر المشهد')).toHaveCount(0);

  // The backend finishes the paid generation without the page and saves it.
  let saved: { id: number; image_url: string; prompt: string } | undefined;
  await expect.poll(async () => {
    const edits = await browser.evaluate(async () => {
      const response = await fetch('/api/customers/scene/customer-edits', { headers: { Accept: 'application/json' } });
      return response.ok ? (await response.json()).edits : [];
    }) as { id: number; image_url: string; prompt: string }[];
    saved = edits[0];
    return saved?.prompt;
  }, { timeout: 20_000, interval: 500 }).toBe(prompt);

  // Coming back, the ready image is the first of my previous generations.
  await expect(header.getByRole('button', 'حسابي')).toBeVisible();
  main = await openEditorFromHeader(screen);
  await expect.poll(async () => (await stripImagePaths(browser))[0], { timeout: 10_000 })
    .toBe(new URL(saved!.image_url).pathname);
  const region = main.getByRole('region', 'سجل التوليدات');
  await expect(region.getByRole('heading', 'توليداتي السابقة')).toBeVisible();

  await main.getByRole('button', RESTORE).first().tap();
  await expect.poll(() => resultImagePath(browser)).toBe(new URL(saved!.image_url).pathname);
});

test('my previous generations keep the last 3 after a reload, and a fourth pushes out the oldest', { session: 'customer' }, async ({ app, browser, screen }) => {
  const run = stamp();
  await app.open('/');
  let main = await openEditorFromHeader(screen);
  await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  const scenes: Generation[] = [];
  for (const n of [1, 2, 3]) scenes.push(await generate(screen, browser, `مشهد محفوظ ${n} ${run}`));
  await expect.poll(() => stripImagePaths(browser), { timeout: 10_000 })
    .toEqual([scenes[2].path, scenes[1].path, scenes[0].path]);

  await app.open('/scene-editor');
  main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => stripImagePaths(browser), { timeout: 10_000 })
    .toEqual([scenes[2].path, scenes[1].path, scenes[0].path]);
  await expect(main.getByRole('region', 'سجل التوليدات').getByRole('heading', 'توليداتي السابقة')).toBeVisible();

  await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  scenes.push(await generate(screen, browser, `مشهد محفوظ 4 ${run}`));
  await expect.poll(() => stripImagePaths(browser), { timeout: 10_000 })
    .toEqual([scenes[3].path, scenes[2].path, scenes[1].path]);
});

test('a previous generation chosen after a reload continues to a custom order and is marked used', { session: 'customer' }, async ({ app, browser, screen }) => {
  const run = stamp();
  await app.open('/');
  let main = await openEditorFromHeader(screen);
  await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  const older = await generate(screen, browser, `مشهد أقدم للطلب الخاص ${run}`);
  const newer = await generate(screen, browser, `مشهد أحدث ${run}`);

  await app.open('/scene-editor');
  main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await stripImagePaths(browser)).slice(0, 2), { timeout: 10_000 })
    .toEqual([newer.path, older.path]);
  await main.getByRole('button', RESTORE).nth(1).tap();
  await expect.poll(() => resultImagePath(browser)).toBe(older.path);

  // The keepalive mark outlives the page change, so the backend answer is read through the route.
  const marks: { path: string; status: number; body: unknown }[] = [];
  await browser.route(/\/api\/customers\/scene\/customer-edit\/\d+\/used-in-order$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    marks.push({ path: new URL(route.request.url).pathname, status: response.status, body });
    await route.fulfill({ status: response.status, json: body });
  });
  await main.getByRole('button', 'استخدم للطلب الخاص').tap();
  await expect.poll(() => marks.length).toBe(1);
  expect(marks[0]).toEqual({
    path: `/api/customers/scene/customer-edit/${older.id}/used-in-order`,
    status: 200,
    body: { ok: true },
  });

  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible();
  await expect(main.getByText('تم استخدام الصورة من محرر المشاهد')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', `تم اختيار: ${older.path.split('/').pop()}`)).toBeVisible();
  // The description is the chosen generation's own prompt, not the editor's empty field.
  await expect(main.getByLabel('وصف القطعة المطلوبة')).toHaveValue(older.prompt);
});
