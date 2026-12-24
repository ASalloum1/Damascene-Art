import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { showPlainPictures } from './support/plain-pictures.ts';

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
  await showPlainPictures(browser);
  await agent.assert(
    'An English page on a deep navy background, not pure black, with gold accents. The heading Selected products reads easily in light text. Four product cards stand below it, each with the same plain gold test picture in its upper part. The lower part of every card is dark blue, a little lighter than the page and never white or cream, and the product name and the price on it read easily in light or gold text.',
    { vision: 'only', timeout: 120_000 },
  );
});
