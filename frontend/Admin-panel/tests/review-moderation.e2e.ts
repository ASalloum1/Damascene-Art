import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { countWords } from '../../shared/countWords.mjs';
import { hide, openReview, publish, reviewRow, showKind } from '../../tests/support/reviewsPage.mjs';
import { discardTyped } from '../../tests/support/unsavedText.mjs';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php and CatalogSeeder.php:
// - Omar Khaled's store rating and the third customer's store rating are pending;
// - Rama Ali's published store rating and her published review of the Mosaic Mirror;
// - catalog sample reviews (such as the Wooden Box one) have no customer account.
const SEED = {
  hideReview: 'Nice products, looking for more offers.',
  replyReview: 'Very nice customer support.',
  messageReview: 'المرآة أجمل من الصور، والتغليف محكم ووصلت سليمة.',
  noAccountReview: 'Elegant design with practical storage.',
  spareReview: 'Adds a strong traditional touch to rooms.',
  hiddenReplyReview: 'Excellent quality and packaging.',
};

async function openReviews(app, screen, kind = 'product') {
  await app.open('/reviews');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'التقييمات والمراجعات', { level: 1 })).toBeVisible();
  const queue = main.getByRole('region', 'قائمة المراجعة');
  await expect(queue).toBeVisible({ timeout: 10_000 });
  if (kind !== 'product') await showKind(main, kind);
  return { main, queue, panel: screen.getByTestId('review-panel') };
}

const close = (panel) => panel.getByRole('button', 'إغلاق').tap();

test('an admin hides a review only for a listed reason, and a hidden review takes no public reply', { session: 'admin' }, async ({ app, browser, screen }) => {
  const { main, queue, panel } = await openReviews(app, screen, 'store');
  const row = reviewRow(queue, SEED.hideReview);
  await expect(row).toContainText('القرار خلال');
  // The number on a tab says what it counts (#404).
  await expect(main.getByRole('tab', /^تقييمات خدمة المتجر/)).toContainText(/\d+ بانتظار القرار$/);

  // The button only asks for the reason: leaving the question changes nothing.
  await row.getByRole('button', /^إخفاء تقييم/).tap();
  await expect(screen.getByRole('menu')).toContainText('سبب الإخفاء');
  await expect(screen.getByRole('menuitem')).toHaveCount(5);
  await browser.keyboard.press('Escape');
  await expect(screen.getByRole('menu')).toHaveCount(0);
  await expect(row).toContainText('القرار خلال');

  // The decided review keeps its place in the list, with the other answer beside it.
  await hide(screen, row, 'خارج الموضوع');
  await expect(row).toContainText('مخفي: خارج الموضوع', { timeout: 10_000 });
  await expect(row.getByRole('button', /^نشر تقييم/)).toBeVisible();

  // The panel says why the review takes no reply, and the log keeps the decision.
  // Any part of the row opens it, not its words alone.
  await row.getByRole('cell').first().tap();
  await expect(panel.getByText('التقييم مخفي عن الزوار، فلا يُضاف له رد علني.')).toBeVisible();
  await expect(panel.getByRole('button', 'رد علني')).toHaveCount(0);
  await expect(panel.getByRole('list', 'سجل الإدارة')).toContainText('أُخفي: خارج الموضوع');

  // The hide is saved: after a reload the review is under «مخفية» with its reason.
  await app.open('/reviews');
  await showKind(main, 'store');
  await expect(reviewRow(queue, SEED.replyReview)).toBeVisible({ timeout: 10_000 });
  await expect(row).toHaveCount(0);
  await main.getByRole('button', /^مخفية/).tap();
  await expect(row).toContainText('مخفي: خارج الموضوع');
  // Rama's published product review is neither hidden nor a store rating.
  await expect(reviewRow(queue, SEED.messageReview)).toHaveCount(0);
});

