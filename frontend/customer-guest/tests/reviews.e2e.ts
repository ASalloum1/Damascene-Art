import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { signInAs } from './support/account.ts';
import { customerRequest } from './support/customer-api.ts';
import { accountButton, goTo } from './support/header.ts';
import { ratingTag, ratingWindow, receipt } from './support/orders.ts';
import { productLink } from './support/shop.ts';
import { still } from './support/still.ts';
import { trouble } from './support/toast.ts';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php: Rama Ali
// received the Mosaic Mirror; her published review of it, with the store's
// reply, and her published store rating are public. The catalog's sample
// reviews have no customer, so they never show (ADR 0031).
// The other customers here have their own orders and products, so no test
// changes what another one reads:
// - E2EHomeHighlightsSeeder.php: three more store ratings with text, for the home page limit;
// - E2EReviewEditSeeder.php: Lina received a Wall Hanging and reviewed it;
// - E2ECustomerReviewSeeder.php: Nour's Gift Basket review is hidden for personal
//   data, under a store reply written before it was hidden, and her Ceramic Vase
//   is not reviewed yet; Sami has not rated the store
//   for his delivered order, so the store rating question asks him.
const MIRROR = 'Mosaic Mirror';
const RAMA_REVIEW = 'المرآة أجمل من الصور، والتغليف محكم ووصلت سليمة.';
const RAMA_REPLY = 'سعدنا بأن المرآة وصلتك سليمة، شكراً لثقتك بنا.';
const RAMA_STORE_RATING = 'Excellent quality and packaging.';
const EDITED_PRODUCT = 'Wall Hanging';
const EDITED_REVIEW = 'ألوان المعلقة دافئة كما في الصور.';
const HIDDEN_PRODUCT = 'Gift Basket';
const HIDDEN_REVIEW = 'رقم هاتفي للتواصل معي: 0999777771';
const HIDDEN_REVIEW_REPLY = 'شكراً لك، سنتواصل معك على رقمك قريباً.';
const UNREVIEWED_PRODUCT = 'Ceramic Vase';
const PENDING_FEEDBACK = '**/api/customers/store-feedback/pending';
const PUBLISHED_NOTE = 'تقييمك منشور ويراه الزوار. تعديله يعيده إلى المراجعة.';
const THANKS = 'شكراً لك! وصلنا تقييمك وننشره بعد المراجعة.';

type Customer = 'customer' | 'stockCheckout' | 'reviewEdit' | 'reviewStates' | 'storeFeedback';

async function signIn(app: App, screen: Screen, name: Customer) {
  await app.open('/login');
  await signInAs(screen, name);
  await expect(accountButton(screen)).toBeVisible({ timeout: 10_000 });
}

async function openProduct(app: App, screen: Screen, name: string) {
  const main = screen.getByRole('main');
  await app.open(`/search?q=${encodeURIComponent(name)}`);
  await productLink(main, name).tap();
  await expect(main.getByRole('heading', name, { level: 1 })).toBeVisible({ timeout: 10_000 });
}

/** The opinions about the open product (src/parts/Reviews.tsx), each on a sheet of its own. */
const opinions = (browser: Browser) => browser.locator('#reviews');
const sheets = (browser: Browser) => browser.locator('#reviews .hw-one');
/** The customer's own review of the open product, or the way to write one (src/said/Own.tsx). */
const own = (browser: Browser) => browser.locator('#your-review');
/** The star that a finger meets lies over the radio button itself, so its label is pressed. */
const star = (browser: Browser, within: string, stars: number) => browser.locator(`${within} label`).filter({ hasText: new RegExp(`^${stars} نجوم`) });
/** A product on «تقييماتي», and a rating of the store there. */
const myReview = (screen: Screen, name: string) => screen.getByRole('main').getByRole('article', name);
const myStoreRatings = (screen: Screen) => screen.getByRole('main').getByRole('region', 'عن تعاملك مع المتجر').getByRole('listitem');
const testimonials = (screen: Screen, name = 'آراء عملائنا') => screen.getByRole('main').getByRole('region', name);

test('the home page shows store ratings from customers instead of invented testimonials', async ({ app, screen }) => {
  await app.open('/');
  await expect(testimonials(screen).getByText(RAMA_STORE_RATING, { exact: false })).toBeVisible({ timeout: 10_000 });
  await expect(testimonials(screen).getByRole('heading', 'آراء عملائنا')).toBeVisible();
  await expect(testimonials(screen).getByText('Rama A.')).toBeVisible();
  await expect(screen.getByText('Sarah Mueller')).toHaveCount(0);
});

