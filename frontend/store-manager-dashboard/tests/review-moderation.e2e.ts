import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { hide, openReview, reviewRow, showKind } from '../../tests/support/reviewsPage.mjs';
import { choosePreference } from './support/staffShell.ts';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php: Omar Khaled's and the
// third customer's store ratings are pending. Both customers have accounts.
const SEED = {
  hideReview: 'Nice products, looking for more offers.',
  contactReview: 'Very nice customer support.',
  // Stored analysis from backend/database/seeders/E2EReviewAnalysisSeeder.php (#122).
  angryProduct: 'Elegant design with practical storage.',
  pendingProduct: 'High-value gift option for premium buyers.',
  starsOnly: 'Hadi Nasser',
};

const hasArabicDigits = (browser) => browser.evaluate(() => /[\u0660-\u0669\u06F0-\u06F9]/.test(document.querySelector('main')?.innerText ?? ''));

test('an online manager hides a review for a reason, replies publicly and messages the customer', { session: 'online-manager' }, async ({ app, screen }) => {
  await app.open('/store/reviews');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'التقييمات والمراجعات', { level: 1 })).toBeVisible();
  const queue = main.getByRole('region', 'قائمة المراجعة');
  const panel = screen.getByTestId('review-panel');
  // The star distribution is the admin's only: here the average is a line, not a button.
  await expect(main.getByRole('button', /من 5 · /)).toHaveCount(0);

  await expect(queue).toBeVisible({ timeout: 10_000 });
  await showKind(main, 'store');
  const hideRow = reviewRow(queue, SEED.hideReview);
  await expect(hideRow).toBeVisible({ timeout: 10_000 });
  await openReview(screen, queue, SEED.hideReview);
  await hide(screen, panel, 'إعلان أو رسائل مزعجة');
  await expect(panel.getByText('مخفي: إعلان أو رسائل مزعجة', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByRole('button', 'رد علني')).toHaveCount(0);
  await panel.getByRole('button', 'إغلاق').tap();

  await openReview(screen, queue, SEED.contactReview);
  await expect(panel).toContainText(SEED.contactReview);
  await panel.getByRole('button', 'رد علني').tap();
  const reply = panel.getByRole('region', 'رد علني');
  await reply.getByLabel('رد علني').fill('شكراً لك، فريقنا سعيد بخدمتك.');
  await reply.getByRole('button', 'نشر الرد').tap();
  await expect(reply.getByText('شكراً لك، فريقنا سعيد بخدمتك.')).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByRole('list', 'سجل الإدارة')).toContainText('أُضيف رد علني');

  await panel.getByRole('button', 'مراسلة').tap();
  await expect(panel.getByLabel('الموضوع')).toHaveValue('بخصوص تقييمك: تجربة المتجر');
  await panel.getByLabel('الرسالة').fill('شكراً لتقييمك، هل من شيء نحسّنه في خدمتنا؟');
  await panel.getByRole('button', 'بدء المحادثة').tap();
  await panel.getByRole('button', 'فتح المحادثة').tap();
  // The message shows in the conversation list and in the open thread.
  await expect(main.getByText('شكراً لتقييمك، هل من شيء نحسّنه في خدمتنا؟').first()).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/^تقييم المتجر #/).first()).toBeVisible();
});