test('the rating filter carries its name and leaves out other ratings, and no store filter is offered', { session: 'admin' }, async ({ app, screen }) => {
  const { main, queue } = await openReviews(app, screen, 'store');
  await expect(main.getByRole('combobox', 'تصفية حسب التقييم')).toBeVisible();
  // Reviews come only from online orders, so they name no branch (owner, 2026-12-18).
  await expect(main.getByRole('combobox', 'تصفية حسب المتجر')).toHaveCount(0);

  // Rama's published store rating has 5 stars; the support rating has 4.
  await main.getByRole('button', /^الكل/).tap();
  await expect(reviewRow(queue, SEED.replyReview)).toBeVisible();
  await main.getByRole('combobox', 'تصفية حسب التقييم').selectOption('5 نجوم');
  await expect(reviewRow(queue, SEED.hiddenReplyReview)).toBeVisible();
  await expect(reviewRow(queue, SEED.replyReview)).toHaveCount(0);
});

test('an admin adds, edits and removes a public reply, and the log keeps each step', { session: 'admin' }, async ({ screen, app }) => {
  const { queue, panel } = await openReviews(app, screen, 'store');
  await openReview(screen, queue, SEED.replyReview);
  await expect(panel).toContainText(SEED.replyReview);
  const reply = panel.getByRole('region', 'رد علني');
  const log = panel.getByRole('list', 'سجل الإدارة');

  await panel.getByRole('button', 'رد علني').tap();
  await reply.getByLabel('رد علني').fill('شكراً لك، يسعدنا أن الدعم كان عند حسن ظنك.');
  await reply.getByRole('button', 'نشر الرد').tap();
  await expect(reply.getByText('شكراً لك، يسعدنا أن الدعم كان عند حسن ظنك.')).toBeVisible({ timeout: 10_000 });
  await expect(log).toContainText('أُضيف رد علني');

  await reply.getByRole('button', 'تعديل الرد').tap();
  await reply.getByLabel('تعديل الرد').fill('شكراً لك، نسعد دائماً بخدمتك.');
  await reply.getByRole('button', 'حفظ التعديلات').tap();
  await expect(reply.getByText('شكراً لك، نسعد دائماً بخدمتك.')).toBeVisible({ timeout: 10_000 });
  await expect(log).toContainText('عُدّل الرد العلني');

  await reply.getByRole('button', 'حذف الرد').tap();
  const dialog = screen.getByRole('dialog', 'حذف الرد العلني');
  await expect(dialog.getByRole('heading', 'حذف الرد العلني')).toBeVisible();
  await dialog.getByRole('button', 'حذف الرد').tap();
  await expect(dialog).toHaveCount(0, { timeout: 10_000 });
  await expect(panel.getByRole('button', 'رد علني')).toBeVisible();
  await expect(log).toContainText('حُذف الرد العلني');
});

test('an admin messages a customer about their review and opens that conversation later', { session: 'admin' }, async ({ screen, app }) => {
  const { main, queue, panel } = await openReviews(app, screen);
  await main.getByRole('button', /^منشورة/).tap();
  await openReview(screen, queue, SEED.messageReview);
  const contact = panel.getByRole('region', 'تواصل خاص');

  await panel.getByRole('button', 'مراسلة').tap();
  await expect(contact.getByLabel('الموضوع')).toHaveValue('بخصوص تقييمك: Mosaic Mirror');
  await contact.getByLabel('الرسالة').fill('شكراً لتقييمك، هل تحب أن نرسل لك صوراً لمرايا أخرى؟');
  await contact.getByRole('button', 'بدء المحادثة').tap();
  await expect(panel.getByRole('button', 'فتح المحادثة')).toBeVisible({ timeout: 10_000 });

  // The link is saved with the review, so a fresh load still offers the conversation.
  await app.open('/reviews');
  await main.getByRole('button', /^منشورة/).tap();
  await openReview(screen, queue, SEED.messageReview);
  await panel.getByRole('button', 'فتح المحادثة').tap();
  await expect(main.getByText('تقييم المنتج Mosaic Mirror').first()).toBeVisible({ timeout: 10_000 });
  // The message shows in the conversation list and in the open thread.
  await expect(main.getByText('شكراً لتقييمك، هل تحب أن نرسل لك صوراً لمرايا أخرى؟').first()).toBeVisible();

  // The conversation leads back to its review.
  await main.getByRole('button', 'تقييم المنتج Mosaic Mirror').tap();
  await expect(panel).toContainText(SEED.messageReview);
});

