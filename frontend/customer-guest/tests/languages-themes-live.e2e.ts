import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #201, ADR 0027: a judgment a locator cannot state. CI has no model, so it skips live-model tests.
test('the English dark home page keeps its navy and gold look and reads easily', {
  tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/faq');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'en');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'dark');
  });
  await app.open('/');
  const heading = screen.getByRole('main').getByRole('heading', 'Selected products', { exact: true });
  await expect(heading).toBeVisible();
  // The heading stands there while its cards still load.
  await expect.poll(() => browser.evaluate(() => document.querySelectorAll('main [aria-busy="true"]').length)).toBe(0);
  // Below the sticky header, so the heading and its cards are in one screenshot.
  await browser.evaluate(() => {
    [...document.querySelectorAll('main h2')].find((title) => title.textContent?.trim() === 'Selected products')
      ?.scrollIntoView({ block: 'start', behavior: 'instant' });
    window.scrollBy({ top: -160, behavior: 'instant' });
  });
  // Some seeded pictures have the product's name drawn in them, cut off by the frame, and the model reads it
  // as the card's own name. The question is about the page's colours, so every card shows the first, plain picture.
  await browser.evaluate(async () => {
    const title = [...document.querySelectorAll('main h2')].find((h2) => h2.textContent?.trim() === 'Selected products');
    const pictures = [...(title?.closest('section')?.querySelectorAll('img') ?? [])];
    if (pictures.length < 2) throw new Error(`expected the cards' pictures, found ${pictures.length}`);
    pictures.forEach((picture) => { picture.src = pictures[0].src; });
    await Promise.all(pictures.map((picture) => picture.decode()));
  });
  await agent.assert(
    'An English page on a deep navy background, not pure black, with gold accents. The heading Selected products reads easily in light text. Four product cards stand below it, each with the same plain gold test picture in its upper part. The lower part of every card is dark blue, a little lighter than the page and never white or cream, and the product name and the price on it read easily in light or gold text.',
    { vision: 'only', timeout: 120_000 },
  );
});
