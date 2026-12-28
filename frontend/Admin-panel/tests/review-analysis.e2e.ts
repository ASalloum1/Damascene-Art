import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { lookProblems, readPageLook } from '../../tests/support/pageLook.mjs';
import { openReview, reviewRow as row, showKind } from '../../tests/support/reviewsPage.mjs';

// Review emotion analysis on the Admin's review screen (#122, design A approved on #238).
// The stack holds no Jev key, so the real server reports the analysis unavailable: that is the
// state these tests see unless a test says it stands in for the server.
// Stored results come from backend/database/seeders/E2EReviewAnalysisSeeder.php:
// - Wooden Box sample (product): anger 91% and disgust 58%, needs follow-up;
// - Ceramic Vase sample (product): sadness 62%, needs follow-up;
// - Copper Tray sample (product): joy 88% and surprise 52%;
// - Damascus Lantern sample (product): analysed, no emotion (neutral);
// - Rama Ali's published Mosaic Mirror review (product): joy 94%;
// - Gift Basket sample (product): text, still pending analysis;
// - «Very nice customer support.» (store rating): joy 81%;
// - Hadi Nasser's store rating: three stars, no text.
const SEED = {
  angry: 'Elegant design with practical storage.',
  sad: 'Clean shapes and soft colors.',
  joyful: 'Customers love the engraved details.',
  neutral: 'Warm lighting and authentic style.',
  publishedJoy: 'المرآة أجمل من الصور، والتغليف محكم ووصلت سليمة.',
  pending: 'High-value gift option for premium buyers.',
  storeJoy: 'Very nice customer support.',
  starsOnly: 'Hadi Nasser',
};

const hasArabicDigits = (browser) => browser.evaluate(() => /[٠-٩۰-۹]/.test(document.querySelector('main')?.innerText ?? ''));

async function openReviews(app, screen) {
  await app.open('/reviews');
  const main = screen.getByRole('main');
  const queue = main.getByRole('region', 'قائمة المراجعة');
  await expect(queue).toBeVisible({ timeout: 10_000 });
  return { main, queue, panel: screen.getByTestId('review-panel') };
}

test('with no Jev key, stored results stay visible beside each review and the status is untouched', { session: 'admin' }, async ({ app, screen, browser }) => {
  const { main, queue, panel } = await openReviews(app, screen);

  // Owner's rule 3: a page notice, the stored results, and «بانتظار التحليل» for the rest.
  await expect(main.getByRole('status').filter({ hasText: 'التحليل غير متاح.' })).toBeVisible();
  await expect(main.getByRole('tab', /^تقييمات المنتجات/)).toHaveAttribute('aria-selected', 'true');
  await expect(row(queue, SEED.angry)).toContainText('غضب');
  await expect(row(queue, SEED.angry)).toContainText('نفور');
  await expect(row(queue, SEED.angry)).toContainText('تحتاج متابعة');
  await expect(row(queue, SEED.pending)).toContainText('بانتظار التحليل');
  await expect(row(queue, SEED.neutral)).toContainText('محايد');
  await expect(row(queue, SEED.joyful)).not.toContainText('تحتاج متابعة');

  await openReview(screen, queue, SEED.angry);
  const card = panel.getByRole('region', 'تحليل المشاعر');
  await expect(card).toContainText('91%');
  await expect(card).toContainText('58%');
  // Each bar is as long as its probability: the text alone would not show a wrong bar.
  expect(await browser.evaluate(() => [...document.querySelectorAll('[data-testid="review-panel"] dl dd[aria-hidden="true"]')].map((bar) => (
    Math.round((bar.firstElementChild.getBoundingClientRect().width / bar.getBoundingClientRect().width) * 100)
  )))).toEqual([91, 58]);
  // Each row has one colour of its own: its face, its word and its bar.
  const colours = await browser.evaluate(() => [...document.querySelectorAll('[data-testid="review-panel"] dl [data-tone]')].map((emotion) => {
    const label = emotion.querySelector('dt')!;
    return {
      face: getComputedStyle(label.querySelector('svg')!).color,
      word: getComputedStyle(label).color,
      bar: getComputedStyle(emotion.querySelector('dd[aria-hidden="true"]')!.firstElementChild!).backgroundColor,
    };
  }));
  expect(colours).toHaveLength(2);
  for (const { face, word, bar } of colours) expect([face, bar]).toEqual([word, word]);
  expect(colours[0].word).not.toBe(colours[1].word);
  // Who analysed it is told when somebody asks.
  await card.getByRole('button', 'مصدر التحليل').tap();
  await expect(screen.getByText(/e2e-fixture-model.*،\s*(الآن|منذ|قبل)/)).toBeVisible();
  await browser.keyboard.press('Escape');
  await expect(card).toContainText('تحتاج متابعة');
  // The analysis never decides: the review still awaits staff.
  await expect(panel.getByRole('button', /^نشر تقييم/)).toBeVisible();
  await panel.getByRole('button', 'إغلاق').tap();

  await openReview(screen, queue, SEED.pending);
  await expect(panel.getByRole('region', 'تحليل المشاعر')).toContainText('حُفظ التقييم ولم يصل تحليله بعد');
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('review-analysis-ar-light-desktop-unavailable');
});