test('an overdue review leads the queue, and the header counts every review awaiting a decision', { session: 'admin' }, async ({ screen, app, browser }) => {
  // Stand-in: the seed sends every review "now", so two pending reviews are moved past
  // their 72-hour deadline. The one with a customer account keeps a time to publish
  // itself; the one without keeps the server's null, as it never publishes itself.
  await browser.route('**/api/admin/reviews', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const hoursAgo = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
    const autoPublishAt = new Date(Date.now() + 49 * 3600000).toISOString();
    body.data.reviews = body.data.reviews.map((review) => {
      if (review.text === SEED.noAccountReview) return { ...review, status: 'pending', overdue: true, decision_due_at: hoursAgo(5) };
      if (review.text === SEED.replyReview) return { ...review, status: 'pending', overdue: true, decision_due_at: hoursAgo(3), auto_publish_at: autoPublishAt };
      return review;
    });
    await route.fulfill({ status: 200, json: body });
  });
  const { main, queue, panel } = await openReviews(app, screen);

  const overdueRow = reviewRow(queue, SEED.noAccountReview);
  // The first row holds the names of the columns.
  await expect(queue.getByRole('row').nth(1)).toContainText(SEED.noAccountReview);
  await expect(overdueRow).toContainText('متأخر 5 ساعات');
  // It has no customer account and never publishes itself, so its deadline promises no auto-publish.
  await expect(overdueRow).not.toContainText('يُنشر تلقائياً');
  await main.getByRole('button', /^متأخرة/).tap();
  await expect(queue.getByRole('row')).toHaveCount(2);

  // Each tab says how many of its kind wait, the open one and the other, as «بانتظار القرار» counts them.
  const decideCount = async () => Number((await main.getByRole('button', /^بانتظار القرار/).textContent())?.match(/[0-9]+/)?.[0]);
  const productDecide = await decideCount();
  await showKind(main, 'store');
  await main.getByRole('button', /^متأخرة/).tap();
  await expect(queue.getByRole('row')).toHaveCount(2);
  const storeDecide = await decideCount();
  expect(productDecide).toBeGreaterThan(0);
  expect(storeDecide).toBeGreaterThan(0);
  for (const [kind, count] of [[/^تقييمات المنتجات/, productDecide], [/^تقييمات خدمة المتجر/, storeDecide]] as const) {
    await expect(main.getByRole('tab', kind).getByLabel(countWords('reviewToDecide', count))).toBeVisible();
  }
  // «بانتظار القرار» holds the overdue review and leaves out a published one.
  await showKind(main, 'product');
  await main.getByRole('button', /^بانتظار القرار/).tap();
  await expect(overdueRow).toBeVisible();
  await expect(reviewRow(queue, SEED.messageReview)).toHaveCount(0);

  // A review with no customer account offers no conversation and no email.
  await openReview(screen, queue, SEED.noAccountReview);
  await expect(panel.getByText('هذا التقييم غير مرتبط بحساب عميل، فلا يمكن مراسلته.')).toBeVisible();
  await expect(panel.getByRole('button', 'مراسلة')).toHaveCount(0);
  await expect(panel.getByRole('button', 'بريد')).toHaveCount(0);
  await close(panel);

  await showKind(main, 'store');
  await expect(reviewRow(queue, SEED.replyReview)).toContainText('يُنشر تلقائياً بعد يومين');
});

