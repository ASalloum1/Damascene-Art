import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { saveLook } from './support/looks.ts';
import { shown } from './support/still.ts';

// #201, #402, ADR 0027: a judgment a locator cannot state. CI has no model, so it skips live-model tests.
test('the first screen of the home page reads easily in English and in the dark', { tags: ['live-model'] }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/faq');
  await saveLook(browser, 'en', 'dark');
  await app.open('/');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'The whole shop in one mirror', { level: 1 })).toBeVisible();
  await expect(main.getByRole('link', 'Shop the products').first()).toBeVisible();
  await shown(browser);
  await agent.assert(
    'An English page on a very dark reddish-brown background. The large light heading "The whole shop in one mirror" is on the left, with a short sentence and the light button "Shop the products" under it, and a big wooden hand mirror with shell flowers is on the right. The words of the header, the heading, the sentence and the buttons are all easy to read against what is behind them, and none of them is cut off or covered.',
    { vision: 'only', timeout: 120_000 },
  );
});
