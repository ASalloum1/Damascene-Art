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
  // The chosen section stands on a light tile of its own, and all four stand in one row. The model passed a page without
  // the tile and one with the names under each other, so both are measured.
  const tabs = await browser.evaluate(() => [...document.querySelector('main [role="tablist"]')!.querySelectorAll('[role="tab"]')]
    .map((tab) => ({ chosen: tab.getAttribute('aria-selected') === 'true', tile: getComputedStyle(tab).backgroundColor !== 'rgba(0, 0, 0, 0)', top: Math.round(tab.getBoundingClientRect().top) })));
  expect(tabs.map(({ chosen, tile }) => [chosen, tile])).toEqual([[false, false], [true, true], [false, false], [false, false]]);
  expect(new Set(tabs.map(({ top }) => top)).size).toBe(1);
  await agent.assert(
    'Under the dark bar at the top, four section names stand beside each other in one row, inside one rounded strip: المنتجات, المخزون, التحويلات and طلباتي. The table of products stands below that row. No name is cut off or lies over another one.',
    { vision: 'only', timeout: 120_000 },
  );
});
