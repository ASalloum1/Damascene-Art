import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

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