test('the review status and the emotion filter are independent, and follow-up gathers anger, disgust and sadness', { session: 'admin' }, async ({ app, screen }) => {
  const { main, queue } = await openReviews(app, screen);
  const emotionFilter = main.getByRole('combobox', 'تصفية حسب الشعور');

  // Owner's rule 2: a status alone shows every review in it, analysed or not.
  await expect(main.getByRole('button', /^بانتظار القرار/)).toHaveAttribute('aria-pressed', 'true');
  await expect(row(queue, SEED.pending)).toBeVisible();
  await expect(row(queue, SEED.angry)).toBeVisible();
  await expect(row(queue, SEED.joyful)).toBeVisible();

  // Status and anger: only the reviews matching both.
  await emotionFilter.selectOption({ value: 'anger' });
  await expect(row(queue, SEED.angry)).toBeVisible();
  await expect(row(queue, SEED.pending)).toHaveCount(0);
  await expect(row(queue, SEED.sad)).toHaveCount(0);

  // «تحتاج متابعة» takes over from the picker and gathers every follow-up emotion.
  const followUp = main.getByRole('button', /^تحتاج متابعة/);
  await expect(followUp).toContainText('2');
  await followUp.tap();
  await expect(followUp).toHaveAttribute('aria-pressed', 'true');
  await expect(row(queue, SEED.angry)).toBeVisible();
  await expect(row(queue, SEED.sad)).toBeVisible();
  await expect(row(queue, SEED.joyful)).toHaveCount(0);
  await expect(row(queue, SEED.pending)).toHaveCount(0);
  await followUp.tap();

  // «بانتظار التحليل» is an analysis state, not a review status.
  await emotionFilter.selectOption({ value: 'pending' });
  await expect(row(queue, SEED.pending)).toBeVisible();
  await expect(row(queue, SEED.angry)).toHaveCount(0);

  // Published and joy: Rama's review; a joyful review still awaiting a decision stays out.
  await main.getByRole('button', /^منشورة/).tap();
  await emotionFilter.selectOption({ value: 'joy' });
  await expect(row(queue, SEED.publishedJoy)).toBeVisible();
  await expect(row(queue, SEED.joyful)).toHaveCount(0);
  await emotionFilter.selectOption({ value: '' });
  await expect(row(queue, SEED.pending)).toHaveCount(0);
});

test('store ratings are their own list, and stars without text read «تقييم بلا نص»', { session: 'admin' }, async ({ app, screen }) => {
  const { main, queue, panel } = await openReviews(app, screen);
  await showKind(main, 'store');
  await main.getByRole('button', /^الكل/).tap();

  await expect(row(queue, SEED.angry)).toHaveCount(0);
  await expect(row(queue, SEED.storeJoy)).toContainText('سعادة');
  const starsOnly = row(queue, SEED.starsOnly);
  // Owner's rule 4: the stars show, and no emotion is read from them.
  await expect(starsOnly).toContainText('تقييم بلا نص');
  await expect(starsOnly.getByRole('cell').nth(1)).toHaveText('—');
  await openReview(screen, queue, SEED.starsOnly);
  await expect(panel.getByRole('img', 'تقييم 3 من 5').first()).toBeVisible();
  await expect(panel).toContainText('تقييم بلا نص');
  await expect(panel.getByRole('region', 'تحليل المشاعر')).toHaveCount(0);
});

test('with a model answering there is no notice, and an emotion the screen does not know yet still shows', { session: 'admin' }, async ({ app, screen, browser }) => {
  // Stand-in: the stack holds no Jev key, so the list is changed to say one answers and
  // to send a longer emotion list (#247) with a result in an emotion the screens do not name.
  await browser.route('**/api/admin/reviews', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.analysis = {
      service: 'available',
      emotions: [...body.data.analysis.emotions, { key: 'contempt', follow_up: true }],
    };
    body.data.reviews = body.data.reviews.map((review) => (review.text === SEED.joyful
      ? { ...review, analysis: { ...review.analysis, emotions: [{ key: 'contempt', probability: 0.64 }] } }
      : review));
    await route.fulfill({ status: 200, json: body });
  });
  const { main, queue } = await openReviews(app, screen);

  await expect(row(queue, SEED.angry)).toContainText('غضب');
  await expect(main.getByRole('status').filter({ hasText: 'التحليل غير متاح' })).toHaveCount(0);
  await expect(row(queue, SEED.joyful)).toContainText('Contempt');
  await expect(row(queue, SEED.joyful)).toContainText('تحتاج متابعة');
  await main.getByRole('combobox', 'تصفية حسب الشعور').selectOption({ value: 'contempt' });
  await expect(row(queue, SEED.joyful)).toBeVisible();
  await expect(row(queue, SEED.angry)).toHaveCount(0);
});