test('a failed decision says so beside its buttons, and not in a reply opened afterwards', { session: 'admin' }, async ({ screen, app, browser }) => {
  await browser.route('**/api/admin/reviews/*/*/status', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));
  const { queue, panel } = await openReviews(app, screen, 'store');
  const row = reviewRow(queue, SEED.replyReview);
  const failed = 'تعذّر الحفظ. لم يتغير شيء، حاول مرة أخرى.';
  await publish(row);
  await expect(row.getByRole('alert').filter({ hasText: failed })).toBeVisible({ timeout: 10_000 });
  await expect(row).toContainText('القرار خلال');

  await openReview(screen, queue, SEED.replyReview);
  await publish(panel);
  await expect(panel.getByRole('alert').filter({ hasText: failed })).toBeVisible({ timeout: 10_000 });
  await panel.getByRole('button', 'رد علني').tap();
  const reply = panel.getByRole('region', 'رد علني');
  await expect(reply.getByLabel('رد علني')).toBeVisible();
  await expect(reply.getByText(/تعذّر الحفظ/)).toHaveCount(0);
});

test('a reply written before a review was hidden stays for staff: removable, not editable, editable again once published', { session: 'admin' }, async ({ screen, app }) => {
  const { main, queue, panel } = await openReviews(app, screen, 'store');
  await main.getByRole('button', /^منشورة/).tap();
  await openReview(screen, queue, SEED.hiddenReplyReview);
  await expect(panel).toContainText(SEED.hiddenReplyReview);
  const reply = panel.getByRole('region', 'رد علني');

  await panel.getByRole('button', 'رد علني').tap();
  await reply.getByLabel('رد علني').fill('شكراً لك، سعدنا بأن التغليف أعجبك.');
  await reply.getByRole('button', 'نشر الرد').tap();
  await expect(reply.getByText('شكراً لك، سعدنا بأن التغليف أعجبك.')).toBeVisible({ timeout: 10_000 });

  await hide(screen, panel, 'إساءة');
  await expect(panel.getByText('مخفي: إساءة', { exact: true })).toBeVisible({ timeout: 10_000 });
  // Owner, 2026-12-10: the reply stays for staff only, can be removed and cannot be edited.
  await expect(reply.getByText('شكراً لك، سعدنا بأن التغليف أعجبك.')).toBeVisible();
  await expect(reply.getByText('التقييم مخفي، فلا يظهر ردّه للزوار.')).toBeVisible();
  await expect(reply.getByRole('button', 'تعديل الرد')).toHaveCount(0);
  await expect(reply.getByRole('button', 'حذف الرد')).toBeVisible();

  await publish(panel);
  await expect(panel.getByText('منشور', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(reply.getByRole('button', 'تعديل الرد')).toBeVisible();
  await expect(reply.getByText('التقييم مخفي، فلا يظهر ردّه للزوار.')).toHaveCount(0);
});

test('the email reply names a deleted product, checks its fields, and keeps a failed send in the form', { session: 'admin' }, async ({ screen, app, browser }) => {
  // Stand-in: no seeded review is of a deleted product, so Rama's review loses its product.
  await browser.route('**/api/admin/reviews', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.reviews = body.data.reviews.map((review) => (
      review.text === SEED.messageReview ? { ...review, product: null } : review
    ));
    await route.fulfill({ status: 200, json: body });
  });
  await browser.route('**/api/admin/reviews/*/*/reply', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));
  const { main, queue, panel } = await openReviews(app, screen);
  await main.getByRole('button', /^منشورة/).tap();
  await openReview(screen, queue, SEED.messageReview);
  await panel.getByRole('button', 'بريد').tap();

  const dialog = screen.getByRole('dialog', 'الرد على التقييم بالبريد الإلكتروني');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('منتج محذوف', { exact: true })).toBeVisible();
  const subject = dialog.getByLabel('الموضوع');
  await expect(subject).toHaveValue('رد من Damascene Art على تقييمك: منتج محذوف');

  await subject.fill('');
  await dialog.getByRole('button', 'إرسال الرد').tap();
  await expect(dialog.getByRole('alert').filter({ hasText: 'يرجى إدخال موضوع الرسالة' })).toBeVisible();
  await expect(dialog.getByRole('alert').filter({ hasText: 'يرجى كتابة نص الرد' })).toBeVisible();

  await subject.fill('شكراً لتقييمك');
  await dialog.getByLabel('نص الرد').fill('شكراً جزيلاً على تقييمك الكريم');
  await dialog.getByRole('button', 'إرسال الرد').tap();
  await expect(dialog.getByRole('alert').filter({ hasText: 'تعذّر إرسال الرد، حاول مرة أخرى' })).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByRole('alert').filter({ hasText: 'يرجى إدخال موضوع الرسالة' })).toHaveCount(0);
  await expect(dialog.getByLabel('نص الرد')).toHaveValue('شكراً جزيلاً على تقييمك الكريم');

  await dialog.getByRole('button', 'إلغاء').tap();
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(dialog.getByLabel('نص الرد')).toHaveValue('شكراً جزيلاً على تقييمك الكريم');
  await dialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);
  await expect(dialog).toHaveCount(0);
  // The review is still open under the closed window.
  await expect(panel).toBeVisible();
});

