import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #179, ADR 0027: a judgment a locator cannot state.
test('the chosen section of the products hub stands out from the others', {
  session: 'store-manager', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/products?tab=inventory');
  await expect(screen.getByRole('tab', 'المخزون')).toHaveAttribute('aria-selected', 'true');
  await expect(screen.getByRole('main').getByRole('table')).toBeVisible();
  await agent.assert(
    'Under the page header there is one row of four section tabs made of text: المنتجات, المخزون, التحويلات and طلباتي. Exactly one of them looks chosen: المخزون, in darker and heavier words with a thick dark line under it. The other three are muted text without that line.',
    { vision: 'only', timeout: 120_000 },
  );
});
