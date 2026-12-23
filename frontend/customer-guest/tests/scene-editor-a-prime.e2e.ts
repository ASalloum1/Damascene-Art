import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';

// #255: the scene editor A′ the owner approved on #252 (prototype c0410f6c, round 7).
// 1. «وصف المشهد» is the assistant's composer: its rounded well, with the button inside it.
// 2. The download button on the result reads in light and dark.
// 3. The controls card and the preview are one height, and the preview keeps its size in every state.
// 4. «توليداتي السابقة» is the shared ledger, full width under both cards.
// Generations go to the E2E stack's scene stand-in (scripts/e2e-stack.js); no model is called.
// A prompt with "[slow]" makes the stand-in wait 3 s, which holds the generating state.

const URL_A = '/scene-editor';
const REFERENCE_IMAGE = 'tests/fixtures/reference.png';

/** Contrast ratio (WCAG) between two computed `rgb(...)` colours. */
function contrast(a: string, b: string) {
  const lum = (css: string) => {
    const [r, g, bl] = (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Heights and edges of the two top cards, the preview panel and the history section. */
function layout(browser: Browser) {
  return browser.evaluate(() => {
    const box = (el: Element | null | undefined) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top + window.scrollY), bottom: Math.round(r.bottom + window.scrollY), height: Math.round(r.height), width: Math.round(r.width) };
    };
    const controls = document.querySelector('section[aria-label="إعدادات التوليد"]');
    const preview = document.querySelector('section[aria-label="المعاينة"]');
    const history = document.querySelector('section[aria-label="سجل التوليدات"]');
    return {
      controls: box(controls),
      panel: box(preview?.firstElementChild),
      history: box(history),
      work: box(controls?.parentElement),
    };
  });
}

async function openA(browser: Browser, app: { open: (url: string) => Promise<unknown> }, theme: 'light' | 'dark', width = 1440, height = 900, url = URL_A) {
  await browser.setViewport({ width, height });
  await browser.evaluate((value: string) => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'ar');
    localStorage.setItem('damascene.auth.customer.theme.v1', value);
    sessionStorage.clear();
  }, theme);
  await app.open(url);
}

/** Picks the reference photo and starts a generation the stand-in holds for 3 s. */
async function startSlowGeneration(screen: Screen) {
  const main = screen.getByRole('main');
  await main.getByRole('button', /^اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  await main.getByLabel('وصف المشهد').fill(`[slow] ضع المنتج على رف ${Date.now()}`);
  const generate = main.getByRole('button', 'توليد المشهد');
  await expect(generate).toBeEnabled({ timeout: 10_000 });
  await generate.tap();
}

test('A′: the scene description is the assistant composer, grows with the text and shrinks back', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await openA(browser, app, 'light');
  const main = screen.getByRole('main');
  const field = main.getByLabel('وصف المشهد');
  await expect(field).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'توليد المشهد')).toHaveAttribute('title', 'توليد المشهد');

  const shape = () => browser.evaluate(() => {
    const textarea = document.getElementById('scene-prompt') as HTMLTextAreaElement;
    const wrap = textarea.parentElement as HTMLElement;
    const button = wrap.querySelector('button') as HTMLElement;
    const w = wrap.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    return {
      wrapClass: wrap.className,
      buttonClass: button.className,
      inside: b.left >= w.left && b.right <= w.right && b.top >= w.top && b.bottom <= w.bottom,
      button: [Math.round(b.width), Math.round(b.height)],
      resize: getComputedStyle(textarea).resize,
      height: Math.round(textarea.getBoundingClientRect().height),
      bottomGap: Math.round(w.bottom - b.bottom),
    };
  });

  const one = await shape();
  // The same rules as the assistant's composer (components/chatbot/ChatbotComposer.module.css).
  expect(one.wrapClass).toMatch(/fieldWrap/);
  expect(one.buttonClass).toMatch(/sendBtn/);
  expect(one.inside).toBe(true);
  expect(one.button).toEqual([40, 40]);
  expect(one.resize).toBe('none');

  await field.fill('ضع المنتج على رف خشبي قرب نافذة. '.repeat(14));
  const long = await shape();
  expect(long.height).toBeGreaterThan(one.height + 60);
  expect(long.bottomGap).toBe(one.bottomGap);

  await field.fill('');
  expect((await shape()).height).toBe(one.height);

  // The placeholder is only the example, with no «مثلاً:» / "For example:" before it.
  await expect(field).toHaveAttribute('placeholder', 'ضع المنتج على طاولة رخامية مع إضاءة الصباح');
  await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
  await app.open(URL_A);
  await expect(main.getByLabel('Scene description')).toHaveAttribute('placeholder', 'Put the product on a marble table in morning light', { timeout: 10_000 });
});

