import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { countWords } from '../../shared/countWords.mjs';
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

// Design A (#122) lists product reviews and store ratings apart; the screen opens on product reviews.
const KIND = { product: /^تقييمات المنتجات/, store: /^تقييمات خدمة المتجر/ };

async function showKind(main, kind) {
  await main.getByRole('group', 'نوع التقييم').getByRole('button', KIND[kind]).tap();
}

async function openReviews(app, screen, kind = 'product') {
  await app.open('/reviews');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'التقييمات والمراجعات', { level: 1 })).toBeVisible();
  const queue = main.getByRole('region', 'قائمة المراجعة');
  await expect(queue).toBeVisible({ timeout: 10_000 });
  if (kind !== 'product') await showKind(main, kind);
  return { main, queue, panel: main.getByRole('article') };
}

test('an admin hides a review only for a listed reason, and a hidden review takes no public reply', { session: 'admin' }, async ({ app, screen }) => {
  const { main, queue, panel } = await openReviews(app, screen, 'store');

  await queue.getByRole('button').filter({ hasText: SEED.hideReview }).tap();
  await expect(panel).toContainText(SEED.hideReview);
  const decision = panel.getByRole('region', 'القرار');
  await expect(decision.getByText('لم يُتخذ قرار بعد.')).toBeVisible();

  await decision.getByRole('button', 'إخفاء').tap();
  await decision.getByRole('button', 'إخفاء التقييم').tap();
  await expect(decision.getByText('اختر سبب الإخفاء أولاً')).toBeVisible();
  await expect(panel.getByText('بانتظار القرار', { exact: true })).toBeVisible();

  await decision.getByRole('radio', 'خارج الموضوع').tap();
  await expect(decision.getByRole('radio', 'خارج الموضوع')).toBeChecked();
  await decision.getByRole('button', 'إخفاء التقييم').tap();
  await expect(panel.getByText('مخفي: خارج الموضوع', { exact: true })).toBeVisible({ timeout: 10_000 });

  // The decision stays changeable, and the reply card says why it takes no reply.
  await expect(decision.getByRole('button', 'نشر')).toBeVisible();
  const reply = panel.getByRole('region', 'رد علني');
  await expect(reply.getByText('التقييم مخفي عن الزوار، فلا يُضاف له رد علني.')).toBeVisible();
  await expect(reply.getByRole('button', 'أضف رداً علنياً')).toHaveCount(0);
  await expect(panel.getByRole('list', 'سجل الإدارة')).toContainText('أُخفي: خارج الموضوع');

  // The hide is saved: after a reload the review is under «مخفية» with its reason.
  await app.open('/reviews');
  await showKind(main, 'store');
  await main.getByRole('button', /^مخفية/).tap();
  await expect(queue.getByRole('button').filter({ hasText: SEED.hideReview })).toContainText('مخفي: خارج الموضوع', { timeout: 10_000 });
  // Rama's published product review is neither hidden nor a store rating.
  await expect(queue.getByRole('button').filter({ hasText: SEED.messageReview })).toHaveCount(0);
});

test('the rating filter carries its name and leaves out other ratings, and no store filter is offered', { session: 'admin' }, async ({ app, screen }) => {
  const { main, queue } = await openReviews(app, screen, 'store');
  await expect(main.getByRole('combobox', 'تصفية حسب التقييم')).toBeVisible();
  // Reviews come only from online orders, so they name no branch (owner, 2026-12-18).
  await expect(main.getByRole('combobox', 'تصفية حسب المتجر')).toHaveCount(0);

  // Rama's published store rating has 5 stars; the support rating has 4.
  await main.getByRole('button', /^الكل/).tap();
  await expect(queue.getByRole('button').filter({ hasText: SEED.replyReview })).toBeVisible();
  await main.getByRole('combobox', 'تصفية حسب التقييم').selectOption('5 نجوم');
  await expect(queue.getByRole('button').filter({ hasText: SEED.hiddenReplyReview })).toBeVisible();
  await expect(queue.getByRole('button').filter({ hasText: SEED.replyReview })).toHaveCount(0);
});