test('the review filters stay in the address, and a typed reply asks before another review replaces it', { session: 'admin' }, async ({ screen, app, browser }) => {
  const { main, queue, panel } = await openReviews(app, screen, 'store');
  await main.getByRole('button', /^الكل/).tap();
  await main.getByRole('combobox', 'تصفية حسب التقييم').selectOption('4 نجوم');
  await expect(reviewRow(queue, SEED.replyReview)).toBeVisible();
  await expect(reviewRow(queue, SEED.hiddenReplyReview)).toHaveCount(0);
  // A reload opens the same list.
  await app.open(await browser.evaluate(() => window.location.pathname + window.location.search));
  await expect(reviewRow(queue, SEED.replyReview)).toBeVisible({ timeout: 10_000 });
  await expect(reviewRow(queue, SEED.hiddenReplyReview)).toHaveCount(0);
  await expect(main.getByRole('button', /^الكل/)).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('combobox', 'تصفية حسب التقييم').selectOption({ value: '' });

  await openReview(screen, queue, SEED.replyReview);
  const reply = panel.getByRole('region', 'رد علني');
  const step = panel.getByRole('button', 'التقييم التالي');
  await panel.getByRole('button', 'رد علني').tap();
  await reply.getByLabel('رد علني').fill('شكراً لك، سنعود إليك قريباً.');
  await step.tap();
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(panel).toContainText(SEED.replyReview);
  await expect(reply.getByLabel('رد علني')).toHaveValue('شكراً لك، سنعود إليك قريباً.');
  await step.tap();
  await discardTyped(screen);
  await expect(panel).not.toContainText(SEED.replyReview);
  await expect(reply).toHaveCount(0);
  // Back closes the review and leaves the list as it was.
  await browser.back();
  await expect(panel).toHaveCount(0);
  await expect(main.getByRole('button', /^الكل/)).toHaveAttribute('aria-pressed', 'true');
});