test('the screen says when the list is loading and when there are no reviews yet', { session: 'admin' }, async ({ app, screen, browser }) => {
  // Stand-in: the list answers late, then empty, as a new shop's would.
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await browser.route('**/api/admin/reviews', async (route) => {
    await held;
    const response = await route.fetch();
    const body = await response.json();
    body.data.reviews = [];
    await route.fulfill({ status: 200, json: body });
  });
  await app.open('/reviews');
  const main = screen.getByRole('main');
  await expect(main.getByText('جارٍ تحميل التقييمات…')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('combobox', 'تصفية حسب الشعور')).toHaveCount(0);
  release();
  await expect(main.getByText('لا توجد تقييمات بعد')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('status').filter({ hasText: 'التحليل غير متاح' })).toHaveCount(0);
});

test('in English, dark, on a phone: the analysis reads in English with 0-9, and a lower review opens inside the screen', { session: 'admin' }, async ({ app, screen, browser }) => {
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/reviews');
  const main = screen.getByRole('main');
  const queue = main.getByRole('region', 'Review queue');
  await expect(queue).toBeVisible({ timeout: 10_000 });

  await expect(main.getByRole('status').filter({ hasText: 'Analysis unavailable.' })).toBeVisible();
  await expect(main.getByRole('tab', /^Product reviews/)).toHaveAttribute('aria-selected', 'true');
  await expect(row(queue, SEED.angry)).toContainText('Anger');
  await expect(row(queue, SEED.pending)).toContainText('Awaiting analysis');
  await main.getByRole('button', /^All/).tap();
  const layout = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width);
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('review-analysis-en-dark-phone-queue');

  // Owner's rule 6: after scrolling, a lower review's panel opens inside the viewport.
  // The page scrolls inside the layout, under its head, not the window.
  await browser.evaluate(() => { const body = document.querySelector('[data-page-body]')!; body.scrollTo({ top: body.scrollHeight, behavior: 'instant' }); });
  const panel = await openReview(screen, queue, SEED.neutral);
  await expect(panel.getByRole('region', 'Emotion analysis')).toContainText('Neutral');
  await expect.poll(() => browser.evaluate(() => {
    const box = document.querySelector('[data-testid="review-panel"]')?.getBoundingClientRect();
    if (!box) return 'no panel';
    // On a phone the panel takes the whole screen.
    const near = (a, b) => Math.abs(a - b) <= 1;
    const fills = near(box.top, 0) && near(box.left, 0) && near(box.right, window.innerWidth) && near(box.bottom, window.innerHeight);
    return fills ? 'fills the screen' : `top ${Math.round(box.top)}, left ${Math.round(box.left)}, right ${Math.round(box.right)}, bottom ${Math.round(box.bottom)} in ${window.innerWidth}×${window.innerHeight}`;
  }), { message: 'the review panel should open over the whole phone screen' }).toBe('fills the screen');
  await app.screenshot('review-analysis-en-dark-phone-panel');

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
});

test('every emotion reads well in its row and in the panel, light and dark', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openReviews(app, screen);
  const problems: string[] = [];
  for (const theme of ['light', 'dark']) {
    await browser.evaluate((mode) => localStorage.setItem('damascene.auth.staff.theme.v1', mode), theme);
    const { queue, panel } = await openReviews(app, screen);
    const look = async (where: string) => problems.push(...lookProblems(await browser.evaluate(readPageLook), { language: 'ar', theme, where: `${where} in ${theme}`, path: '/reviews' }));
    await look('the list');
    for (const text of [SEED.angry, SEED.sad, SEED.joyful, SEED.neutral]) {
      await openReview(screen, queue, text);
      await expect(panel).toContainText(text);
      await look(text);
      await panel.getByRole('button', 'إغلاق').tap();
      await expect(panel).toHaveCount(0);
    }
  }
  expect(problems.join('\n')).toBe('');
});

// The live model reads a test's name with each question, so this one names neither the list nor the panel.
test('each emotion keeps its own colour', { session: 'admin', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 1200 });
  const { queue, panel } = await openReviews(app, screen);
  await expect(row(queue, SEED.angry)).toBeVisible();
  await expect(row(queue, SEED.joyful)).toBeVisible();
  await agent.assert(
    'In the table of reviews, the row "Elegant design with practical storage." has a red word غضب and a purple word نفور in the column المشاعر, so the two are easy to tell apart, and the row "Customers love the engraved details." has a green word سعادة.',
    { vision: 'only', timeout: 120_000 },
  );
  await openReview(screen, queue, SEED.angry);
  await expect(panel.getByRole('region', 'تحليل المشاعر')).toContainText('91%');
  await agent.assert(
    'In the panel at the side, the part titled تحليل المشاعر has two rows with bars. The word غضب is red and so is its bar, the word نفور is purple and so is its bar.',
    { vision: 'only', timeout: 120_000 },
  );
});
