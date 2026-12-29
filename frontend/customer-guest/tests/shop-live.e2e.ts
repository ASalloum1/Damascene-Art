import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { cardNames } from './support/shop.ts';
import { shown } from './support/still.ts';

// #340, ADR 0027: whether the way to clear the filters is seen among them. What it clears is in shop-filters.e2e.ts.
test('the open filters of the shop show what is chosen and how to clear it', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/shop?max_price=42&min_rating=4');
  const main = screen.getByRole('main');
  await expect(cardNames(browser)).toHaveCount(2);
  await expect(main.getByRole('button', '4 فأكثر')).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', 'مسح التصفية')).toBeVisible();
  await shown(browser);
  await agent.assert(
    'An Arabic shop page with an open row of filters between the search field and the product cards. Among the ratings, the choice «4 فأكثر» is filled dark while the other ratings are not. The words «مسح التصفية» stand in the same area, underlined and with a small round arrow beside them. All words of the filters are easy to read, none of them pale or faint, and none overlaps other text or is cut off.',
    { vision: 'only', timeout: 120_000 },
  );
});