test('an admin adds, edits and removes a public reply, and the log keeps each step', { session: 'admin' }, async ({ screen, app }) => {
  const { queue, panel } = await openReviews(app, screen, 'store');
  await queue.getByRole('button').filter({ hasText: SEED.replyReview }).tap();
  await expect(panel).toContainText(SEED.replyReview);
  const reply = panel.getByRole('region', 'رد علني');
  const log = panel.getByRole('list', 'سجل الإدارة');

  await reply.getByRole('button', 'أضف رداً علنياً').tap();
  await reply.getByLabel('أضف رداً علنياً').fill('شكراً لك، يسعدنا أن الدعم كان عند حسن ظنك.');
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
  await expect(reply.getByRole('button', 'أضف رداً علنياً')).toBeVisible();
  await expect(log).toContainText('حُذف الرد العلني');
});

test('an admin messages a customer about their review and opens that conversation later', { session: 'admin' }, async ({ screen, app }) => {
  const { main, queue, panel } = await openReviews(app, screen);
  await main.getByRole('button', /^منشورة/).tap();
  await queue.getByRole('button').filter({ hasText: SEED.messageReview }).tap();
  const contact = panel.getByRole('region', 'تواصل خاص');

  await contact.getByRole('button', 'مراسلة').tap();
  await expect(contact.getByLabel('الموضوع')).toHaveValue('بخصوص تقييمك: Mosaic Mirror');
  await contact.getByLabel('الرسالة').fill('شكراً لتقييمك، هل تحب أن نرسل لك صوراً لمرايا أخرى؟');
  await contact.getByRole('button', 'بدء المحادثة').tap();
  await expect(contact.getByRole('button', 'فتح المحادثة')).toBeVisible({ timeout: 10_000 });

  // The link is saved with the review, so a fresh load still offers the conversation.
  await app.open('/reviews');
  await main.getByRole('button', /^منشورة/).tap();
  await queue.getByRole('button').filter({ hasText: SEED.messageReview }).tap();
  await contact.getByRole('button', 'فتح المحادثة').tap();
  await expect(main.getByText('تقييم المنتج Mosaic Mirror').first()).toBeVisible({ timeout: 10_000 });
  // The message shows in the conversation list and in the open thread.
  await expect(main.getByText('شكراً لتقييمك، هل تحب أن نرسل لك صوراً لمرايا أخرى؟').first()).toBeVisible();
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

  const overdueRow = queue.getByRole('button').filter({ hasText: SEED.noAccountReview });
  await expect(queue.getByRole('button').first()).toContainText(SEED.noAccountReview);
  await expect(overdueRow).toContainText('متأخر 5 ساعات');
  await main.getByRole('button', /^متأخرة/).tap();
  await expect(queue.getByRole('button')).toHaveCount(1);

  // The header counts what awaits a decision in both kinds of review; each kind's chip counts its own.
  const decideCount = async () => Number((await main.getByRole('button', /^تحتاج قراراً/).textContent())?.match(/[0-9]+/)?.[0]);
  const productDecide = await decideCount();
  await showKind(main, 'store');
  await main.getByRole('button', /^متأخرة/).tap();
  await expect(queue.getByRole('button')).toHaveCount(1);
  const storeDecide = await decideCount();
  expect(productDecide).toBeGreaterThan(0);
  expect(storeDecide).toBeGreaterThan(0);
  await expect(main.getByText(countWords('reviewToDecide', productDecide + storeDecide), { exact: true })).toBeVisible();
  // «تحتاج قراراً» holds the overdue review and leaves out a published one.
  await showKind(main, 'product');
  await main.getByRole('button', /^تحتاج قراراً/).tap();
  await expect(overdueRow).toBeVisible();
  await expect(queue.getByRole('button').filter({ hasText: SEED.messageReview })).toHaveCount(0);

  // A review with no customer account offers no conversation and no email, and
  // never publishes itself, so its deadline promises no auto-publish.
  await overdueRow.tap();
  const contact = panel.getByRole('region', 'تواصل خاص');
  await expect(contact.getByText('هذا التقييم غير مرتبط بحساب عميل، فلا يمكن مراسلته.')).toBeVisible();
  await expect(contact.getByRole('button')).toHaveCount(0);
  await expect(panel.getByText('متأخر 5 ساعات')).toBeVisible();
  await expect(panel.getByText(/يُنشر تلقائياً/)).toHaveCount(0);

  await showKind(main, 'store');
  await queue.getByRole('button').filter({ hasText: SEED.replyReview }).tap();
  await expect(panel).toContainText(SEED.replyReview);
  await expect(panel.getByText(/يُنشر تلقائياً بعد يومين/)).toBeVisible();
});

