import { readFileSync } from 'node:fs';
import { test, type Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Screen } from 'e2e';
import { capturedEmails, waitForEmail } from '../../tests/support/capturedEmails.mjs';
import { lookProblems, readPageLook } from '../../tests/support/pageLook.mjs';
import { toast } from './support/toast.ts';

// #382: what a customer does with the emails about an order. E2EReturnWindowSeeder.php gives
// return-window@example.com a Wall Hanging delivered 5 days ago and a Ramadan Candle Set delivered
// today, through the services the apps call. So each order has already sent its invoice and its
// rating request, and the older one is not the order the site asks about by itself.
const CUSTOMER = credentials.user('returnWindow').username;
const RATING_REQUEST = 'كيف كان تعاملك معنا في طلبك ';
const LOOKS = [['ar', 'light'], ['ar', 'dark'], ['en', 'light'], ['en', 'dark']] as const;
// The stack runs with the store's own limit.
const RESENDS_PER_DAY = Number(readFileSync(new URL('../../../backend/config/mail.php', import.meta.url), 'utf8')
  .match(/'invoice_resends_per_day' => (\d+),/)![1]);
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

const invoicesOf = (number: string) => capturedEmails().filter((email) => email.subject === `فاتورة طلبك ${number}`).length;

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

test('a customer asks for the invoice of an order again, as often as a day allows', { timeout: 120_000 }, async ({ app, browser, screen }) => {
  const RESEND = '**/api/customers/orders/*/invoice';
  const main = screen.getByRole('main');
  const again = main.getByRole('button', 'إعادة إرسال الفاتورة');
  const onItsWay = toast(screen, `فاتورة طلبك في طريقها إلى بريدك الإلكتروني ${CUSTOMER}`);
  await app.open('/');
  const { number, link } = ratingRequests()[1];
  await browser.goto(link.split('?')[0]);
  await expect(browser).toHaveURL('/login', { timeout: 15_000 });
  await signIn(screen);
  await expect(main.getByRole('heading', `الطلب ${number}`)).toBeVisible({ timeout: 10_000 });
  expect(invoicesOf(number)).toBe(1); // checkout sent it

  for (let sent = 2; sent <= 1 + RESENDS_PER_DAY; sent += 1) {
    const [response] = await Promise.all([browser.waitForResponse(RESEND), again.tap()]);
    expect(response.status).toBe(202);
    await expect(onItsWay.last()).toBeVisible();
    await waitForEmail({ to: CUSTOMER, subject: `فاتورة طلبك ${number}`, count: sent });
    expect(invoicesOf(number)).toBe(sent);
  }

  const [refused] = await Promise.all([browser.waitForResponse(RESEND), again.tap()]);
  expect(refused.status).toBe(429);
  const limit = toast(screen, 'بلغت الحد اليومي لإعادة إرسال فاتورة هذا الطلب. حاول مرة أخرى غداً.');
  await expect(limit).toBeVisible();
  // Toasts only inform: the X is their only button.
  await expect(limit.getByRole('button')).toHaveCount(1);
  expect(invoicesOf(number)).toBe(1 + RESENDS_PER_DAY);

  // English says the same, and an order cancelled while the page was open loses the button.
  await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
  await browser.reload();
  const inEnglish = main.getByRole('button', 'Send invoice again');
  await inEnglish.tap();
  await expect(toast(screen, 'You have reached today’s limit for sending the invoice of this order again. Try again tomorrow.')).toBeVisible({ timeout: 10_000 });
  await browser.route(RESEND, (route) => route.fulfill({ status: 409, json: { code: 'order_cancelled', message: 'Cancelled.' } }));
  await inEnglish.tap();
  await expect(toast(screen, 'This order was cancelled, so its invoice is not sent.')).toBeVisible();
  await expect(main.getByText('This order is cancelled')).toBeVisible();
  await expect(inEnglish).toHaveCount(0);
});

test('the order page offers the invoice again as one more of its own buttons', { tags: ['live-model'], timeout: 120_000 }, async ({ app, agent, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  const { number, link } = ratingRequests()[1];
  await browser.setViewport({ width: 390, height: 844 });
  await browser.goto(link.split('?')[0]);
  await signIn(screen);
  await expect(main.getByRole('heading', `الطلب ${number}`)).toBeVisible({ timeout: 10_000 });
  // The rating window opens by itself over the page and is not what this test judges.
  await screen.getByRole('complementary', RATING_WINDOW.ar).getByRole('button', 'ليس الآن').last().tap();
  await expect(main.getByRole('button', 'إعادة إرسال الفاتورة')).toBeVisible();
  await agent.assert(
    'In the first card, under the order number and its line of date, product count and price, one small outlined gold button reads إعادة إرسال الفاتورة. It lines up with the right edge of that text, has clear space above the order stages below it, and its label is not cut off.',
    { vision: 'only', timeout: 120_000 },
  );
});
