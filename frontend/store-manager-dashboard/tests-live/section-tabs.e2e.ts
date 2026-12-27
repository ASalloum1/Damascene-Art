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
  // The chosen section stands on a light tile of its own. The model did not miss that tile when it was gone, so it is measured.
  const tiles = await browser.evaluate(() => [...document.querySelector('main [role="tablist"]')!.querySelectorAll('[role="tab"]')]
    .map((tab) => [tab.getAttribute('aria-selected') === 'true', getComputedStyle(tab).backgroundColor !== 'rgba(0, 0, 0, 0)']));
  expect(tiles).toEqual([[false, false], [true, true], [false, false], [false, false]]);
  await agent.assert(
    'Under the dark bar at the top, four section names stand beside each other in one row, inside one rounded strip: المنتجات, المخزون, التحويلات and طلباتي. The table of products stands below that row. No name is cut off or lies over another one.',
    { vision: 'only', timeout: 120_000 },
  );
});
