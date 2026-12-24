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
    'Under the navy page header there is one row of four section tabs. Exactly one of them looks chosen: المخزون, a solid dark navy box with white text and a white icon. The other three are plain muted text on the light strip, with no filled box behind them.',
    { vision: 'only', timeout: 120_000 },
  );
});
