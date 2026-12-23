import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Screen } from 'e2e';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php: Rama Ali
// received the Mosaic Mirror (on the shop's second page); her published review
// of it, with the store's reply, and her published store rating are public. The
// catalog's sample reviews have no customer, so they never show (ADR 0031).
// The other customers here have their own orders and products, so no test
// changes what another one reads:
// - E2EHomeHighlightsSeeder.php: three more store ratings with text, for the home page limit;
// - E2EReviewEditSeeder.php: Lina received a Wall Hanging and reviewed it;
// - E2ECustomerReviewSeeder.php: Nour's Gift Basket review is hidden for personal
//   data, under a store reply written before it was hidden, and her Ceramic Vase
//   is not reviewed yet; Sami has not rated the store
//   for his delivered order, so the store rating prompt asks him.
const MIRROR = { name: 'Mosaic Mirror', page: 'الصفحة 2' };
const RAMA_REVIEW = 'المرآة أجمل من الصور، والتغليف محكم ووصلت سليمة.';
const RAMA_REPLY = 'سعدنا بأن المرآة وصلتك سليمة، شكراً لثقتك بنا.';
const RAMA_STORE_RATING = 'Excellent quality and packaging.';
const EDITED_PRODUCT = { name: 'Wall Hanging' };
const EDITED_REVIEW = 'ألوان المعلقة دافئة كما في الصور.';
const HIDDEN_PRODUCT = { name: 'Gift Basket' };
const HIDDEN_REVIEW = 'رقم هاتفي للتواصل معي: 0999777771';
const HIDDEN_REVIEW_REPLY = 'شكراً لك، سنتواصل معك على رقمك قريباً.';
const UNREVIEWED_PRODUCT = { name: 'Ceramic Vase' };
const PENDING_FEEDBACK = '**/api/customers/store-feedback/pending';

type Customer = 'customer' | 'stockCheckout' | 'reviewEdit' | 'reviewStates' | 'storeFeedback';

async function fillSignInForm(screen: Screen, credential: Customer) {
  const customer = credentials.user(credential);
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
}

async function signIn(screen: Screen, credential: Customer) {
  const header = screen.getByRole('banner');
  await header.getByRole('button', 'الدخول قائمة الحساب').tap();
  await header.getByRole('link', 'تسجيل الدخول').tap();
  await fillSignInForm(screen, credential);
  await expect(header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/)).toBeVisible({ timeout: 10_000 });
}

async function openProduct(screen: Screen, product: { name: string; page?: string }) {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  if (product.page) {
    await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
    await main.getByRole('button', product.page).tap();
    await main.getByRole('list', 'المنتجات').getByRole('link', product.name).tap();
  } else {
    await header.getByRole('searchbox', 'البحث').press('Enter');
    await main.getByLabel('ابحث عن منتج').fill(product.name);
    await main.getByRole('button', 'بحث').tap();
    await main.getByRole('link', product.name).tap();
  }
  await expect(main.getByRole('heading', product.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
}

function reviewsSection(screen: Screen) {
  return screen.getByRole('main').getByRole('region', /^تقييمات العملاء/);
}

test('the home page shows store ratings from customers instead of invented testimonials', async ({ app, screen }) => {
  const testimonials = screen.getByRole('main').getByRole('region', 'آراء عملائنا');

  await app.open('/');
  await expect(testimonials.getByText(RAMA_STORE_RATING, { exact: false })).toBeVisible({ timeout: 10_000 });
  await expect(testimonials.getByRole('heading', 'آراء عملائنا')).toBeVisible();
  await expect(testimonials.getByText('Rama A.')).toBeVisible();
  await expect(screen.getByText('Sarah Mueller')).toHaveCount(0);
});

// #254: E2EHomeHighlightsSeeder adds three older published store ratings with text beside
// Rama's, so four are eligible and the home page shows the latest three.
test('the home page shows only the three latest store ratings', async ({ app, screen }) => {
  const testimonials = screen.getByRole('main').getByRole('region', 'آراء عملائنا');

  await app.open('/');
  await expect(testimonials.getByText(RAMA_STORE_RATING, { exact: false })).toBeVisible({ timeout: 10_000 });
  await expect(testimonials.getByRole('article')).toHaveCount(3);
  await expect(testimonials.getByText('وصل الطلب في موعده.', { exact: false })).toBeVisible();
  await expect(testimonials.getByText('خدمة لطيفة وسريعة.', { exact: false })).toBeVisible();
  await expect(testimonials.getByText('تعامل جيد.', { exact: false })).toHaveCount(0);
});

test('the home page hides the store ratings section when its request fails', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/store-feedback/highlights', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));

  const refused = browser.waitForResponse('**/api/customers/store-feedback/highlights');
  await app.open('/');
  expect((await refused).status).toBe(500);
  await expect(main.getByRole('region', 'آراء عملائنا')).toHaveCount(0);
  await expect(main.getByText('Server Error')).toHaveCount(0);
});

test('the home page names its store ratings section in English too', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  const testimonials = screen.getByRole('main').getByRole('region', 'What our customers say');

  await app.open('/');
  await expect(testimonials.getByRole('heading', 'What our customers say')).toBeVisible({ timeout: 10_000 });
  await expect(testimonials.getByText(RAMA_STORE_RATING, { exact: false })).toBeVisible();
});