test('A′: the preview keeps one size in every state and the controls card matches it', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await openA(browser, app, 'light');
  const main = screen.getByRole('main');
  await expect(main.getByLabel('وصف المشهد')).toBeVisible({ timeout: 10_000 });
  const empty = await layout(browser);
  // The owner's size at 1440: 660 × 505.
  expect(empty.panel?.width).toBe(660);
  expect(Math.abs((empty.panel?.height ?? 0) - 505)).toBeLessThanOrEqual(2);
  expect(empty.controls?.height).toBe(empty.panel?.height);
  // The photo box takes the height the card has left, so the card ends right under its last field.
  const card = await browser.evaluate(() => {
    const controls = document.querySelector('section[aria-label="إعدادات التوليد"]')!;
    const catalog = [...controls.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'اختيار من الكتالوج')!;
    return {
      emptyEnd: Math.round(controls.getBoundingClientRect().bottom - controls.lastElementChild!.getBoundingClientRect().bottom),
      photoBox: Math.round(controls.querySelector('button')!.getBoundingClientRect().height),
      catalog: Math.round(catalog.getBoundingClientRect().height),
    };
  });
  expect(card.emptyEnd).toBeLessThanOrEqual(24);
  expect(card.photoBox).toBeGreaterThan(240);
  expect(card.catalog).toBeLessThanOrEqual(60);

  await startSlowGeneration(screen);
  // The preview's own status, not the page's lazy-load fallback.
  await expect(main.getByRole('region', 'المعاينة').getByRole('status')).toBeVisible({ timeout: 10_000 });
  const loading = await layout(browser);
  expect(loading.panel?.height).toBe(empty.panel?.height);
  expect(loading.controls?.height).toBe(loading.panel?.height);
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 30_000 });

  // Stacked on a phone: no equal heights, but the preview does not jump between states.
  await openA(browser, app, 'dark', 390, 844);
  await expect(main.getByLabel('وصف المشهد')).toBeVisible({ timeout: 10_000 });
  const phoneEmpty = await layout(browser);
  await startSlowGeneration(screen);
  await expect(main.getByRole('region', 'المعاينة').getByRole('status')).toBeVisible({ timeout: 10_000 });
  const phoneLoading = await layout(browser);
  expect(phoneLoading.panel?.height).toBe(phoneEmpty.panel?.height);
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 30_000 });
});

test('A′: a result keeps the preview size, its download button reads in light and dark, and history is the ledger under both cards', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await openA(browser, app, 'light');
  const main = screen.getByRole('main');
  await expect(main.getByLabel('وصف المشهد')).toBeVisible({ timeout: 10_000 });
  const before = await layout(browser);

  await main.getByRole('button', /^اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  await main.getByLabel('وصف المشهد').fill(`ضع المنتج في ركن مجلس دمشقي ${Date.now()}`);
  const generate = main.getByRole('button', 'توليد المشهد');
  await expect(generate).toBeEnabled({ timeout: 10_000 });
  await generate.tap();
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 30_000 });

  const result = await layout(browser);
  expect(result.panel?.height).toBe(before.panel?.height);
  expect(result.controls?.height).toBe(result.panel?.height);

  // «توليداتي السابقة»: the ledger, full width under both cards, the scene on show marked.
  const history = main.getByRole('region', 'سجل التوليدات');
  await expect(history.getByText('معروض الآن')).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => document.querySelectorAll('section[aria-label="سجل التوليدات"] button[aria-pressed="true"]').length)).toBe(1);
  expect(result.history?.top ?? 0).toBeGreaterThan(Math.max(result.controls?.bottom ?? 0, result.panel?.bottom ?? 0));
  expect(result.history?.width).toBe(result.work?.width);

  const download = main.getByRole('button', 'تنزيل');
  const colours = () => browser.evaluate(() => {
    const button = document.querySelector('button[aria-label="تنزيل"]') as HTMLElement;
    const style = getComputedStyle(button);
    return { fg: style.color, bg: style.backgroundColor };
  });
  // Polled: the button transitions its colours, so a reading right after a change is mid-way.
  await expect.poll(async () => { const c = await colours(); return contrast(c.fg, c.bg); }, { timeout: 3_000 }).toBeGreaterThanOrEqual(4.5);

  // Dark: the scene comes back from «توليداتي السابقة» after the reload.
  await openA(browser, app, 'dark');
  await expect(history.getByRole('button', /^إعادة فتح المشهد: ضع المنتج في ركن مجلس دمشقي/)).toBeVisible({ timeout: 10_000 });
  await history.getByRole('button', /^إعادة فتح المشهد: ضع المنتج في ركن مجلس دمشقي/).tap();
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });
  await expect(history.getByText('معروض الآن')).toBeVisible();
  await expect.poll(async () => { const c = await colours(); return contrast(c.fg, c.bg); }, { timeout: 3_000 }).toBeGreaterThanOrEqual(4.5);
  await expect(download).toHaveAttribute('title', 'تنزيل');
});

