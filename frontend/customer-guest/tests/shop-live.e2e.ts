import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('active shop filters have a visually distinct reset action', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/shop?max_price=42&min_rating=4');
  const main = screen.getByRole('main');
  await expect(main.getByRole('list', 'المنتجات').getByRole('listitem')).toHaveCount(2);
  const filters = main.getByRole('complementary', 'الفلاتر');
  await expect(filters.getByRole('radio', '4 فأكثر')).toBeChecked();
  await expect(filters.getByRole('button', 'مسح الفلاتر')).toBeEnabled();
  await agent.assert(
    'At the bottom of the filters sidebar, the reset action stands out from the filter fields as a solid red button. Its white reset arrow and Arabic label مسح الفلاتر are both clearly legible with no clipping or overlap.',
    { vision: 'only', timeout: 120_000 },
  );
});
