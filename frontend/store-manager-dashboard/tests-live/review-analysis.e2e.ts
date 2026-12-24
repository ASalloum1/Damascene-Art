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
    'The card titled تحليل المشاعر has two rows with bars. The word غضب is red and so is its bar, the word نفور is purple and so is its bar, so the two are easy to tell apart. In the list of reviews, "Elegant design with practical storage." has a red غضب pill and a purple نفور pill, and "Customers love the engraved details." has a green سعادة pill.',
    { vision: 'only', timeout: 120_000 },
  );
});