test('a failed decision shows its error in the decision card only', { session: 'admin' }, async ({ screen, app, browser }) => {
  await browser.route('**/api/admin/reviews/*/*/status', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));
  const { queue, panel } = await openReviews(app, screen, 'store');
  await queue.getByRole('button').filter({ hasText: SEED.replyReview }).tap();
  await expect(panel).toContainText(SEED.replyReview);
  const decision = panel.getByRole('region', 'القرار');
  const reply = panel.getByRole('region', 'رد علني');

  await decision.getByRole('button', 'نشر').tap();
  await expect(decision.getByRole('alert').filter({ hasText: 'تعذّر الحفظ. لم يتغير شيء، حاول مرة أخرى.' })).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByText('بانتظار القرار', { exact: true })).toBeVisible();

  await reply.getByRole('button', 'أضف رداً علنياً').tap();
  await expect(reply.getByLabel('أضف رداً علنياً')).toBeVisible();
  await expect(reply.getByText(/تعذّر الحفظ/)).toHaveCount(0);
});

test('a reply written before a review was hidden stays for staff: removable, not editable, editable again once published', { session: 'admin' }, async ({ screen, app }) => {
  const { main, queue, panel } = await openReviews(app, screen, 'store');
  await main.getByRole('button', /^منشورة/).tap();
  await queue.getByRole('button').filter({ hasText: SEED.hiddenReplyReview }).tap();
  await expect(panel).toContainText(SEED.hiddenReplyReview);
  const reply = panel.getByRole('region', 'رد علني');
  const decision = panel.getByRole('region', 'القرار');

  await reply.getByRole('button', 'أضف رداً علنياً').tap();
  await reply.getByLabel('أضف رداً علنياً').fill('شكراً لك، سعدنا بأن التغليف أعجبك.');
  await reply.getByRole('button', 'نشر الرد').tap();
  await expect(reply.getByText('شكراً لك، سعدنا بأن التغليف أعجبك.')).toBeVisible({ timeout: 10_000 });

  await decision.getByRole('button', 'إخفاء').tap();
  await decision.getByRole('radio', 'إساءة').tap();
  await decision.getByRole('button', 'إخفاء التقييم').tap();
  await expect(panel.getByText('مخفي: إساءة', { exact: true })).toBeVisible({ timeout: 10_000 });
  // Owner, 2026-12-10: the reply stays for staff only, can be removed and cannot be edited.
  await expect(reply.getByText('شكراً لك، سعدنا بأن التغليف أعجبك.')).toBeVisible();
  await expect(reply.getByText('التقييم مخفي، فلا يظهر ردّه للزوار.')).toBeVisible();
  await expect(reply.getByRole('button', 'تعديل الرد')).toHaveCount(0);
  await expect(reply.getByRole('button', 'حذف الرد')).toBeVisible();

  await decision.getByRole('button', 'نشر').tap();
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
  await queue.getByRole('button').filter({ hasText: SEED.messageReview }).tap();
  await panel.getByRole('region', 'تواصل خاص').getByRole('button', 'بريد').tap();

  const dialog = screen.getByRole('dialog');
  await expect(dialog.getByRole('heading', 'الرد على التقييم بالبريد الإلكتروني')).toBeVisible();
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
  await expect(screen.getByRole('dialog')).toHaveCount(0);
});

test('the review filters stay in the address, and a typed reply asks before another review replaces it', { session: 'admin' }, async ({ screen, app, browser }) => {
  const { main, queue, panel } = await openReviews(app, screen, 'store');
  await main.getByRole('button', /^الكل/).tap();
  await main.getByRole('combobox', 'تصفية حسب التقييم').selectOption('4 نجوم');
  await expect(queue.getByRole('button').filter({ hasText: SEED.replyReview })).toBeVisible();
  await expect(queue.getByRole('button').filter({ hasText: SEED.hiddenReplyReview })).toHaveCount(0);
  // A reload opens the same list.
  await app.open(await browser.evaluate(() => window.location.pathname + window.location.search));
  await expect(queue.getByRole('button').filter({ hasText: SEED.replyReview })).toBeVisible({ timeout: 10_000 });
  await expect(queue.getByRole('button').filter({ hasText: SEED.hiddenReplyReview })).toHaveCount(0);
  await expect(main.getByRole('button', /^الكل/)).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('combobox', 'تصفية حسب التقييم').selectOption({ value: '' });

  await queue.getByRole('button').filter({ hasText: SEED.replyReview }).tap();
  const reply = panel.getByRole('region', 'رد علني');
  await reply.getByRole('button', 'أضف رداً علنياً').tap();
  await reply.getByLabel('أضف رداً علنياً').fill('شكراً لك، سنعود إليك قريباً.');
  await queue.getByRole('button').filter({ hasText: SEED.hiddenReplyReview }).tap();
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(panel).toContainText(SEED.replyReview);
  await expect(reply.getByLabel('أضف رداً علنياً')).toHaveValue('شكراً لك، سنعود إليك قريباً.');
  await queue.getByRole('button').filter({ hasText: SEED.hiddenReplyReview }).tap();
  await discardTyped(screen);
  await expect(panel).toContainText(SEED.hiddenReplyReview);
});

