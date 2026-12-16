import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { next, pickProduct, requestLine, stepHeading } from './support/customOrderForm.ts';

// «توليداتي السابقة» (#231): the scene editor shows the customer's last 3 saved generations,
// read from the backend. Generations run through the real backend route and the e2e stack's
// scene-service stand-in (scripts/e2e-stack.js), which holds a "[slow]" prompt's answer
// (SLOW_SCENE_MS) long enough to leave the editor mid-generation.
// Earlier tests generate as the same customer, so each test checks its own generations by
// their image paths rather than counting the strip from zero.

const REFERENCE_IMAGE = 'tests/fixtures/reference.png';
// A′ (#255): each ledger entry is a button named after its prompt, and the scene on show is
// marked «معروض الآن» (aria-pressed).
const RESTORE = /^إعادة فتح المشهد: /;
const LEDGER_ENTRY = 'section[aria-label="سجل التوليدات"] li button';

type Generation = { id: number; path: string; prompt: string };
type SavedEdit = { id: number; image_url: string; prompt: string };

const stamp = () => String(Date.now());

/** The `src` paths of the images a selector matches, in order. */
function imagePaths(browser: Browser, selector: string) {
  return browser.evaluate((css: string) => Array.from(
    document.querySelectorAll(css),
    (image) => new URL(image.getAttribute('src') ?? '', window.location.href).pathname,
  ), selector);
}

/** The ledger's pictures, in order, as same-origin paths. */
const stripImagePaths = (browser: Browser) => imagePaths(browser, `${LEDGER_ENTRY} img`);

/** The ledger entry marked as on show, as its picture's path, or null. */
const currentEntryPath = async (browser: Browser) => (await imagePaths(browser, `${LEDGER_ENTRY}[aria-pressed="true"] img`))[0] ?? null;

const resultImagePath = async (browser: Browser) => (await imagePaths(browser, 'img[alt="المشهد المُولَّد"]'))[0] ?? null;

/** Reloads the editor, as the customer refreshing the page. */
async function reloadEditor(app: App, screen: Screen) {
  await app.open('/scene-editor');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible({ timeout: 10_000 });
  return main;
}

async function openEditorFromHeader(screen: Screen) {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();
  return main;
}

async function generate(screen: Screen, browser: Browser, prompt: string): Promise<Generation> {
  const main = screen.getByRole('main');
  await main.getByLabel('وصف المشهد').fill(prompt);
  // The editor makes the customer wait between generations; the button keeps another label meanwhile.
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
  let saved: SavedEdit | undefined;
  await expect.poll(async () => {
    const edits = await browser.evaluate(async () => {
      const response = await fetch('/api/customers/scene/customer-edits', { headers: { Accept: 'application/json' } });
      return response.ok ? (await response.json()).edits : [];
    }) as SavedEdit[];
    saved = edits[0];
    return saved?.prompt;
  }, { timeout: 20_000, interval: 500 }).toBe(prompt);

  // Coming back, the ready image is the first of my previous generations.
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible();
  main = await openEditorFromHeader(screen);
  await expect.poll(async () => (await stripImagePaths(browser))[0], { timeout: 10_000 })
    .toBe(new URL(saved!.image_url).pathname);
  const region = main.getByRole('region', 'سجل التوليدات');
  await expect(region.getByRole('heading', 'توليداتي السابقة')).toBeVisible();

  await main.getByRole('button', RESTORE).first().tap();
  await expect.poll(() => resultImagePath(browser)).toBe(new URL(saved!.image_url).pathname);
  await expect.poll(() => currentEntryPath(browser)).toBe(new URL(saved!.image_url).pathname);
  await expect(region.getByText('معروض الآن')).toBeVisible();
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

  main = await reloadEditor(app, screen);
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

  main = await reloadEditor(app, screen);
  await expect.poll(async () => (await stripImagePaths(browser)).slice(0, 2), { timeout: 10_000 })
    .toEqual([newer.path, older.path]);
  await main.getByRole('button', RESTORE).nth(1).tap();
  await expect.poll(() => resultImagePath(browser)).toBe(older.path);
  await expect.poll(() => currentEntryPath(browser)).toBe(older.path);

  // The keepalive mark outlives the page change, so the backend answer is read through the route.
  const marks: { path: string; status: number; body: unknown }[] = [];
  await browser.route(/\/api\/customers\/scene\/customer-edit\/\d+\/used-in-order$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    marks.push({ path: new URL(route.request.url).pathname, status: response.status, body });
    await route.fulfill({ status: response.status, json: body });
  });
  await main.getByRole('button', 'استخدم في طلب مخصص').tap();
  await expect.poll(() => marks.length).toBe(1);
  expect(marks[0]).toEqual({
    path: `/api/customers/scene/customer-edit/${older.id}/used-in-order`,
    status: 200,
    body: { ok: true },
  });

  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible();
  // #258: the stepped form opens on its product step. Line 1's description is the chosen
  // generation's own prompt, not the editor's empty field; its photo waits on the next step.
  await expect(stepHeading(main, 'المنتج')).toBeVisible({ timeout: 10_000 });
  await expect(requestLine(main, 1).getByLabel('صِف ما تحتاجه')).toHaveValue(older.prompt);
  await pickProduct(screen, main, 1, 'أخرى');
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText('تم استخدام الصورة من محرر المشاهد')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(`تم اختيار: ${older.path.split('/').pop()}`)).toBeVisible();
});
