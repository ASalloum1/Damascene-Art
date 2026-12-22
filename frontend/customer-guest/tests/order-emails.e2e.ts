import { test, type Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Screen } from 'e2e';
import { capturedEmails } from '../../tests/support/capturedEmails.mjs';
import { lookProblems, readPageLook } from '../../tests/support/pageLook.mjs';

// #382: what a customer does with the emails about an order. E2EReturnWindowSeeder.php gives
// return-window@example.com a Wall Hanging delivered 5 days ago and a Ramadan Candle Set delivered
// today, through the services the apps call. So each order has already sent its invoice and its
// rating request, and the older one is not the order the site asks about by itself.
const CUSTOMER = credentials.user('returnWindow').username;
const RATING_REQUEST = 'كيف كان تعاملك معنا في طلبك ';
const LOOKS = [['ar', 'light'], ['ar', 'dark'], ['en', 'light'], ['en', 'dark']] as const;
const RATING_WINDOW = { ar: 'تقييم المتجر لهذا الطلب', en: 'Store rating for this order' };

/** Both delivered orders, the older first: the number in each rating request and its button's link. */
function ratingRequests() {
  return capturedEmails()
    .filter((email) => email.to.includes(CUSTOMER) && email.subject.startsWith(RATING_REQUEST))
    .map((email) => ({
      number: email.subject.match(/ORD-\d{8}-\d{4}/)![0],
      link: email.links.find((link) => link.includes('/orders/'))!,
    }));
}

async function signIn(screen: Screen, name: 'returnWindow' | 'customer' = 'returnWindow') {
  const customer = credentials.user(name);
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
}

/** Every language and theme at both widths, on the page that is open. */
async function lookEverywhere(browser: Browser, screen: Screen, state: string, path: string) {
  const problems: string[] = [];
  for (const [language, theme] of LOOKS) {
    await browser.evaluate(([lang, mode]) => {
      localStorage.setItem('damascene.auth.customer.language.v1', lang);
      localStorage.setItem('damascene.auth.customer.theme.v1', mode);
    }, [language, theme]);
    await browser.reload();
    await expect(screen.getByRole('complementary', RATING_WINDOW[language])).toBeVisible({ timeout: 10_000 });
    for (const width of [1280, 390]) {
      await browser.setViewport({ width, height: 844 });
      const look = await browser.evaluate(readPageLook);
      problems.push(...lookProblems(look, { language, theme, where: `${state} at ${width}px`, path }));
    }
  }
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.customer.language.v1', 'ar');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'light');
  });
  await browser.setViewport({ width: 1280, height: 844 });
  await browser.reload();
  expect(problems.join('\n')).toBe('');
}

test('the button of a rating request opens the rating of that order, signed out and not the latest', { timeout: 180_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const ratingWindow = screen.getByRole('complementary', RATING_WINDOW.ar);
  await app.open('/');
  const [older, latest] = ratingRequests();
  const orderPage = new URL(older.link).pathname;

  // Signed out, and the phone reloads the sign-in page while the customer looks for the password.
  await browser.goto(older.link);
  await expect(browser).toHaveURL('/login', { timeout: 15_000 });
  await browser.reload();
  await signIn(screen);
  await expect(main.getByRole('heading', `الطلب ${older.number}`)).toBeVisible({ timeout: 10_000 });
  await expect(ratingWindow).toContainText(older.number);
  await expect(ratingWindow.getByRole('radio', /^4 نجوم/)).toBeVisible();

  // Still that order after a reload, in every look.
  await lookEverywhere(browser, screen, 'rating asked for', orderPage);
  await expect(ratingWindow).toContainText(older.number);

  await ratingWindow.getByRole('radio', /^4 نجوم/).tap();
  await ratingWindow.getByRole('button', 'إرسال').tap();
  await expect(ratingWindow.getByText('شكراً لك! وصلنا تقييمك وننشره بعد المراجعة.')).toBeVisible({ timeout: 10_000 });
  await ratingWindow.getByRole('button', 'إغلاق').tap();
  await expect(ratingWindow).toHaveCount(0);
  await expect(browser).toHaveURL(orderPage);

  // Closed stays closed: on the next page, on Back, and the other order does not ask in its place.
  await main.getByRole('button', 'العودة إلى الطلبات').tap();
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('تقييمك للمتجر')).toBeVisible();
  await expect(ratingWindow).toHaveCount(0);
  await browser.back();
  await expect(main.getByRole('heading', `الطلب ${older.number}`)).toBeVisible({ timeout: 10_000 });
  await expect(ratingWindow).toHaveCount(0);

  // The same email again: the order is rated, so its rating shows.
  await browser.goto(older.link);
  await expect(ratingWindow.getByRole('img', '4 من 5 نجوم')).toBeVisible({ timeout: 10_000 });
  await expect(ratingWindow).toContainText(older.number);
  await expect(ratingWindow.getByText('بانتظار المراجعة', { exact: true })).toBeVisible();
  await expect(ratingWindow.getByRole('radio')).toHaveCount(0);
  await lookEverywhere(browser, screen, 'rating already given', orderPage);
  await ratingWindow.getByRole('button', 'إغلاق').last().tap();
  await expect(ratingWindow).toHaveCount(0);

  // «ليس الآن» on the other request also holds after a reload, though the site would ask about it.
  await browser.goto(latest.link);
  await expect(ratingWindow).toContainText(latest.number, { timeout: 10_000 });
  await ratingWindow.getByRole('button', 'ليس الآن').last().tap();
  await expect(ratingWindow).toHaveCount(0);
  const pending = browser.waitForResponse('**/api/customers/store-feedback/pending');
  await browser.reload();
  await pending;
  await expect(main.getByRole('heading', `الطلب ${latest.number}`)).toBeVisible({ timeout: 10_000 });
  await expect(ratingWindow).toHaveCount(0);

  // An order that no longer counts as received explains itself. The status is a stand-in: staff
  // corrected the delivery after the email left.
  await browser.route(/\/api\/customers\/orders\/\d+$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json<{ data: { order: { status: string } } }>();
    body.data.order.status = 'processing';
    await route.fulfill({ status: response.status, json: body });
  });
  await browser.goto(latest.link);
  await expect(ratingWindow).toContainText('يمكنك تقييم المتجر بعد استلام الطلب', { timeout: 10_000 });
  await expect(ratingWindow.getByRole('radio')).toHaveCount(0);
  await lookEverywhere(browser, screen, 'rating not open', new URL(latest.link).pathname);
  await browser.unroute(/\/api\/customers\/orders\/\d+$/);
});

test('a rating link of another customer opens nothing of the order', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  const [older] = ratingRequests();
  await browser.goto(older.link);
  await expect(browser).toHaveURL('/login', { timeout: 15_000 });
  await signIn(screen, 'customer');
  await expect(main.getByText('لم نجد هذا الطلب', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(main).not.toContainText(older.number);
  await expect(screen.getByRole('complementary', RATING_WINDOW.ar)).toHaveCount(0);
});
