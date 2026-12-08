import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('a mounted visual-search result updates product details and click payload', async ({ app, screen }) => {
  await app.open('/tests/fixtures/result-card-regression.html');

  // Prices use the storefront's dollar sign; sold-out products stay visible with a badge.
  const soldOutCard = screen.getByRole('button', 'عرض المنتج: Sold Out Lantern');
  await expect(soldOutCard.getByText('نفدت الكمية')).toBeVisible();
  await expect(soldOutCard.getByText('80 $')).toBeVisible();
  await expect(screen.getByRole('button', 'عرض المنتج: Original Mosaic Mirror').getByText('نفدت الكمية')).toHaveCount(0);

  await expect(screen.getByRole('button', 'عرض المنتج: Original Mosaic Mirror')).toBeVisible();
  await screen.getByRole('button', 'Update result').tap();

  const updatedCard = screen.getByRole('button', 'عرض المنتج: Updated Mosaic Mirror');
  await expect(updatedCard).toBeVisible();
  await expect(screen.getByText('Updated Category')).toBeVisible();
  await expect(updatedCard.getByText('125 $')).toBeVisible();
  await updatedCard.tap();
  await expect(screen.getByRole('status', 'Last clicked product')).toContainText(
    '501|Updated Mosaic Mirror|Updated Category|125|1|0.94',
  );
});
