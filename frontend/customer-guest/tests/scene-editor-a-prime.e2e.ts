import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';

// Prototype #252 round 7: the owner chose A′ and asked for four changes.
// 1. «وصف المشهد» is the assistant's composer: its rounded well, with the button inside it.
// 2. The download button on the result reads in light and dark.
// 3. The controls card and the preview are one height, and the preview keeps its size in every state.
// 4. «توليداتي السابقة» is D's ledger, full width under both cards.
// Generations go to the E2E stack's scene stand-in (scripts/e2e-stack.js); no model is called.

const URL_A = '/scene-editor?variant=A';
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

  await openA(browser, app, 'light', 1440, 900, `${URL_A}&state=loading`);
  // The preview's own status, not the page's lazy-load fallback.
  await expect(main.getByRole('region', 'المعاينة').getByRole('status')).toBeVisible({ timeout: 10_000 });
  const loading = await layout(browser);
  expect(loading.panel?.height).toBe(empty.panel?.height);
  expect(loading.controls?.height).toBe(loading.panel?.height);

  // Stacked on a phone: no equal heights, but the preview does not jump between states.
  await openA(browser, app, 'dark', 390, 844);
  await expect(main.getByLabel('وصف المشهد')).toBeVisible({ timeout: 10_000 });
  const phoneEmpty = await layout(browser);
  await openA(browser, app, 'dark', 390, 844, `${URL_A}&state=loading`);
  await expect(main.getByRole('region', 'المعاينة').getByRole('status')).toBeVisible({ timeout: 10_000 });
  const phoneLoading = await layout(browser);
  expect(phoneLoading.panel?.height).toBe(phoneEmpty.panel?.height);
});

test('A′: a result keeps the preview size, its download button reads in light and dark, and history is D’s ledger under both cards', { session: 'customer' }, async ({ app, browser, screen }) => {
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

  // «توليداتي السابقة»: D's ledger, full width under both cards, the scene on show marked.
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

  // The switcher's appearance toggle changes the theme without a reload, so the result stays.
  await screen.getByRole('button', 'Dark appearance').tap();
  await expect(screen.getByRole('button', 'Light appearance')).toBeVisible();
  await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));
  await expect.poll(async () => { const c = await colours(); return contrast(c.fg, c.bg); }, { timeout: 3_000 }).toBeGreaterThanOrEqual(4.5);
  await expect(download).toHaveAttribute('title', 'تنزيل');
});
