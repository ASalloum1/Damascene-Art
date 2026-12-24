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
  await agent.assert(
    'The page is in English and dark: a deep navy page with gold accents, not pure black. The Selected products heading, the product names and their prices are light or gold and read easily, and the product cards stand apart from the page behind them without any white or cream card background.',
    { vision: 'only', timeout: 120_000 },
  );
});