test('an online manager emails a customer about their store rating', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/reviews');
  const main = screen.getByRole('main');
  const queue = main.getByRole('region', 'قائمة المراجعة');
  await expect(queue).toBeVisible({ timeout: 10_000 });
  await showKind(main, 'store');
  const panel = await openReview(screen, queue, SEED.contactReview);
  await panel.getByRole('button', 'بريد').tap();

  const dialog = screen.getByRole('dialog', 'الرد على التقييم بالبريد الإلكتروني');
  await expect(dialog.getByText('تجربة المتجر', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('الموضوع')).toHaveValue('رد من Damascene Art على تقييمك لتجربة المتجر');
  await dialog.getByLabel('نص الرد').fill('شكراً لتقييمك، يسعدنا أن خدمتنا نالت رضاك.');
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/reviews/*/*/reply'),
    dialog.getByRole('button', 'إرسال الرد').tap(),
  ]);
  expect(response.status).toBe(200);
  await expect(screen.getByText('تم إرسال الرد إلى العميل')).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('an online manager sees each review\'s emotion analysis while no Jev key is configured', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/reviews');
  const main = screen.getByRole('main');
  const queue = main.getByRole('region', 'قائمة المراجعة');
  const panel = screen.getByTestId('review-panel');
  await expect(queue).toBeVisible({ timeout: 10_000 });

  // Owner's rule 3: the notice, the stored results, and «بانتظار التحليل» for the rest.
  await expect(main.getByRole('status').filter({ hasText: 'التحليل غير متاح.' })).toBeVisible();
  const angry = reviewRow(queue, SEED.angryProduct);
  await expect(angry).toContainText('غضب');
  await expect(angry).toContainText('تحتاج متابعة');
  await expect(reviewRow(queue, SEED.pendingProduct)).toContainText('بانتظار التحليل');
  await main.getByRole('combobox', 'تصفية حسب الشعور').selectOption({ value: 'anger' });
  await expect(reviewRow(queue, SEED.pendingProduct)).toHaveCount(0);
  await openReview(screen, queue, SEED.angryProduct);
  await expect(panel.getByRole('region', 'تحليل المشاعر')).toContainText('91%');
  await expect(panel.getByText(/^القرار خلال/)).toBeVisible();
  await panel.getByRole('button', 'إغلاق').tap();

  await showKind(main, 'store');
  await main.getByRole('combobox', 'تصفية حسب الشعور').selectOption({ value: '' });
  await main.getByRole('button', /^الكل/).tap();
  await expect(reviewRow(queue, SEED.starsOnly)).toContainText('تقييم بلا نص');
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('review-analysis-online-ar-light-desktop');

  // English, dark, phone: the same analysis, with no page overflow.
  await choosePreference(screen, 'اللغة', 'English');
  await choosePreference(screen, 'Appearance', 'Dark');
  // Reopen at phone width so no sheet is left open from the desktop steps.
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/store/reviews');
  await expect(main.getByRole('status').filter({ hasText: 'Analysis unavailable.' })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('tab', /^Store ratings/).tap();
  await main.getByRole('button', /^All/).tap();
  const layout = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width);
  await app.screenshot('review-analysis-online-en-dark-phone');
  // The page scrolls inside the layout, under its head, not the window.
  const scrolled = await browser.evaluate(() => {
    const scroller = document.querySelector('[data-page-body]');
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'instant' });
    return scroller.scrollTop;
  });
  expect(scrolled).toBeGreaterThan(0);
  await openReview(screen, main.getByRole('region', 'Review queue'), SEED.contactReview);
  await expect(panel.getByRole('region', 'Emotion analysis')).toContainText('Joy');
  await expect.poll(() => browser.evaluate(() => {
    const box = document.querySelector('[data-testid="review-panel"]')?.getBoundingClientRect();
    if (!box) return 'no panel';
    // On a phone the panel takes the whole screen.
    const near = (a, b) => Math.abs(a - b) <= 1;
    const fills = near(box.top, 0) && near(box.left, 0) && near(box.right, window.innerWidth) && near(box.bottom, window.innerHeight);
    return fills ? 'fills the screen' : `top ${Math.round(box.top)}, left ${Math.round(box.left)}, right ${Math.round(box.right)}, bottom ${Math.round(box.bottom)} in ${window.innerWidth}×${window.innerHeight}`;
  }), { message: 'the review panel should open over the whole phone screen' }).toBe('fills the screen');

  await panel.getByRole('button', 'Close').tap();
  await browser.setViewport({ width: 1280, height: 800 });
  await choosePreference(screen, 'Language', 'العربية');
  await choosePreference(screen, 'المظهر', 'فاتح');
});

test('a branch manager has no review screen and fetches no review analysis', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  let reviewCalls = 0;
  await browser.route('**/api/*/reviews**', async (route) => {
    reviewCalls += 1;
    await route.continue();
  });
  await app.open('/store/reviews');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'لا تملك صلاحية الوصول لهذه الصفحة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('تحليل المشاعر')).toHaveCount(0);
  expect(reviewCalls).toBe(0);
  // The server refuses the online manager's review list to this role as well.
  const status = await browser.evaluate(async () => (await fetch('/api/online-manager/reviews', { credentials: 'include', headers: { Accept: 'application/json' } })).status);
  expect(status).toBe(403);
});