// #255 review (difference 1): a generated scene that is not 4:3 stays whole inside the fixed
// preview, and «تنزيل» and «استخدم في طلب مخصص» sit on the picture itself, not across a band.
// Portrait 9:16 and landscape 16:9, the usual non-4:3 shapes of a generated picture.
const SHAPES = [
  { name: 'tall', width: 576, height: 1024 },
  { name: 'wide', width: 1024, height: 576 },
] as const;

/** The drawn scene, its frame, and the two buttons of the result. */
function resultBoxes(browser: Browser) {
  return browser.evaluate(() => {
    const img = document.querySelector('img[alt="المشهد المُولَّد"]') as HTMLImageElement;
    const box = img.getBoundingClientRect();
    // The picture as drawn: object-fit: contain, centred, inside the img's box.
    const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
    const width = img.naturalWidth * scale;
    const height = img.naturalHeight * scale;
    const picture = {
      left: box.left + (box.width - width) / 2,
      top: box.top + (box.height - height) / 2,
      right: box.left + (box.width + width) / 2,
      bottom: box.top + (box.height + height) / 2,
    };
    const frame = img.closest('[class*="resultImageWrap"]')!.getBoundingClientRect();
    const rect = (label: string) => {
      const r = [...document.querySelectorAll('main button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label)!.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    return {
      picture,
      frame: { left: frame.left, top: frame.top, right: frame.right, bottom: frame.bottom },
      download: rect('تنزيل'),
      use: rect('استخدم في طلب مخصص'),
    };
  });
}

for (const shape of SHAPES) {
  test(`A′: a ${shape.name} scene keeps the preview size, and its buttons lie on it or under it on a phone`, { session: 'customer' }, async ({ app, browser, screen }) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${shape.width}" height="${shape.height}"><rect width="100%" height="100%" fill="#1d6b52"/></svg>`;
    await browser.route(/\/api\/customers\/scene\/customer-edit$/, async (route) => {
      await route.fulfill({ status: 200, json: { id: 94000 + shape.width, image_url: `/test-scene-${shape.name}.svg` } });
    });
    await browser.route(new RegExp(`/test-scene-${shape.name}\\.svg$`), async (route) => {
      await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
    });

    await app.open('/');
    await openA(browser, app, 'light');
    const main = screen.getByRole('main');
    await expect(main.getByLabel('وصف المشهد')).toBeVisible({ timeout: 10_000 });
    const before = await layout(browser);

    await main.getByRole('button', /^اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
    await main.getByLabel('وصف المشهد').fill(`مشهد ${shape.name} ${Date.now()}`);
    const generate = main.getByRole('button', 'توليد المشهد');
    await expect(generate).toBeEnabled({ timeout: 10_000 });
    await generate.tap();
    await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => browser.evaluate(() => (document.querySelector('img[alt="المشهد المُولَّد"]') as HTMLImageElement | null)?.naturalWidth ?? 0)).toBe(shape.width);
    await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));

    const result = await layout(browser);
    expect(result.panel?.height).toBe(before.panel?.height);

    const boxes = await resultBoxes(browser);
    const inside = (inner: { left: number; top: number; right: number; bottom: number }, outer: typeof inner) =>
      inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5 && inner.top >= outer.top - 0.5 && inner.bottom <= outer.bottom + 0.5;
    // The whole scene is visible: nothing cropped by the frame.
    expect(inside(boxes.picture, boxes.frame)).toBe(true);
    expect(inside(boxes.download, boxes.picture)).toBe(true);
    expect(inside(boxes.use, boxes.picture)).toBe(true);

    // #179 (owner, 2026-12-23): on a phone a tall scene is narrower than its two buttons, so they
    // stand in one row under it. A wide scene keeps them on the picture.
    for (const width of [390, 320]) {
      await browser.setViewport({ width, height: 844 });
      const phone = await resultBoxes(browser);
      expect(inside(phone.picture, phone.frame)).toBe(true);
      if (shape.name === 'wide') {
        expect(inside(phone.download, phone.picture) && inside(phone.use, phone.picture)).toBe(true);
        continue;
      }
      expect(phone.download.top).toBe(phone.use.top);
      expect(phone.use.top).toBeGreaterThanOrEqual(phone.picture.bottom);
      expect(Math.min(phone.download.left, phone.use.left)).toBeGreaterThanOrEqual(0);
      expect(Math.max(phone.download.right, phone.use.right)).toBeLessThanOrEqual(width);
    }
  });
}