// #254: E2EHomeHighlightsSeeder adds three older published store ratings with text beside
// Rama's, so four are eligible and the home page shows the latest three.
test('the home page shows only the three latest store ratings', async ({ app, screen }) => {
  await app.open('/');
  await expect(testimonials(screen).getByText(RAMA_STORE_RATING, { exact: false })).toBeVisible({ timeout: 10_000 });
  await expect(testimonials(screen).getByRole('listitem')).toHaveCount(3);
  await expect(testimonials(screen).getByText('وصل الطلب في موعده.', { exact: false })).toBeVisible();
  await expect(testimonials(screen).getByText('خدمة لطيفة وسريعة.', { exact: false })).toBeVisible();
  await expect(testimonials(screen).getByText('تعامل جيد.', { exact: false })).toHaveCount(0);
});

test('the home page hides the store ratings section when its request fails', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/store-feedback/highlights', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));

  const refused = browser.waitForResponse('**/api/customers/store-feedback/highlights');
  await app.open('/');
  expect((await refused).status).toBe(500);
  await expect(main.getByRole('heading', 'أعجبتك المرآة نفسها؟')).toBeVisible();
  await expect(testimonials(screen)).toHaveCount(0);
  await expect(main.getByText('Server Error')).toHaveCount(0);
});

test('the home page names its store ratings section in English too', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    if (location.origin !== 'null') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  const section = testimonials(screen, 'What our customers say');

  await app.open('/');
  await expect(section.getByRole('heading', 'What our customers say')).toBeVisible({ timeout: 10_000 });
  await expect(section.getByText(RAMA_STORE_RATING, { exact: false })).toBeVisible();
});

test('a product page lists its published reviews, and its top and its summary show the same average', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await openProduct(app, screen, MIRROR);

  const ramaReview = sheets(browser).filter({ hasText: RAMA_REVIEW });
  await expect(ramaReview).toBeVisible({ timeout: 10_000 });
  await expect(ramaReview.getByText('Rama A.')).toBeVisible();
  await expect(sheets(browser)).toHaveCount(1);
  await expect(main.getByText('Beautiful craftsmanship and premium finish.')).toHaveCount(0);
  await expect(main.getByText('أحمد الشامي')).toHaveCount(0);

  // Both read the same load: one review, five stars.
  await expect(main.getByRole('link', /^5 من 5 \(تقييم واحد\)$/)).toBeVisible();
  await expect(opinions(browser).getByText(/^5 من 5$/)).toBeVisible();
  await expect(opinions(browser).getByText('تقييم واحد', { exact: true })).toBeVisible();
  await expect(opinions(browser).getByText('التقييمات من عملاء استلموا طلباتهم فقط، ونراجع كل تقييم وننشر الإيجابي والسلبي على السواء.')).toBeVisible();

  // The store's answer stands under the review, with the store's name.
  await expect(ramaReview.getByText(RAMA_REPLY)).toBeVisible();
  await expect(ramaReview.getByText('Damascene Art', { exact: true })).toBeVisible();

  // One review is read at once: there is nothing to filter.
  await expect(opinions(browser).getByRole('list', 'التقييمات حسب عدد النجوم')).toHaveCount(0);
});

test('the bars ask the server for one star count, past the reviews the page lists', async ({ app, browser, screen }) => {
  // Stand-in server: the seed gives each product at most one public review. It
  // answers ?rating= as the API does, and its unfiltered list stops before the
  // older 3-star review, as a long list stops at its cap.
  const review = (author: string, rating: number, text: string, day: string) => ({ author, rating, text, submitted_at: `2026-12-${day}T10:00:00+00:00`, reply: null });
  const stub = [
    review('Hala S.', 5, 'إطار متين ونقش دقيق.', '08'), review('Maya T.', 5, 'أجمل من الصور.', '07'),
    review('Nada K.', 5, 'هدية موفقة.', '06'), review('Omar F.', 4, 'جميلة وثقيلة.', '05'),
    review('Karim D.', 3, 'جميلة لكن التوصيل تأخر.', '04'),
  ];
  await browser.route('**/api/customers/products/*/reviews*', (route) => {
    const url = new URL(route.request.url);
    if (route.request.method !== 'GET' || url.pathname.endsWith('/mine')) return route.fallback();
    const rating = Number(url.searchParams.get('rating'));
    return route.fulfill({
      status: 200,
      json: {
        data: {
          summary: { average: 4.4, count: 5, distribution: { 5: 3, 4: 1, 3: 1, 2: 0, 1: 0 } },
          reviews: rating ? stub.filter((one) => one.rating === rating) : stub.slice(0, 4),
        },
      },
    });
  });

  await openProduct(app, screen, MIRROR);
  const bars = opinions(browser).getByRole('list', 'التقييمات حسب عدد النجوم');
  const late = opinions(browser).getByText('جميلة لكن التوصيل تأخر.');
  await expect(sheets(browser)).toHaveCount(4, { timeout: 10_000 });
  await expect(late).toHaveCount(0);
  // A star count with no reviews offers nothing to filter by.
  await expect(bars.getByRole('button', /^نجمة واحدة/)).toBeDisabled();

  await bars.getByRole('button', '3 نجوم، تقييم واحد').tap();
  await expect(opinions(browser).getByText(/تقييمات 3 نجوم فقط/)).toBeVisible();
  await expect(sheets(browser)).toHaveCount(1, { timeout: 10_000 });
  await expect(late).toBeVisible();

  await bars.getByRole('button', '5 نجوم، 3 تقييمات').tap();
  await expect(sheets(browser)).toHaveCount(3, { timeout: 10_000 });
  await expect(late).toHaveCount(0);

  await opinions(browser).getByRole('button', 'كل الآراء').tap();
  await expect(opinions(browser).getByText(/نجوم فقط/)).toHaveCount(0);
  await expect(sheets(browser)).toHaveCount(4);
});

