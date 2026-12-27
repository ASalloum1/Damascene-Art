import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { openReview, reviewRow } from '../../tests/support/reviewsPage.mjs';

// Stored analysis from backend/database/seeders/E2EReviewAnalysisSeeder.php (#122).
// The live model reads a test's name with each question, so this one names neither the list nor the panel.
test('each emotion keeps its own colour', { session: 'online-manager', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 1200 });
  await app.open('/store/reviews');
  const queue = screen.getByRole('main').getByRole('region', 'قائمة المراجعة');
  await expect(reviewRow(queue, 'Elegant design with practical storage.')).toBeVisible({ timeout: 15_000 });
  await expect(reviewRow(queue, 'Customers love the engraved details.')).toBeVisible();
  await agent.assert(
    'In the table of reviews, the row "Elegant design with practical storage." has a red word غضب and a purple word نفور in the column المشاعر, so the two are easy to tell apart, and the row "Customers love the engraved details." has a green word سعادة.',
    { vision: 'only', timeout: 120_000 },
  );
  const panel = await openReview(screen, queue, 'Elegant design with practical storage.');
  await expect(panel.getByRole('region', 'تحليل المشاعر')).toContainText('91%');
  await agent.assert(
    'In the panel at the side, the part titled تحليل المشاعر has two rows with bars. The word غضب is red and so is its bar, the word نفور is purple and so is its bar.',
    { vision: 'only', timeout: 120_000 },
  );
});