// #179: 24px sides left the cards narrower than the other pages' on a phone, and a message shown before
// the language is switched used to stay in the old language.
test('A′: the page keeps 16px sides on a phone, and its error follows a language switch', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(/\/api\/customers\/scene\/customer-edit$/, (route) => route.fulfill({ status: 503, json: { error_code: 'scene.unavailable' } }));
  await app.open('/');
  await openA(browser, app, 'light', 390, 844);
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'محرّر المشهد', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const card = () => browser.evaluate(() => {
    const box = document.querySelector('section[aria-label="إعدادات التوليد"]')!.getBoundingClientRect();
    return { start: Math.round(window.innerWidth - box.right), end: Math.round(box.left) };
  });
  expect(await card()).toEqual({ start: 16, end: 16 });
  await browser.setViewport({ width: 481, height: 844 });
  await expect.poll(card).toEqual({ start: 24, end: 24 });
  await browser.setViewport({ width: 390, height: 844 });

  await main.getByRole('button', /^اسحب صورة هنا أو انقر للاختيار/).setInputFiles(REFERENCE_IMAGE);
  await main.getByLabel('وصف المشهد').fill('رف خشبي');
  const generate = main.getByRole('button', 'توليد المشهد');
  await expect(generate).toBeEnabled({ timeout: 10_000 });
  await generate.tap();
  await expect(main.getByText('خدمة توليد المشاهد غير متاحة حالياً. أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('banner').getByRole('button', 'فتح القائمة').tap();
  await screen.getByRole('dialog', 'القائمة').getByRole('radio', 'English').tap();
  await screen.getByRole('dialog', 'Menu').getByRole('button', 'Close menu').tap();
  await expect(main.getByText('Scene generation is unavailable right now. Try again shortly.')).toBeVisible();
});

test('A′: a photo dropped on the photo box is picked', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await openA(browser, app, 'light');
  const main = screen.getByRole('main');
  const box = main.getByRole('button', /^اسحب صورة هنا أو انقر للاختيار/);
  await expect(box).toBeVisible({ timeout: 10_000 });

  // Synthetic DragEvents with a DataTransfer stand in for a drag from the desktop: dragover marks
  // the box, drop hands it the file. The browser's own drag-and-drop is not driven.
  const dragOver = (type: string) => browser.evaluate((eventType: string) => {
    const target = [...document.querySelectorAll('main button')].find((el) => el.textContent?.includes('اسحب صورة هنا') || el.textContent?.includes('أفلت الصورة هنا'));
    if (!target) throw new Error('photo box not found');
    const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }));
    target.dispatchEvent(new DragEvent(eventType, { bubbles: true, cancelable: true, dataTransfer: data }));
  }, type);

  await dragOver('dragover');
  // The box's name follows its text, so it is found again by the dragging label.
  await expect(main.getByRole('button', /^أفلت الصورة هنا/)).toBeVisible();
  await dragOver('drop');
  await expect(main.getByRole('img', 'الصورة المختارة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'تغيير الصورة')).toBeVisible();
  await main.getByLabel('وصف المشهد').fill('ضع المنتج في ركن مجلس دمشقي');
  await expect(main.getByRole('button', 'توليد المشهد')).toBeEnabled();
});