test('the reviews of a product hang on strings, and keep hanging when a star bar is pressed', async ({ app, browser, screen }) => {
  // Stand-in server: the seed gives each product at most one public review. The second one has no words.
  const stub = [5, 4, 5, 3, 5, 5, 4, 5].map((rating, i) => ({ author: `Customer ${i + 1}`, rating, text: i === 1 ? null : `رأي ${i + 1} في المنتج.`, submitted_at: `2026-12-0${9 - i}T10:00:00+00:00`, reply: i === 3 ? 'شكراً لك.' : null }));
  await browser.route('**/api/customers/products/*/reviews*', (route) => {
    const url = new URL(route.request.url), rating = Number(url.searchParams.get('rating'));
    if (route.request.method !== 'GET' || url.pathname.endsWith('/mine')) return route.fallback();
    return route.fulfill({ status: 200, json: { data: { summary: { average: 4.5, count: 8, distribution: { 5: 5, 4: 2, 3: 1, 2: 0, 1: 0 } }, reviews: rating ? stub.filter((one) => one.rating === rating) : stub } } });
  });
  await browser.setViewport({ width: 1440, height: 1100 });
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await openProduct(app, screen, MIRROR);
  await expect(sheets(browser)).toHaveCount(6, { timeout: 10_000 });

  /** Each string: where it starts and ends, the pin at its end, and how far its nearest pegs are from it. */
  const hung = () => browser.evaluate(() => {
    const wall = document.querySelector('#reviews .hw')!, { left: x0, top: y0 } = wall.getBoundingClientRect(), path = document.querySelector<SVGPathElement>('#reviews .hw-body')!;
    const strings = path.getAttribute('d')!.split('M').filter(Boolean).map((one) => [...one.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=Q|$)/g)].map(([, x, y]) => [Number(x) + x0, Number(y) + y0]));
    const pegs = [...document.querySelectorAll('#reviews .hw-one')].map((one) => { const { left, width } = one.getBoundingClientRect(); return left + width / 2; });
    const pins = [...document.querySelectorAll('#reviews .hw-pin')].map((pin) => { const { left, top, width, height } = pin.getBoundingClientRect(); return [left + width / 2, top + height / 2]; });
    const held = strings.flatMap((one) => one.slice(1, -1).map(([x]) => x)), marks = document.querySelector('.reviews-mark')!.getBoundingClientRect().left, list = document.querySelector('.reviews-list')!.getBoundingClientRect().right;
    return {
      strings: strings.length, pins: pins.length,
      // From the edge of the screen, in Arabic to the pin beside the marks, which stand on the right.
      fromTheEdge: strings.every((one) => Math.abs(one[0][0]) < 1), toThePin: pins.every(([x, y], i) => Math.hypot(x - strings[i].at(-1)![0], y - strings[i].at(-1)![1]) < 1 && x > list && x < marks),
      acrossTheScreen: strings.every((one) => Math.abs(one.at(-1)![0] - document.documentElement.clientWidth) < 1),
      everyPeg: held.length === pegs.length && pegs.every((peg) => held.some((x) => Math.abs(x - peg) < 1.5)),
    };
  });
  const onPins = { pins: 3, strings: 3, fromTheEdge: true, toThePin: true, acrossTheScreen: false, everyPeg: true };
  await browser.evaluate(() => document.getElementById('reviews')!.scrollIntoView({ behavior: 'instant' }));
  await expect.poll(hung).toEqual(onPins);
  await expect(sheets(browser).first()).toHaveAttribute('data-state', 'hangs', { timeout: 10_000 });
  // Without words it is a short sheet, not one with an empty place.
  expect(await browser.evaluate(() => { const [first, second] = [...document.querySelectorAll<HTMLElement>('#reviews .hw-one')]; return second.offsetHeight < first.offsetHeight - 40 && !second.querySelector('.hw-words'); })).toBe(true);

  // Of the first six, four have five stars: they stay the same sheets and do not come down again. The fifth comes at once, without a scroll.
  await browser.evaluate(() => { for (const one of document.querySelectorAll('#reviews .hw-one')) one.setAttribute('data-before', ''); });
  await opinions(browser).getByRole('list', 'التقييمات حسب عدد النجوم').getByRole('button', '5 نجوم، 5 تقييمات').tap();
  await expect(sheets(browser)).toHaveCount(5, { timeout: 10_000 });
  await expect(browser.locator('#reviews .hw-one[data-before]')).toHaveCount(4);
  await expect.poll(hung).toEqual(onPins);
  await expect(sheets(browser).nth(4)).toHaveAttribute('data-state', 'hangs', { timeout: 5_000 });

  await opinions(browser).getByRole('button', 'كل الآراء').tap();
  await opinions(browser).getByRole('button', 'اعرض كل الآراء (8)').tap();
  await expect(sheets(browser)).toHaveCount(8);
  await expect.poll(hung).toEqual({ ...onPins, pins: 4, strings: 4 });

  // On a phone the marks stand above: every sheet has its own string, from edge to edge.
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(hung).toEqual({ pins: 0, strings: 8, fromTheEdge: true, toThePin: true, acrossTheScreen: true, everyPeg: true });
});