test('#179 hiding a review asks before it drops the public reply being written', { session: 'admin' }, async ({ screen, app }) => {
  const { main, queue, panel } = await openReviews(app, screen);
  await main.getByRole('button', /^الكل/).tap();
  await queue.getByRole('button').filter({ hasText: SEED.spareReview }).tap();
  await expect(panel).toContainText(SEED.spareReview);
  const reply = panel.getByRole('region', 'رد علني');
  const text = reply.getByRole('textbox');
  await reply.getByRole('button', 'أضف رداً علنياً').tap();
  await text.fill('شكراً لك، سنعود إليك قريباً.');

  const decision = panel.getByRole('region', 'القرار');
  await decision.getByRole('button', 'إخفاء').tap();
  await decision.getByRole('radio', 'خارج الموضوع').tap();
  await decision.getByRole('button', 'إخفاء التقييم').tap();
  // Staying keeps the review as it is, the text and the chosen reason.
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'متابعة التعديل').tap();
  await expect(text).toHaveValue('شكراً لك، سنعود إليك قريباً.');
  await expect(decision.getByRole('radio', 'خارج الموضوع')).toBeChecked();

  await decision.getByRole('button', 'إخفاء التقييم').tap();
  await discardTyped(screen);
  await expect(panel.getByText('مخفي: خارج الموضوع', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(reply.getByText('التقييم مخفي عن الزوار، فلا يُضاف له رد علني.')).toBeVisible();

  // Published again, the reply starts closed. A decision cannot be taken back, so this uses a review
  // no other test reads: review-reply-email and staff-session look for the store's pending one.
  await decision.getByRole('button', 'نشر').tap();
  await expect(reply.getByRole('button', 'أضف رداً علنياً')).toBeVisible({ timeout: 10_000 });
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
  await queue.getByRole('button').filter({ hasText: SEED.replyReview }).tap();
  await expect(panel).toContainText(SEED.replyReview);
  await expect(browser.locator('main article [title="لم يُتخذ قرار خلال 9 أيام فنُشر تلقائياً"]')).toBeVisible();

  const reply = panel.getByRole('region', 'رد علني');
  await reply.getByRole('button', 'أضف رداً علنياً').tap();
  await reply.getByLabel('أضف رداً علنياً').fill('نشكرك على كلماتك الطيبة ونسعد بخدمتك دائماً.');
  await expect(reply.getByLabel('أضف رداً علنياً')).toHaveValue('نشكرك على كلماتك الط');
  await expect(reply.getByText('20 / 20')).toBeVisible();

  // Nothing is sent: a form that kept the old minimum would try, and meet this stand-in.
  await browser.route('**/api/admin/reviews/*/*/reply', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));
  await panel.getByRole('region', 'تواصل خاص').getByRole('button', 'بريد').tap();
  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel('نص الرد').fill('شكراً جزيلاً على تقييمك الكريم');
  await dialog.getByRole('button', 'إرسال الرد').tap();
  await expect(dialog.getByRole('alert').filter({ hasText: 'يجب أن يحتوي الرد على 40 حرفاً على الأقل' })).toBeVisible();
  await dialog.getByRole('button', 'إلغاء').tap();
  await discardTyped(screen);

  const contact = panel.getByRole('region', 'تواصل خاص');
  await contact.getByRole('button', 'مراسلة').tap();
  await contact.getByLabel('الموضوع').fill('سؤال عن تجربتك مع المتجر');
  await expect(contact.getByLabel('الموضوع')).toHaveValue('سؤال عن تجرب');
  await contact.getByLabel('الرسالة').fill('شكراً لتقييمك، هل تحب أن نتواصل معك بخصوص طلبك؟');
  await expect(contact.getByLabel('الرسالة')).toHaveValue('شكراً لتقييمك، هل تحب أن نتواص');
});