test('a product page lists its published reviews, and its header and summary show the same average', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const reviews = reviewsSection(screen);

  await app.open('/');
  await openProduct(screen, MIRROR);

  const ramaReview = reviews.getByRole('article').filter({ hasText: RAMA_REVIEW });
  await expect(ramaReview).toBeVisible({ timeout: 10_000 });
  await expect(ramaReview.getByText('Rama A.')).toBeVisible();
  await expect(reviews.getByRole('article')).toHaveCount(1);
  await expect(reviews.getByText('Beautiful craftsmanship and premium finish.')).toHaveCount(0);
  await expect(main.getByText('أحمد الشامي')).toHaveCount(0);

  // The header and the summary read the same load: one review, average 5.0.
  await expect(main.getByRole('link', 'تقييم واحد')).toBeVisible();
  await expect(reviews.getByText('تقييم واحد', { exact: true })).toBeVisible();
  await expect(main.getByText('5.0', { exact: true })).toHaveCount(2);
  await expect(main.getByText('(48)', { exact: true })).toHaveCount(0);
  await expect(reviews.getByText('التقييمات من عملاء استلموا طلباتهم فقط، ونراجع كل تقييم وننشر الإيجابي والسلبي على السواء')).toBeVisible();

  // The store's reply stays folded until asked for.
  await expect(ramaReview.getByText(RAMA_REPLY)).toHaveCount(0);
  await ramaReview.getByRole('button', 'عرض ردّ المتجر').tap();
  await expect(ramaReview.getByText(RAMA_REPLY)).toBeVisible();
  await expect(ramaReview.getByText('ردّ Damascene Art', { exact: true })).toBeVisible();

  // A star count with no reviews offers nothing to filter by.
  await expect(reviews.getByRole('button', 'نجمة واحدة: 0')).toBeDisabled();
});