test('a visitor signs in from the product page and comes back to their own review', async ({ app, browser, screen }) => {
  await openProduct(app, screen, MIRROR);
  await expect(own(browser).getByRole('heading', 'اكتب رأيك')).toBeVisible({ timeout: 10_000 });
  await expect(own(browser).getByText('سجّل دخولك لتقيّم هذا المنتج إن كنت استلمته.')).toBeVisible();
  await own(browser).getByRole('link', 'تسجيل الدخول').tap();

  await signInAs(screen, 'customer');
  await expect(browser).toHaveURL(/\/products\/\d+#your-review$/, { timeout: 10_000 });
  // The address asks for it, so it is open to change, in sight, and the keyboard goes on from it.
  await expect(own(browser).getByRole('heading', 'تقييمك')).toBeVisible({ timeout: 10_000 });
  await expect(own(browser).getByLabel(/^رأيك في المنتج/)).toHaveValue(RAMA_REVIEW);
  await expect(own(browser)).toBeFocused();
  expect(await browser.evaluate(() => { const { top, bottom } = document.getElementById('your-review')!.getBoundingClientRect(); return top < innerHeight && bottom > 0; })).toBe(true);
  await own(browser).getByRole('button', 'إلغاء').tap();
  await expect(own(browser).getByText('منشور', { exact: true })).toBeVisible();
  await expect(own(browser).getByText(RAMA_REVIEW)).toBeVisible();
  await expect(own(browser).getByText(PUBLISHED_NOTE)).toBeVisible();
  await expect(own(browser).getByText(RAMA_REPLY)).toBeVisible();
});

test('a product page offers a retry when the customer\'s own review fails to load', { session: 'customer' }, async ({ app, browser, screen }) => {
  const mine = '**/api/customers/products/*/reviews/mine';
  await browser.route(mine, (route) => route.fulfill({ status: 500, json: {} }));
  await openProduct(app, screen, MIRROR);
  const failure = own(browser).getByRole('alert');
  await expect(failure).toContainText('تعذّر تحميل تقييمك.', { timeout: 10_000 });
  await browser.unroute(mine);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(own(browser).getByText(RAMA_REVIEW)).toBeVisible({ timeout: 10_000 });
  await expect(failure).toHaveCount(0);
});

test('a product page offers a retry when its reviews fail to load', async ({ app, browser, screen }) => {
  await browser.route('**/api/customers/products/*/reviews', (route) => (
    route.request.method === 'GET' ? route.fulfill({ status: 500, json: { message: 'Server Error' } }) : route.fallback()
  ));

  await openProduct(app, screen, MIRROR);
  const failed = opinions(browser).getByRole('alert');
  await expect(failed).toContainText('تعذّر تحميل التقييمات.', { timeout: 10_000 });
  await expect(screen.getByText('Server Error')).toHaveCount(0);

  await browser.unroute('**/api/customers/products/*/reviews');
  await failed.getByRole('button', 'حاول مجدداً').tap();
  await expect(sheets(browser).filter({ hasText: RAMA_REVIEW })).toBeVisible({ timeout: 10_000 });
  await expect(opinions(browser).getByRole('alert')).toHaveCount(0);
});

test('a customer who has not received the product is told when they can review it', async ({ app, browser, screen }) => {
  await signIn(app, screen, 'stockCheckout');
  await openProduct(app, screen, MIRROR);
  await expect(own(browser).getByText('يمكنك تقييم هذا المنتج بعد استلام طلب يحتويه.')).toBeVisible({ timeout: 10_000 });
  await expect(own(browser).getByRole('button')).toHaveCount(0);
  await expect(own(browser).getByRole('radio')).toHaveCount(0);
  await expect(sheets(browser)).toHaveCount(1);
});

test('a customer who received the product sends a review, and it waits for moderation', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await signIn(app, screen, 'reviewStates');
  await openProduct(app, screen, UNREVIEWED_PRODUCT);
  const mine = own(browser), text = mine.getByLabel(/^رأيك في المنتج/);
  await mine.getByRole('button', 'اكتب رأيك').tap();
  await expect(mine.getByRole('radio').first()).toBeFocused();

  await mine.getByRole('button', 'إرسال التقييم').tap();
  await expect(mine.getByRole('alert').filter({ hasText: 'اختر عدد النجوم قبل الإرسال.' })).toBeVisible();

  // The stars answer the arrow keys; in Arabic, left adds a star.
  await mine.getByRole('radio').first().focus();
  for (let press = 0; press < 5; press += 1) await browser.keyboard.press('ArrowLeft');
  await browser.keyboard.press('ArrowRight');
  const fourStars = mine.getByRole('radio', '4 نجوم، جيد جداً');
  await expect(fourStars).toBeChecked();
  await expect(fourStars).toBeFocused();
  await expect(mine.getByRole('alert')).toHaveCount(0);
  await text.fill('المزهرية أنيقة ولونها هادئ.');

  // While the review is on its way, the form says so and takes no second send.
  const held = Promise.withResolvers<void>();
  let sends = 0;
  await browser.route('**/api/customers/products/*/reviews', async (route) => {
    if (route.request.method !== 'POST') return route.fallback();
    sends += 1;
    await held.promise;
    return route.continue();
  });
  await mine.getByRole('button', 'إرسال التقييم').tap();
  const sending = mine.getByRole('button', 'جارٍ الإرسال…');
  await expect(sending).toHaveAttribute('aria-disabled', 'true');
  await expect(text).toHaveAttribute('readonly', '');
  await browser.keyboard.press('Enter');
  held.resolve();

  await expect(mine.getByRole('status').filter({ hasText: THANKS })).toBeVisible({ timeout: 10_000 });
  await expect(mine.getByText('بانتظار المراجعة', { exact: true })).toBeVisible();
  await expect(mine.getByText('المزهرية أنيقة ولونها هادئ.')).toBeVisible();
  expect(sends).toBe(1);
  // A pending review is not public yet.
  await expect(opinions(browser).getByText(/^لا تقييمات لهذا المنتج بعد/)).toBeVisible({ timeout: 10_000 });

  await browser.reload();
  await expect(main.getByRole('heading', UNREVIEWED_PRODUCT, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(mine.getByText('بانتظار المراجعة', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(mine.getByText(THANKS)).toHaveCount(0);
});

test('a customer sees why staff hid their review, with their text unchanged', async ({ app, browser, screen }) => {
  await signIn(app, screen, 'reviewStates');
  await openProduct(app, screen, HIDDEN_PRODUCT);
  const mine = own(browser);
  await expect(mine.getByText('مخفي', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(mine.getByText('أخفينا تقييمك لهذا السبب: «بيانات شخصية». لم نغيّر شيئاً من نصك، ويمكنك تعديله وإرساله من جديد.')).toBeVisible();
  await expect(mine.getByText(HIDDEN_REVIEW)).toBeVisible();
  // Staff replied before hiding it; that reply stays with staff (ADR 0031).
  await expect(screen.getByRole('main').getByText(HIDDEN_REVIEW_REPLY)).toHaveCount(0);
  await expect(sheets(browser)).toHaveCount(0);

  await mine.getByRole('button', 'تعديل تقييمك').tap();
  await expect(mine.getByLabel(/^رأيك في المنتج/)).toHaveValue(HIDDEN_REVIEW);
  await mine.getByRole('button', 'إلغاء').tap();
  await expect(mine.getByText('مخفي', { exact: true })).toBeVisible();
  await expect(mine.getByRole('button', 'تعديل تقييمك')).toBeFocused();
});

test('a customer who received the product edits her review and it goes back to moderation', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), rate = main.getByRole('link', /من 5 \(/);
  await signIn(app, screen, 'reviewEdit');
  await openProduct(app, screen, EDITED_PRODUCT);
  await expect(sheets(browser).filter({ hasText: EDITED_REVIEW })).toBeVisible({ timeout: 10_000 });
  await expect(rate).toBeVisible();

  const mine = own(browser), text = mine.getByLabel(/^رأيك في المنتج/);
  await expect(mine.getByText('منشور', { exact: true })).toBeVisible({ timeout: 10_000 });
  await mine.getByRole('button', 'تعديل تقييمك').tap();
  await expect(text).toHaveValue(EDITED_REVIEW);
  await star(browser, '#your-review', 4).tap();
  await text.fill('بعد أسبوع ظهر خدش صغير في الإطار.');
  await mine.getByRole('button', 'إرسال التعديل').tap();
  await expect(mine.getByText(THANKS)).toBeVisible({ timeout: 10_000 });
  await expect(mine.getByText('بانتظار المراجعة', { exact: true })).toBeVisible();

  // An edit is reviewed again, so neither the old text nor the new one is public.
  await expect(opinions(browser).getByText(/^لا تقييمات لهذا المنتج بعد/)).toBeVisible({ timeout: 10_000 });
  await expect(sheets(browser)).toHaveCount(0);
  await expect(rate).toHaveCount(0);
});

// The owner's choice (27 Dec 2026): a small paper tag at the bottom right in both languages. It waits
// while the assistant is open, and on the home page until its first scene is out of sight.
test('the store rating tag stands at the bottom right, and waits behind the assistant and the first scene', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await signIn(app, screen, 'storeFeedback');
  const tag = browser.locator('.st-tag');

  for (const english of [false, true]) {
    if (english) await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
    await app.open('/shop');
    await expect(screen.getByRole('complementary', english ? 'Store rating for this order' : 'تقييم المتجر لهذا الطلب')).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => browser.evaluate(() => {
      const { left, right, top, bottom } = document.querySelector('.st-tag')!.getBoundingClientRect();
      const flower = document.querySelector('.ask-button')!.getBoundingClientRect();
      return {
        right: innerWidth - right > 0 && innerWidth - right < 40, bottom: innerHeight - bottom > 0 && innerHeight - bottom < 40, half: left > innerWidth / 2 && top > innerHeight / 2,
        // The assistant's jasmine stands clear of the other corner (owner, 28 Dec 2026).
        flower: { left: Math.round(flower.left), bottom: Math.round(innerHeight - flower.bottom) },
      };
    })).toEqual({ right: true, bottom: true, half: true, flower: { left: 24, bottom: 22 } });

    await screen.getByRole('button', english ? 'Smart assistant, Damascene Art' : 'المساعد الذكي، Damascene Art').tap();
    const assistant = screen.getByRole('dialog', english ? 'Smart assistant window' : 'نافذة المساعد الذكي');
    await expect(assistant).toBeVisible();
    await expect(tag).toHaveAttribute('inert', '');
    await assistant.getByRole('button', english ? 'Close' : 'إغلاق').tap();
    await expect(tag).not.toHaveAttribute('inert');
  }

  await app.open('/');
  await expect(tag).toHaveAttribute('inert', '', { timeout: 10_000 });
  await screen.getByRole('contentinfo').scrollIntoView();
  await expect(tag).not.toHaveAttribute('inert');
});

// Owner, 28 Dec 2026: the stars fill up to the one under the pointer, forwards and back, and the chosen number shows again
// when the pointer leaves them.
test('the stars fill up to the one under the pointer, and show what was chosen when it leaves', async ({ app, browser, screen }) => {
  await signIn(app, screen, 'storeFeedback');
  const { id } = (await customerRequest(browser, '/api/customers/orders')).body.data.orders[0];
  const filled = (within: string) => browser.evaluate((place) => [...document.querySelectorAll<HTMLElement>(`${place} label svg`)].map((star) => !/^(none|rgba\(0, 0, 0, 0\)|transparent)$/.test(getComputedStyle(star).fill)), within);
  const upTo = (stars: number) => [1, 2, 3, 4, 5].map((one) => one <= stars);
  let chosen = 0;
  for (const [within, address, english] of [['.st-tag', '/shop', false], ['.st-tag', '/shop', true], ['dialog .sd-pick', `/orders/${id}?rate=store`, false], ['dialog .sd-pick', `/orders/${id}?rate=store`, true]] as const) {
    await browser.evaluate((lang) => localStorage.setItem('damascene.auth.customer.language.v1', lang), english ? 'en' : 'ar');
    await app.open(address);
    const nth = (stars: number) => browser.locator(`${within} label`).nth(stars - 1);
    await expect(nth(5)).toBeVisible({ timeout: 10_000 });
    const where = `${within} ${english ? 'en' : 'ar'}`;
    const shows = (stars: number, when: string) => expect.poll(() => filled(within), { message: `${where}, ${when}` }).toEqual(upTo(stars));
    await browser.mouse.move(2, 2);
    await shows(chosen, 'before a choice'); // a choice goes with the customer from page to page
    await nth(2).hover();
    await shows(2, 'the pointer on the second');
    await nth(4).tap();
    await shows(4, 'the fourth is chosen');
    chosen = 4;
    await nth(5).hover();
    await shows(5, 'the pointer after the chosen one');
    await nth(3).hover();
    await shows(3, 'the pointer before the chosen one');
    await browser.mouse.move(2, 2);
    await shows(4, 'the pointer has left');
  }
});

// An email that asks about the products leads to the order, where each product has its own way to be reviewed; only the
// one that asks about the store opens its question (order-emails.e2e.ts).
test('an address that does not ask about the store opens no question about it', async ({ app, browser, screen }) => {
  await signIn(app, screen, 'storeFeedback');
  const { id } = (await customerRequest(browser, '/api/customers/orders')).body.data.orders[0];
  // The page after the sign-in asks too. Its question has to be here before the next ones are watched.
  await expect(ratingTag(screen)).toBeVisible({ timeout: 10_000 });
  // The question comes in a file of its own a moment after it is wanted, so an early look would find none in any case.
  let wanted = false;
  await browser.route(/\/StoreQuestion[^/]*$/, (route) => { wanted = true; return route.fallback(); });
  for (const address of [`/orders/${id}?rate=products`, '/orders?rate=store']) {
    const asked = browser.waitForResponse(PENDING_FEEDBACK);
    await app.open(address);
    await asked;
    await expect(address.startsWith('/orders/') ? receipt(screen) : screen.getByRole('main').getByRole('listitem').first()).toBeVisible({ timeout: 10_000 });
    await still(browser);
    expect({ address, wanted }).toEqual({ address, wanted: false });
    await expect(ratingWindow(screen)).toHaveCount(0);
    await expect(ratingTag(screen)).toHaveCount(0);
  }
  await app.open(`/orders/${id}?rate=store`);
  await expect(ratingWindow(screen)).toBeVisible({ timeout: 10_000 });
  expect(wanted).toBe(true);
});

test('the store rating question asks on the pages where nothing else is asked, «ليس الآن» outlasts a reload, and the order still takes its rating', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const tag = ratingTag(screen);

  await signIn(app, screen, 'storeFeedback');
  const { id } = (await customerRequest(browser, '/api/customers/orders')).body.data.orders[0];
  await expect(tag).toBeVisible({ timeout: 10_000 });
  await expect(tag).toContainText('كيف كانت خدمتنا؟');
  await expect(tag).toContainText(/طلب .*ORD-\d{8}-\d{4}/);
  // What it is about is said once a star is chosen, before anything can be sent.
  await expect(tag.getByRole('button', 'إرسال')).toHaveCount(0);
  await star(browser, '.st-tag', 4).tap();
  await expect(tag.getByText('التواصل والتغليف والتوصيل. المنتجات تُقيَّم من صفحاتها.')).toBeVisible();
  await expect(tag.getByRole('button', 'إرسال')).toBeVisible();

  await goTo(screen, 'المتجر');
  await expect(main.getByRole('heading', 'المتجر', { level: 1 })).toBeVisible();
  await expect(tag).toBeVisible();

  // The cart never shows it, though the pending order has loaded: leaving the cart shows it again.
  let pending = browser.waitForResponse(PENDING_FEEDBACK);
  await app.open('/cart');
  await pending;
  await expect(main.getByRole('heading', 'سلتك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(tag).toHaveCount(0);
  await goTo(screen, 'المتجر');
  await expect(tag).toBeVisible({ timeout: 10_000 });

  // Nor the page after an order.
  pending = browser.waitForResponse(PENDING_FEEDBACK);
  await app.open('/confirmation');
  await pending;
  await expect(main.getByText('تجد كل طلباتك في صفحة طلباتي.')).toBeVisible({ timeout: 10_000 });
  await expect(tag).toHaveCount(0);

  // Nor a product page, which asks for a review itself (owner, #96).
  await goTo(screen, 'المتجر');
  await expect(tag).toBeVisible({ timeout: 10_000 });
  await productLink(main, MIRROR).tap();
  await expect(main.getByRole('heading', MIRROR, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(tag).toHaveCount(0);
  await goTo(screen, 'المتجر');
  await expect(tag).toBeVisible({ timeout: 10_000 });

  // «ليس الآن» closes it for this order, also after a full reload.
  await tag.getByRole('button', 'ليس الآن').tap();
  await expect(tag).toHaveCount(0);
  pending = browser.waitForResponse(PENDING_FEEDBACK);
  await browser.reload();
  await pending;
  await expect(productLink(main, MIRROR)).toBeVisible({ timeout: 10_000 });
  await expect(tag).toHaveCount(0);

  // The page of the order still asks, in a window, with the stars that were chosen before.
  await app.open(`/orders/${id}`);
  const rate = main.getByRole('button', 'قيّم تعاملك مع المتجر');
  await rate.tap();
  const question = ratingWindow(screen);
  await expect(question).toContainText(/كيف كان تعاملك مع \u2066?Damascene Art\u2069? في طلب \u2066?ORD-\d{8}-\d{4}/);
  await expect(question.getByText('تقييم لخدمتنا (التواصل والتغليف والتوصيل). المنتجات تُقيَّم من صفحاتها.')).toBeVisible();
  await expect(question.getByRole('radio', '4 نجوم، جيد جداً')).toBeChecked();
  await star(browser, 'dialog', 5).tap();
  await question.getByLabel(/^كلمة سريعة/).fill('تغليف أنيق وتوصيل في موعده.');
  await question.getByRole('button', 'إرسال').tap();
  await expect(question).toContainText(THANKS, { timeout: 10_000 });
  await question.getByRole('button', 'إغلاق').last().tap();
  await expect(question).toHaveCount(0);

  const rated = main.getByText('بانتظار المراجعة', { exact: false });
  await expect(rated).toBeVisible();
  await expect(rate).toHaveCount(0);
  await browser.reload();
  await expect(rated).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('img', '5 من 5')).toBeVisible();
  await expect(rate).toHaveCount(0);
});

test('«تقييماتي» shows the reviews of products and the ratings of the store, and opens a review to edit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/reviews');
  await expect(main.getByRole('heading', 'تقييماتي', { level: 1, exact: true })).toBeVisible({ timeout: 10_000 });
  const mirror = myReview(screen, MIRROR);
  await expect(mirror).toBeVisible({ timeout: 10_000 });
  await expect(mirror.getByText('منشور', { exact: true })).toBeVisible();
  await expect(mirror.getByText(RAMA_REVIEW)).toBeVisible();
  await expect(mirror.getByText(RAMA_REPLY)).toBeVisible();
  const rating = myStoreRatings(screen);
  await expect(rating).toHaveCount(1);
  await expect(rating.getByRole('heading', { level: 3 })).toContainText(/الطلب \u2066?ORD-\d{8}-\d{4}/);
  await expect(rating.getByText(RAMA_STORE_RATING)).toBeVisible();
  await expect(rating.getByRole('link', /^عرض الطلب/)).toHaveAttribute('href', /^\/orders\/\d+$/);

  await mirror.getByRole('link', /^تعديل التقييم/).tap();
  await expect(browser).toHaveURL(/\/products\/\d+#your-review$/, { timeout: 10_000 });
  await expect(own(browser).getByLabel(/^رأيك في المنتج/)).toHaveValue(RAMA_REVIEW, { timeout: 10_000 });
  await expect(own(browser)).toBeFocused();
});

test('«تقييماتي» says so when a customer has no reviews yet', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await signIn(app, screen, 'stockCheckout');
  await main.getByRole('navigation', 'أقسام حسابك').getByRole('link', /^تقييماتي/).tap();
  await expect(main.getByRole('heading', 'تقييماتي', { level: 1 })).toBeVisible();
  await expect(main.getByText(/^لا تقييمات بعد\./)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('link', 'إلى طلباتي')).toHaveAttribute('href', '/orders');
});

test('«تقييماتي» offers a retry when the reviews fail to load', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/customers/reviews/mine', (route) => route.fulfill({ status: 500, json: { message: 'Server Error' } }));
  await app.open('/reviews');
  const failure = trouble(screen, 'تعذّر تحميل تقييماتك');
  await expect(failure).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText('Server Error')).toHaveCount(0);

  await browser.unroute('**/api/customers/reviews/mine');
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(myReview(screen, MIRROR)).toBeVisible({ timeout: 10_000 });
});

test('the review screens take their text limits and moderation periods from the server', { session: 'customer' }, async ({ app, browser, screen }) => {
  const tag = ratingTag(screen);
  // Stand-ins unlike the real rules (2000 and 500 characters, 72 hours, 7 days).
  const rules = { product_text_max: 20, store_text_max: 10, decision_hours: 48, auto_publish_days: 9 };
  const pendingNote = 'نراجع تقييمك خلال 48 ساعة، وإن لم نبتّ فيه خلال 9 أيام يُنشر تلقائياً. تعديله يعيده إلى المراجعة من جديد.';
  // Rama's mirror review is published, so the stand-ins mark it pending to show its note.
  await browser.route('**/api/customers/reviews/mine', async (route) => {
    const body = await (await route.fetch()).json();
    body.data.rules = rules;
    body.data.product_reviews = body.data.product_reviews.map((review: object) => ({ ...review, status: 'pending' }));
    await route.fulfill({ status: 200, json: body });
  });
  await browser.route('**/api/customers/products/*/reviews/mine', async (route) => {
    const body = await (await route.fetch()).json();
    body.data.rules = rules;
    body.data.review = { ...body.data.review, status: 'pending' };
    await route.fulfill({ status: 200, json: body });
  });
  // Rama has rated her orders, so a stand-in order brings up the question; nothing is sent.
  await browser.route(PENDING_FEEDBACK, (route) => route.fulfill({
    status: 200,
    json: { data: { order: { id: 990001, order_number: 'ORD-20261201-0001' }, rules } },
  }));

  await app.open('/reviews');
  await expect(tag).toBeVisible({ timeout: 10_000 });
  await star(browser, '.st-tag', 5).tap();
  const note = tag.getByRole('textbox');
  await note.fill('تغليف أنيق وتوصيل في موعده.');
  await expect(note).toHaveValue('تغليف أنيق');
  await tag.getByRole('button', 'ليس الآن').tap();

  const mirror = myReview(screen, MIRROR);
  await expect(mirror.getByText(pendingNote)).toBeVisible({ timeout: 10_000 });
  await mirror.getByRole('link', /^تعديل التقييم/).tap();
  const mine = own(browser), text = mine.getByLabel(/^رأيك في المنتج/);
  await expect(text).toBeVisible({ timeout: 10_000 });
  await text.fill(RAMA_REVIEW);
  await expect(text).toHaveValue('المرآة أجمل من الصور');
  await expect(mine.getByText('20 / 20')).toBeVisible();
  await mine.getByRole('button', 'إلغاء').tap();
  await expect(mine.getByText(pendingNote)).toBeVisible();
});