test('#179 hiding a review asks before it drops the public reply being written', { session: 'admin' }, async ({ screen, app }) => {
  const { main, queue, panel } = await openReviews(app, screen);
  await main.getByRole('button', /^الكل/).tap();
  await openReview(screen, queue, SEED.spareReview);
  await expect(panel).toContainText(SEED.spareReview);
  const reply = panel.getByRole('region', 'رد علني');
  const text = reply.getByRole('textbox');
  await panel.getByRole('button', 'رد علني').tap();
  await text.fill('شكراً لك، سنعود إليك قريباً.');

  await hide(screen, panel, 'خارج الموضوع');
  // Staying keeps the review as it is, and the text.
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(text).toHaveValue('شكراً لك، سنعود إليك قريباً.');
  await expect(panel.getByRole('button', /^إخفاء تقييم/)).toBeVisible();

  await hide(screen, panel, 'خارج الموضوع');
  await discardTyped(screen);
  await expect(panel.getByText('مخفي: خارج الموضوع', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(reply.getByText('التقييم مخفي عن الزوار، فلا يُضاف له رد علني.')).toBeVisible();

  // Published again, the reply starts closed. This uses a review no other test reads: review-reply-email and
  // staff-session look for the store's pending one.
  await publish(panel);
  await expect(panel.getByRole('button', 'رد علني')).toBeVisible({ timeout: 10_000 });
  await expect(text).toHaveCount(0);
});

test('the reply limits and the auto-publish period come from the review list', { session: 'admin' }, async ({ screen, app, browser }) => {
  // Stand-in: the list carries other rules than the server's, so a board that kept
  // its own copy of the numbers would show 1000 and 7.
  await browser.route('**/api/admin/reviews', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.rules = { ...body.data.rules, public_reply_max: 20, email_reply_min: 40, conversation_subject_max: 12, conversation_body_max: 30, auto_publish_days: 9 };
    body.data.reviews = body.data.reviews.map((review) => (
      review.text === SEED.replyReview ? { ...review, status: 'published', auto_published: true } : review
    ));
    await route.fulfill({ status: 200, json: body });
  });
  const { main, queue, panel } = await openReviews(app, screen, 'store');
  await main.getByRole('button', /^منشورة/).tap();
  await openReview(screen, queue, SEED.replyReview);
  await expect(panel).toContainText(SEED.replyReview);
  await expect(browser.locator('[data-testid="review-panel"] [title="لم يُتخذ قرار خلال 9 أيام فنُشر تلقائياً"]')).toBeVisible();

  const reply = panel.getByRole('region', 'رد علني');
  await panel.getByRole('button', 'رد علني').tap();
  await reply.getByLabel('رد علني').fill('نشكرك على كلماتك الطيبة ونسعد بخدمتك دائماً.');
  await expect(reply.getByLabel('رد علني')).toHaveValue('نشكرك على كلماتك الط');
  await expect(reply.getByText('20 / 20')).toBeVisible();

  // Nothing is sent: a form that kept the old minimum would try, and meet this stand-in.
  await browser.route('**/api/admin/reviews/*/*/reply', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));
  await panel.getByRole('button', 'بريد').tap();
  const dialog = screen.getByRole('dialog', 'الرد على التقييم بالبريد الإلكتروني');
  await dialog.getByLabel('نص الرد').fill('شكراً جزيلاً على تقييمك الكريم');
  await dialog.getByRole('button', 'إرسال الرد').tap();
  await expect(dialog.getByRole('alert').filter({ hasText: 'يجب أن يحتوي الرد على 40 حرفاً على الأقل' })).toBeVisible();
  await dialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);

  const contact = panel.getByRole('region', 'تواصل خاص');
  await panel.getByRole('button', 'مراسلة').tap();
  await contact.getByLabel('الموضوع').fill('سؤال عن تجربتك مع المتجر');
  await expect(contact.getByLabel('الموضوع')).toHaveValue('سؤال عن تجرب');
  await contact.getByLabel('الرسالة').fill('شكراً لتقييمك، هل تحب أن نتواصل معك بخصوص طلبك؟');
  await expect(contact.getByLabel('الرسالة')).toHaveValue('شكراً لتقييمك، هل تحب أن نتواص');
});

test('an address that names a review which is gone says so and leaves the list', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/reviews?review=product-999999');
  await expect(screen.getByRole('alert').filter({ hasText: 'لم يعد هذا التقييم موجوداً.' }).first()).toBeVisible({ timeout: 15_000 });
  await expect(browser).toHaveURL(/\/reviews$/);
  await expect(screen.getByRole('main').getByRole('region', 'قائمة المراجعة')).toBeVisible();
  await expect(screen.getByTestId('review-panel')).toHaveCount(0);
});