test('the distribution asks the server for one star count, past the reviews the page lists', async ({ app, browser, screen }) => {
  const reviews = reviewsSection(screen);
  // Stand-in server: the seed gives each product at most one public review. It
  // answers ?rating= as the API does, and its unfiltered list stops before the
  // older 3-star review, as a long list stops at its cap.
  const stub = [
    { author: 'Hala S.', rating: 5, text: 'إطار متين ونقش دقيق.', submitted_at: '2026-12-08T10:00:00+00:00', reply: null },
    { author: 'Maya T.', rating: 5, text: 'أجمل من الصور.', submitted_at: '2026-12-07T10:00:00+00:00', reply: null },
    { author: 'Karim D.', rating: 3, text: 'جميلة لكن التوصيل تأخر.', submitted_at: '2026-12-06T10:00:00+00:00', reply: null },
  ];
  await browser.route('**/api/customers/products/*/reviews*', (route) => {
    const url = new URL(route.request.url);
    if (route.request.method !== 'GET' || url.pathname.endsWith('/mine')) return route.fallback();
    const rating = Number(url.searchParams.get('rating'));
    return route.fulfill({
      status: 200,
      json: {
        data: {
          summary: { average: 4.3, count: 3, distribution: { 5: 2, 4: 0, 3: 1, 2: 0, 1: 0 } },
          reviews: rating ? stub.filter((review) => review.rating === rating) : stub.slice(0, 2),
        },
      },
    });
  });

  await app.open('/');
  await openProduct(screen, MIRROR);
  await expect(reviews.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await expect(reviews.getByText('جميلة لكن التوصيل تأخر.')).toHaveCount(0);

  await reviews.getByRole('button', '3 نجوم: 1').tap();
  await expect(reviews.getByText(/تقييمات 3 نجوم فقط/)).toBeVisible();
  await expect(reviews.getByRole('article')).toHaveCount(1, { timeout: 10_000 });
  await expect(reviews.getByText('جميلة لكن التوصيل تأخر.')).toBeVisible();

  await reviews.getByRole('button', '5 نجوم: 2').tap();
  await expect(reviews.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await expect(reviews.getByText('جميلة لكن التوصيل تأخر.')).toHaveCount(0);

  await reviews.getByRole('button', 'عرض الكل').tap();
  await expect(reviews.getByText(/نجوم فقط/)).toHaveCount(0);
  await expect(reviews.getByRole('article')).toHaveCount(2);
});

test('a visitor signs in from the review panel and comes back to their own review', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await openProduct(screen, MIRROR);
  const signedOut = main.getByRole('region', 'أضف تقييمك');
  await expect(signedOut.getByText('سجّل دخولك لتقيّم هذا المنتج إن كنت استلمته.')).toBeVisible({ timeout: 10_000 });
  await signedOut.getByRole('button', 'تسجيل الدخول').tap();

  await fillSignInForm(screen, 'customer');
  await expect(browser).toHaveURL(/\/products\/\d+#your-review$/, { timeout: 10_000 });
  const own = main.getByRole('region', 'تقييمك');
  await expect(own.getByText('منشور', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(own).toBeFocused();
  await expect(own.getByText(RAMA_REVIEW)).toBeVisible();
  await expect(own.getByText('تقييمك منشور ويراه الزوار. تعديله يعيده إلى المراجعة.')).toBeVisible();
  await expect(own.getByText(RAMA_REPLY)).toBeVisible();
});

test('a product page offers a retry when the customer\'s own review fails to load', { session: 'customer' }, async ({ app, browser, screen }) => {
  const mine = '**/api/customers/products/*/reviews/mine';
  await browser.route(mine, (route) => route.fulfill({ status: 500, json: {} }));
  await app.open('/');
  await openProduct(screen, MIRROR);
  const failure = screen.getByRole('main').getByRole('alert').filter({ hasText: 'تعذّر تحميل تقييمك' });
  await expect(failure.getByRole('heading', 'تعذّر تحميل تقييمك')).toBeVisible({ timeout: 10_000 });
  await browser.unroute(mine);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(screen.getByRole('main').getByRole('region', 'تقييمك').getByText(RAMA_REVIEW)).toBeVisible({ timeout: 10_000 });
});

test('a product page offers a retry when its reviews fail to load', async ({ app, browser, screen }) => {
  const reviews = reviewsSection(screen);
  await browser.route('**/api/customers/products/*/reviews', (route) => (
    route.request.method === 'GET' ? route.fulfill({ status: 500, json: { message: 'Server Error' } }) : route.fallback()
  ));

  await app.open('/');
  await openProduct(screen, MIRROR);
  const failed = reviews.getByRole('alert');
  await expect(failed.getByRole('heading', 'تعذّر تحميل التقييمات')).toBeVisible({ timeout: 10_000 });
  await expect(failed.getByText('تحقق من اتصالك ثم أعد المحاولة.')).toBeVisible();

  await browser.unroute('**/api/customers/products/*/reviews');
  await failed.getByRole('button', 'إعادة المحاولة').tap();
  await expect(reviews.getByRole('article').filter({ hasText: RAMA_REVIEW })).toBeVisible({ timeout: 10_000 });
  await expect(reviews.getByRole('alert')).toHaveCount(0);
});

test('a customer who has not received the product is told when they can review it', async ({ app, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await signIn(screen, 'stockCheckout');
  await openProduct(screen, MIRROR);
  const own = main.getByRole('region', 'أضف تقييمك');
  await expect(own.getByText('التقييم بعد الاستلام')).toBeVisible({ timeout: 10_000 });
  await expect(own.getByText('يمكنك تقييم هذا المنتج بعد استلام طلب يحتويه.')).toBeVisible();
  await expect(own.getByRole('button', 'إرسال التقييم')).toHaveCount(0);
  await expect(reviewsSection(screen).getByRole('article')).toHaveCount(1);
});

test('a customer who received the product sends a review, and it waits for moderation', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await signIn(screen, 'reviewStates');
  await openProduct(screen, UNREVIEWED_PRODUCT);
  const form = main.getByRole('region', 'أضف تقييمك');
  await expect(form.getByRole('button', 'إرسال التقييم')).toBeVisible({ timeout: 10_000 });

  await form.getByRole('button', 'إرسال التقييم').tap();
  await expect(form.getByRole('alert').filter({ hasText: 'اختر عدد النجوم قبل الإرسال.' })).toBeVisible();

  // The stars answer the arrow keys; in Arabic, left adds a star.
  await form.getByRole('radio').first().focus();
  for (let press = 0; press < 5; press += 1) await browser.keyboard.press('ArrowLeft');
  await browser.keyboard.press('ArrowRight');
  const fourStars = form.getByRole('radio', '4 نجوم, جيد جداً');
  await expect(fourStars).toBeChecked();
  await expect(fourStars).toBeFocused();
  await form.getByLabel('رأيك في المنتج (اختياري)').fill('المزهرية أنيقة ولونها هادئ.');

  // While the review is on its way, the form says so and takes no second send.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await browser.route('**/api/customers/products/*/reviews', async (route) => {
    if (route.request.method !== 'POST') return route.fallback();
    await held;
    return route.continue();
  });
  await form.getByRole('button', 'إرسال التقييم').tap();
  const sending = form.getByRole('button', 'جارٍ الإرسال…');
  await expect(sending).toBeVisible();
  await expect(sending).toBeDisabled();
  await expect(form.getByLabel('رأيك في المنتج (اختياري)')).toBeDisabled();
  release();

  const own = main.getByRole('region', 'تقييمك');
  await expect(own.getByText('وصلنا تقييمك، شكراً لك')).toBeVisible({ timeout: 10_000 });
  await expect(own.getByText('بانتظار المراجعة', { exact: true })).toBeVisible();
  await expect(own.getByText('المزهرية أنيقة ولونها هادئ.')).toBeVisible();
  // A pending review is not public yet.
  await expect(reviewsSection(screen).getByText('لا تقييمات لهذا المنتج بعد')).toBeVisible({ timeout: 10_000 });

  await browser.reload();
  await expect(main.getByRole('heading', UNREVIEWED_PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(own.getByText('بانتظار المراجعة', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(own.getByText('وصلنا تقييمك، شكراً لك')).toHaveCount(0);
});

test('a customer sees why staff hid their review, with their text unchanged', async ({ app, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await signIn(screen, 'reviewStates');
  await openProduct(screen, HIDDEN_PRODUCT);
  const own = main.getByRole('region', 'تقييمك');
  await expect(own.getByText('مخفي', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(own.getByText('أخفينا تقييمك لهذا السبب: «بيانات شخصية». لم نغيّر شيئاً من نصك، ويمكنك تعديله وإرساله من جديد.')).toBeVisible();
  await expect(own.getByText(HIDDEN_REVIEW)).toBeVisible();
  // Staff replied before hiding it; that reply stays with staff (ADR 0031).
  await expect(main.getByText(HIDDEN_REVIEW_REPLY)).toHaveCount(0);
  await expect(reviewsSection(screen).getByRole('article')).toHaveCount(0);

  await own.getByRole('button', 'تعديل تقييمك').tap();
  await expect(own.getByLabel('رأيك في المنتج (اختياري)')).toHaveValue(HIDDEN_REVIEW);
  await own.getByRole('button', 'إلغاء').tap();
  await expect(own.getByText('مخفي', { exact: true })).toBeVisible();
});

test('a customer who received the product edits her review and it goes back to moderation', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const reviews = reviewsSection(screen);

  await app.open('/');
  await signIn(screen, 'reviewEdit');
  await openProduct(screen, EDITED_PRODUCT);
  await expect(reviews.getByRole('article').filter({ hasText: EDITED_REVIEW })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('link', 'تقييم واحد')).toBeVisible();

  const own = main.getByRole('region', 'تقييمك');
  await expect(own.getByText('منشور', { exact: true })).toBeVisible({ timeout: 10_000 });
  await own.getByRole('button', 'تعديل تقييمك').tap();
  await expect(own.getByLabel('رأيك في المنتج (اختياري)')).toHaveValue(EDITED_REVIEW);
  await own.getByRole('radio', '4 نجوم, جيد جداً').tap();
  await own.getByLabel('رأيك في المنتج (اختياري)').fill('بعد أسبوع ظهر خدش صغير في الإطار.');
  await own.getByRole('button', 'إرسال التعديل').tap();
  await expect(own.getByText('وصلنا تقييمك، شكراً لك')).toBeVisible({ timeout: 10_000 });
  await expect(own.getByText('بانتظار المراجعة', { exact: true })).toBeVisible();

  // An edit is reviewed again, so neither the old text nor the new one is public.
  await expect(reviews.getByText('لا تقييمات لهذا المنتج بعد')).toBeVisible({ timeout: 10_000 });
  await expect(reviews.getByRole('article')).toHaveCount(0);
  await expect(main.getByText('لم تُقيَّم بعد', { exact: true })).toHaveCount(2);
});

// #252 round 5 (owner): on desktop the card sits at the physical bottom-right in both
// languages, stacked just above the chat button, and hides while the chat is open; the
// bottom-left is for toasts.
test('on desktop the store rating card sits bottom-right above the chat button and hides while the chat is open', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await signIn(screen, 'storeFeedback');

  const place = () => browser.evaluate(() => {
    const rect = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
    };
    return {
      width: window.innerWidth,
      card: rect(document.querySelector('aside[aria-label="تقييم المتجر لهذا الطلب"], aside[aria-label="Store rating for this order"]')),
      fab: rect(document.getElementById('chatbot-fab')),
    };
  });

  for (const language of ['ar', 'en']) {
    const english = language === 'en';
    if (english) {
      await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
      await app.open('/');
    }
    const prompt = screen.getByRole('complementary', english ? 'Store rating for this order' : 'تقييم المتجر لهذا الطلب');
    await expect(prompt).toBeVisible({ timeout: 10_000 });
    await browser.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));
    const { width, card, fab } = await place();
    expect(width - card.right).toBeLessThan(40);
    expect(card.left).toBeGreaterThan(width / 2);
    expect(card.bottom).toBeLessThanOrEqual(fab.top);
    expect(fab.top - card.bottom).toBeLessThan(40);

    await screen.getByRole('button', english ? 'Smart assistant, Damascene Art' : 'المساعد الذكي، Damascene Art').tap();
    const chat = screen.getByRole('dialog', english ? 'Smart assistant window' : 'نافذة المساعد الذكي');
    await expect(chat).toBeVisible();
    await expect(prompt).toHaveCount(0);
    await chat.getByRole('button', english ? 'Close' : 'إغلاق').tap();
    await expect(prompt).toBeVisible();
  }
});

test('the store rating prompt asks on any page but the cart, confirmation and product pages, «ليس الآن» outlasts a reload, and «طلباتي» still rates the order', async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const prompt = screen.getByRole('complementary', 'تقييم المتجر لهذا الطلب');

  await app.open('/');
  await signIn(screen, 'storeFeedback');
  await expect(prompt).toBeVisible({ timeout: 10_000 });
  await expect(prompt).toContainText(/كيف كان تعاملك مع Damascene Art في طلب ORD-\d{8}-\d{4}/);
  await expect(prompt.getByText('تقييم لخدمتنا (التواصل والتغليف والتوصيل).')).toBeVisible();
  await expect(prompt.getByText('المنتجات تُقيَّم من صفحاتها.')).toBeVisible();

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
  await expect(main.getByRole('list', 'المنتجات')).toBeVisible({ timeout: 10_000 });
  await expect(prompt).toBeVisible();

  // The cart never shows it, though the pending order has loaded: leaving the
  // cart shows it again.
  let pending = browser.waitForResponse(PENDING_FEEDBACK);
  await app.open('/cart');
  await pending;
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });
  await expect(prompt).toHaveCount(0);
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
  await expect(prompt).toBeVisible({ timeout: 10_000 });

  // Nor the confirmation page.
  pending = browser.waitForResponse(PENDING_FEEDBACK);
  await app.open('/confirmation');
  await pending;
  await expect(main.getByText('تجد كل طلباتك في صفحة طلباتي.')).toBeVisible({ timeout: 10_000 });
  await expect(prompt).toHaveCount(0);

  // Nor a product page, where it would cover the review form (owner, #96).
  await openProduct(screen, MIRROR);
  await expect(reviewsSection(screen)).toBeVisible({ timeout: 10_000 });
  await expect(prompt).toHaveCount(0);
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
  await expect(prompt).toBeVisible({ timeout: 10_000 });

  // «ليس الآن» closes it for this order, also after a full reload.
  await prompt.getByRole('button', 'ليس الآن').last().tap();
  await expect(prompt).toHaveCount(0);
  pending = browser.waitForResponse(PENDING_FEEDBACK);
  await app.open('/orders');
  await pending;
  const rateAction = main.getByRole('button', 'قيّم تعاملك مع المتجر');
  await expect(rateAction).toBeVisible({ timeout: 10_000 });
  await expect(prompt).toHaveCount(0);

  // The order's row opens the same prompt.
  await rateAction.tap();
  await expect(prompt).toBeVisible();
  await prompt.getByRole('radio', '5 نجوم, ممتاز').tap();
  await prompt.getByLabel('كلمة سريعة (اختياري)').fill('تغليف أنيق وتوصيل في موعده.');
  await prompt.getByRole('button', 'إرسال').tap();
  await expect(prompt.getByText('شكراً لك! وصلنا تقييمك وننشره بعد المراجعة.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('تقييمك للمتجر')).toBeVisible();
  await expect(main.getByText('بانتظار المراجعة', { exact: true })).toBeVisible();
  await prompt.getByRole('button', 'إغلاق').tap();
  await expect(prompt).toHaveCount(0);

  await app.open('/orders');
  await expect(main.getByText('تقييمك للمتجر')).toBeVisible({ timeout: 10_000 });
  await expect(rateAction).toHaveCount(0);
});

test('«تقييماتي» lists product reviews and store ratings side by side, and opens a review to edit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productReviews = main.getByRole('region', /^تقييمات المنتجات/);
  const storeRatings = main.getByRole('region', /^تقييماتي للمتجر/);

  await app.open('/reviews');
  await expect(main.getByRole('heading', 'تقييماتي', { level: 1, exact: true })).toBeVisible({ timeout: 10_000 });
  const mirror = productReviews.getByRole('article').filter({ hasText: 'Mosaic Mirror' });
  await expect(mirror).toBeVisible({ timeout: 10_000 });
  await expect(mirror.getByText('منشور', { exact: true })).toBeVisible();
  await expect(mirror.getByText(RAMA_REVIEW)).toBeVisible();
  await expect(mirror.getByText(RAMA_REPLY)).toBeVisible();
  const storeRating = storeRatings.getByRole('article');
  await expect(storeRating).toHaveCount(1);
  await expect(storeRating.getByRole('heading', /^الطلب ORD-\d{8}-\d{4}/)).toBeVisible();
  await expect(storeRating.getByText(RAMA_STORE_RATING)).toBeVisible();
  await expect(storeRating.getByRole('link', 'عرض الطلب')).toHaveAttribute('href', /^\/orders\b/);

  await mirror.getByRole('button', 'تعديل التقييم').tap();
  await expect(browser).toHaveURL(/\/products\/\d+#your-review$/, { timeout: 10_000 });
  await expect(main.getByRole('region', 'تقييمك')).toBeFocused({ timeout: 10_000 });
});

test('«تقييماتي» says so when a customer has no reviews yet', async ({ app, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await signIn(screen, 'stockCheckout');
  await main.getByRole('button', /^تقييماتي\s*0$/).tap();
  await expect(main.getByText('لا تقييمات بعد', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'طلباتي')).toBeVisible();
});

test('«تقييماتي» offers a retry when the reviews fail to load', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.route('**/api/customers/reviews/mine', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));
  await app.open('/reviews');
  const failure = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل تقييماتك' });
  await expect(failure.getByRole('heading', 'تعذّر تحميل تقييماتك')).toBeVisible({ timeout: 10_000 });

  await browser.unroute('**/api/customers/reviews/mine');
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('region', /^تقييمات المنتجات/).getByRole('article').filter({ hasText: 'Mosaic Mirror' })).toBeVisible({ timeout: 10_000 });
});

test('the review screens take their text limits and moderation periods from the server', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const prompt = screen.getByRole('complementary', 'تقييم المتجر لهذا الطلب');
  // Stand-ins unlike the real rules (2000 and 500 characters, 72 hours, 7 days).
  const rules = { product_text_max: 20, store_text_max: 10, decision_hours: 48, auto_publish_days: 9 };
  const pendingNote = 'نراجع تقييمك خلال 48 ساعة، وإن لم نبتّ فيه خلال 9 أيام يُنشر تلقائياً. تعديله يعيده إلى المراجعة من جديد.';
  // Rama's mirror review is published, so the stand-ins mark it pending to show its note.
  await browser.route('**/api/customers/reviews/mine', async (route) => {
    const body = await (await route.fetch()).json();
    body.data.rules = rules;
    body.data.product_reviews = body.data.product_reviews.map((review) => ({ ...review, status: 'pending' }));
    await route.fulfill({ status: 200, json: body });
  });
  await browser.route('**/api/customers/products/*/reviews/mine', async (route) => {
    const body = await (await route.fetch()).json();
    body.data.rules = rules;
    body.data.review = { ...body.data.review, status: 'pending' };
    await route.fulfill({ status: 200, json: body });
  });
  // Rama has rated her orders, so a stand-in order brings up the prompt; nothing is sent.
  await browser.route(PENDING_FEEDBACK, (route) => route.fulfill({
    status: 200,
    json: { data: { order: { id: 990001, order_number: 'ORD-20261201-0001' }, rules } },
  }));

  await app.open('/reviews');
  await expect(prompt).toBeVisible({ timeout: 10_000 });
  await prompt.getByRole('radio', '5 نجوم, ممتاز').tap();
  const note = prompt.getByLabel('كلمة سريعة (اختياري)');
  await note.fill('تغليف أنيق وتوصيل في موعده.');
  await expect(note).toHaveValue('تغليف أنيق');
  await prompt.getByRole('button', 'ليس الآن').last().tap();

  const mirror = main.getByRole('region', /^تقييمات المنتجات/).getByRole('article').filter({ hasText: 'Mosaic Mirror' });
  await expect(mirror.getByText(pendingNote)).toBeVisible({ timeout: 10_000 });

  await mirror.getByRole('button', 'تعديل التقييم').tap();
  const own = main.getByRole('region', 'تقييمك');
  await expect(own.getByText(pendingNote)).toBeVisible({ timeout: 10_000 });
  await own.getByRole('button', 'تعديل تقييمك').tap();
  const text = own.getByLabel('رأيك في المنتج (اختياري)');
  await text.fill(RAMA_REVIEW);
  await expect(text).toHaveValue('المرآة أجمل من الصور');
  await expect(own.getByText('20 / 20')).toBeVisible();
});
