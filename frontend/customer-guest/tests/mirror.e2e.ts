import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { toast } from './support/toast.ts';
import { accountButton, guestButton } from './support/header.ts';

for (const [page, label] of [['/', 'جرّب بهذه الصينية'], ['/visual-search', 'ليس عندك صورة؟ جرّب بصورة منّا']]) {
  test(`an unavailable sample photo on ${page} reports the failure without sending a search`, async ({ app, browser, screen }) => {
    let searches = 0;
    await browser.route('**/search/try-this.jpg', (route) => route.fulfill({ status: 404, body: 'missing' }));
    await browser.route('**/api/visual-search', (route) => { searches++; return route.fulfill({ json: { results: [] } }); });
    await app.open(page);
    await screen.getByRole('button', label).tap();
    await expect(toast(screen, 'حدث خطأ غير متوقع. أعد المحاولة.')).toBeVisible();
    expect(searches).toBe(0);
  });
}

type CameraPage = Window & { allow?: () => void; stopped?: boolean };
test('a late camera permission after leaving the mirror stops the stream immediately', async ({ app, browser, screen }) => {
  await app.open('/');
  await browser.evaluate(() => {
    const page = window as CameraPage;
    Object.defineProperty(navigator.permissions, 'query', { value: async () => ({ state: 'granted' }) });
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => new Promise((resolve) => {
      page.allow = () => resolve({ getTracks: () => [{ stop: () => { page.stopped = true; } }] });
    }) });
  });
  const mirror = screen.getByRole('region', 'المرآة');
  await mirror.getByRole('button', 'انظر فيها').tap();
  await expect.poll(() => browser.evaluate(() => Boolean((window as CameraPage).allow))).toBe(true);
  await mirror.getByRole('link', 'تسوّق المنتجات').tap();
  await expect(screen.getByRole('main').getByRole('heading', 'المتجر', { level: 1 })).toBeVisible();
  await browser.evaluate(() => (window as CameraPage).allow!());
  await expect.poll(() => browser.evaluate(() => Boolean((window as CameraPage).stopped))).toBe(true);
});

test('returning to products releases every photo preview made by the mirror', async ({ app, browser, screen }) => {
  await browser.route('**/api/visual-search', (route) => route.fulfill({ json: { results: [] } }));
  await app.open('/');
  await browser.evaluate(() => {
    const previews = new Set<string>(), make = URL.createObjectURL, drop = URL.revokeObjectURL;
    Object.assign(window, { previews });
    URL.createObjectURL = (file) => {
      const url = make(file);
      if (file instanceof File && file.name === 'try-this.jpg') previews.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => { previews.delete(url); drop(url); };
  });
  const count = () => browser.evaluate(() => (window as Window & { previews: Set<string> }).previews.size);
  await screen.getByRole('button', 'جرّب بهذه الصينية').tap();
  const back = screen.getByRole('button', 'ارجع إلى المنتجات');
  await expect(back).toBeVisible();
  expect(await count()).toBeGreaterThan(0);
  await back.tap();
  await expect.poll(count).toBe(0);
});

test('ending a session removes the customer’s photo from the mirror', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/visual-search', (route) => route.fulfill({ json: { results: [] } }));
  await app.open('/');
  await expect(accountButton(screen)).toBeVisible();
  await screen.getByRole('button', 'جرّب بهذه الصينية').tap();
  const back = screen.getByRole('button', 'ارجع إلى المنتجات');
  await expect(back).toBeVisible();
  await browser.route('**/api/customers/me', (route) => route.fulfill({ status: 401, json: {} }));
  await browser.evaluate(() => { window.dispatchEvent(new Event('focus')); });
  await expect(guestButton(screen)).toBeVisible();
  await expect(back).toHaveCount(0);
});

test('the pictures of the mirror are asked for before the script, and without a graphics card the still mirror comes at once', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 860 });
  // The browser of the tests draws WebGL in software, one picture in a quarter of a second.
  await browser.addInitScript(() => {
    const seen = window as unknown as { zzMoving: boolean };
    seen.zzMoving = false;
    new MutationObserver(() => { if (document.querySelector('canvas[data-drawn]')) seen.zzMoving = true; }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-drawn'] });
  });
  await app.open('/');
  await expect(screen.getByRole('img', /مرآة يد مطعّمة بالصدف/)).toBeVisible();
  await expect.poll(() => browser.evaluate(() => {
    const frame = document.querySelector<HTMLImageElement>('.mirror-still-frame');
    return Boolean(frame?.complete && frame.naturalWidth);
  })).toBe(true);
  const { moving, asked } = await browser.evaluate(() => ({
    moving: (window as unknown as { zzMoving: boolean }).zzMoving,
    asked: Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')).map((link) => new URL(link.href).pathname),
  }));
  expect(moving, 'the moving mirror was tried first, and it holds up the whole page').toBe(false);
  expect(asked).toEqual(['/mirror/mirror.webp', '/mirror/mirror-data.webp', '/mirror/mirror-shadow.webp']);
});
