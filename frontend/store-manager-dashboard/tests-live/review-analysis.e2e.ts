import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Stored analysis from backend/database/seeders/E2EReviewAnalysisSeeder.php (#122).
test('each emotion keeps its own colour in the queue and in the analysis card', { session: 'online-manager', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 1200 });
  await app.open('/store/reviews');
  const main = screen.getByRole('main');
  const angry = main.getByRole('region', 'قائمة المراجعة').getByRole('button').filter({ hasText: 'Elegant design with practical storage.' });
  await expect(angry).toBeVisible({ timeout: 10_000 });
  await angry.tap();
  await expect(main.getByRole('article').getByRole('region', 'تحليل المشاعر')).toContainText('91%');
  // Both rows the claim names must be inside the queue's visible part before the model looks.
  await expect.poll(() => browser.evaluate(() => {
    const rows = [...document.querySelectorAll('main section button')];
    const [angry, joyful] = ['Elegant design with practical storage.', 'Customers love the engraved details.']
      .map((text) => rows.find((button) => button.textContent.includes(text)));
    joyful.scrollIntoView({ block: 'center', behavior: 'instant' });
    return [angry, joyful].every((button) => {
      const box = button.getBoundingClientRect();
      const x = box.left + box.width / 2;
      return [box.top + 4, box.bottom - 4].every((y) => button.contains(document.elementFromPoint(x, y)));
    });
  })).toBe(true);
  await agent.assert(
    'In the review queue, the row for "Elegant design with practical storage." shows a red flag mark, a red غضب pill and a purple نفور pill, and the row for "Customers love the engraved details." shows a green سعادة pill. In the open review panel, the card titled تحليل المشاعر has a غضب row whose label, icon and bar are red and a نفور row whose label, icon and bar are purple.',
    { vision: 'only', timeout: 120_000 },
  );
});
