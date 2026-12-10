import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php: Omar Khaled's and the
// third customer's store ratings are pending. Both customers have accounts.
const SEED = {
  hideReview: 'Nice products, looking for more offers.',
  contactReview: 'Very nice customer support.',
};

test('an online manager hides a review for a reason, replies publicly and messages the customer', { session: 'online-manager' }, async ({ app, screen }) => {
  await app.open('/store/reviews');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'التقييمات والمراجعات', { level: 1 })).toBeVisible();
  await expect(main.getByText('مراجعة تقييمات العملاء ونشرها أو إخفاؤها')).toBeVisible();
  const queue = main.getByRole('region', 'قائمة المراجعة');
  const panel = main.getByRole('article');
  // The star distribution is the admin's only.
  await expect(main.getByRole('heading', 'توزيع النجوم')).toHaveCount(0);

  const hideRow = queue.getByRole('button').filter({ hasText: SEED.hideReview });
  await expect(hideRow).toBeVisible({ timeout: 10_000 });
  await hideRow.tap();
  const decision = panel.getByRole('region', 'القرار');
  await decision.getByRole('button', 'إخفاء').tap();
  await decision.getByRole('button', 'إخفاء التقييم').tap();
  await expect(decision.getByText('اختر سبب الإخفاء أولاً')).toBeVisible();
  await decision.getByRole('radio', 'إعلان أو رسائل مزعجة').tap();
  await decision.getByRole('button', 'إخفاء التقييم').tap();
  await expect(panel.getByText('مخفي: إعلان أو رسائل مزعجة', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByRole('region', 'رد علني').getByRole('button', 'أضف رداً علنياً')).toHaveCount(0);

  await queue.getByRole('button').filter({ hasText: SEED.contactReview }).tap();
  await expect(panel).toContainText(SEED.contactReview);
  const reply = panel.getByRole('region', 'رد علني');
  await reply.getByRole('button', 'أضف رداً علنياً').tap();
  await reply.getByLabel('أضف رداً علنياً').fill('شكراً لك، فريقنا سعيد بخدمتك.');
  await reply.getByRole('button', 'نشر الرد').tap();
  await expect(reply.getByText('شكراً لك، فريقنا سعيد بخدمتك.')).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByRole('list', 'سجل الإدارة')).toContainText('أُضيف رد علني');

  const contact = panel.getByRole('region', 'تواصل خاص');
  await contact.getByRole('button', 'مراسلة').tap();
  await expect(contact.getByLabel('الموضوع')).toHaveValue('بخصوص تقييمك: تجربة المتجر');
  await contact.getByLabel('الرسالة').fill('شكراً لتقييمك، هل من شيء نحسّنه في خدمتنا؟');
  await contact.getByRole('button', 'بدء المحادثة').tap();
  await contact.getByRole('button', 'فتح المحادثة').tap();
  // The message shows in the conversation list and in the open thread.
  await expect(main.getByText('شكراً لتقييمك، هل من شيء نحسّنه في خدمتنا؟').first()).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/^تقييم المتجر #/).first()).toBeVisible();
});

test('an online manager emails a customer about their store rating', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/reviews');
  const main = screen.getByRole('main');
  const queue = main.getByRole('region', 'قائمة المراجعة');
  const row = queue.getByRole('button').filter({ hasText: SEED.contactReview });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.tap();
  await main.getByRole('article').getByRole('region', 'تواصل خاص').getByRole('button', 'بريد').tap();

  const dialog = screen.getByRole('dialog');
  await expect(dialog.getByRole('heading', 'الرد على التقييم بالبريد الإلكتروني')).toBeVisible();
  await expect(dialog.getByText('تجربة المتجر', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('الموضوع')).toHaveValue('رد من الفن الدمشقي على تقييمك لتجربة المتجر');
  await dialog.getByLabel('نص الرد').fill('شكراً لتقييمك، يسعدنا أن خدمتنا نالت رضاك.');
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/reviews/*/*/reply'),
    dialog.getByRole('button', 'إرسال الرد').tap(),
  ]);
  expect(response.status).toBe(200);
  await expect(screen.getByText('تم إرسال الرد إلى العميل')).toBeVisible();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
});
