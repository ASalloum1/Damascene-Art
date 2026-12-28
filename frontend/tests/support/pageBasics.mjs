/**
 * What every staff page gets from the app's own files (#179): the font and the tab icon come from our
 * server, and the hint of an empty field starts on the page's side while typed text sets its own.
 */
export async function checkPageBasics({ app, browser, screen, expect }, path) {
  await app.open(path);
  const field = 'main input[dir="auto"][placeholder]';
  await expect(browser.locator(field).first()).toBeVisible({ timeout: 15_000 });
  const loaded = await browser.evaluate(async () => {
    await document.fonts.ready;
    const icon = await fetch(document.querySelector('link[rel="icon"]').href);
    return {
      otherHosts: performance.getEntriesByType('resource').map((entry) => new URL(entry.name).hostname).filter((host) => host !== location.hostname),
      font: [...document.fonts].some((face) => face.family.includes('IBM Plex Sans Arabic') && face.status === 'loaded'),
      icon: icon.headers.get('content-type'),
    };
  });
  expect(loaded).toEqual({ otherHosts: [], font: true, icon: 'image/png' });

  const direction = () => browser.evaluate((selector) => getComputedStyle(document.querySelector(selector)).direction, field);
  const input = browser.locator(field).first();
  expect(await direction()).toBe('rtl');
  await input.fill('Mirror');
  expect(await direction()).toBe('ltr');
  await input.fill('مرآة');
  expect(await direction()).toBe('rtl');
}
