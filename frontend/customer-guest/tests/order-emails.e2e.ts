import { readFileSync } from 'node:fs';
import { test, type Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Screen } from 'e2e';
import { capturedEmails, waitForEmail } from '../../tests/support/capturedEmails.mjs';
import { apiAnswer } from './support/account.ts';
import { fromAccount, readIn } from './support/header.ts';
import { LOOKS, problemsAtBothSizes, saveLook } from './support/looks.ts';
import { orderTitle, ratingTag, ratingWindow, receipt, signInAtOrder } from './support/orders.ts';
import { toast } from './support/toast.ts';

// #382: what a customer does with the emails about an order. E2EReturnWindowSeeder.php gives
// return-window@example.com a Wall Hanging delivered 5 days ago and a Ramadan Candle Set delivered
// today, through the services the apps call. So each order has already sent its invoice and its
// rating request, and the older one is not the order the site asks about by itself.
// A function, because `e2e list` loads this file outside a run, where credentials cannot be read.
const customer = () => credentials.user('returnWindow').username;
const RATING_REQUEST = 'كيف كان تعاملك معنا في طلبك رقم ';
const INVOICE_BUTTON = 'أرسل الفاتورة إلى بريدي';
// The stack runs with the store's own limit.
const RESENDS_PER_DAY = Number(readFileSync(new URL('../../../backend/config/mail.php', import.meta.url), 'utf8')
  .match(/'invoice_resends_per_day' => (\d+),/)![1]);

/** Both delivered orders, the older first: the number in each rating request and its button's link. */
function ratingRequests() {
  return capturedEmails()
    .filter((email) => email.to.includes(customer()) && email.subject.startsWith(RATING_REQUEST))
    .map((email) => ({
      number: email.subject.match(/ORD-\d{8}-\d{4}/)![0],
      link: email.links.find((link) => link.includes('/orders/'))!,
    }));
}

const invoicesOf = (number: string) => capturedEmails().filter((email) => email.subject === `فاتورة طلبك ${number}`).length;

/** The rating window in every language and theme at both widths, on the page that is open. */
async function lookEverywhere(browser: Browser, screen: Screen, state: string, path: string) {
  const problems: string[] = [];
  for (const [language, theme] of LOOKS) {
    await saveLook(browser, language, theme);
    await browser.reload();
    await expect(ratingWindow(screen)).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, state, language, theme, path));
  }
  await saveLook(browser, 'ar', 'light');
  await browser.setViewport({ width: 1280, height: 844 });
  await browser.reload();
  expect.soft(problems.join('\n')).toBe('');
}

test('the button of a rating request opens the rating of that order, signed out and not the latest', { timeout: 180_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const rating = ratingWindow(screen);
  await app.open('/');
  const [older, latest] = ratingRequests();
  const orderPage = new URL(older.link).pathname;

  await signInAtOrder(browser, screen, older.link, 'returnWindow');
  await expect.soft(rating).toContainText(older.number, { timeout: 10_000 });
  await expect.soft(browser).toHaveURL(new RegExp(`${orderPage}\\?rate=store$`));

  // Still that order after a reload, in every look.
  await lookEverywhere(browser, screen, 'rating asked for', orderPage);
  await expect.soft(rating).toContainText(older.number);

  // The star a finger meets lies over the control itself.
  await browser.locator('dialog label').filter({ hasText: /^4 نجوم/ }).tap();
  await rating.getByRole('button', 'إرسال').tap();
  await expect.soft(rating.getByText('شكراً لك! وصلنا تقييمك وننشره بعد المراجعة.')).toBeVisible({ timeout: 10_000 });
  await rating.getByRole('button', 'إغلاق', { exact: true }).last().tap();
  await expect.soft(rating).toHaveCount(0);
  await expect.soft(browser).toHaveURL(orderPage);
  // The order's page now shows the rating instead of the button that asks for one.
  await expect.soft(orderTitle(screen, 'وصلك طلبك')).toBeVisible();
  await expect.soft(receipt(screen)).toContainText(older.number);
  await expect.soft(main.getByRole('img', '4 من 5')).toBeVisible();
  await expect.soft(main.getByText('بانتظار المراجعة', { exact: true })).toBeVisible();
  await expect.soft(main.getByRole('button', 'قيّم تعاملك مع المتجر')).toHaveCount(0);

  // Closed stays closed: on another page, where the other order does not ask in its place, and on Back.
  await fromAccount(screen, 'حسابي');
  await expect(main.getByRole('navigation', 'أقسام حسابك')).toBeVisible({ timeout: 10_000 });
  await expect.soft(ratingTag(screen)).toHaveCount(0);
  await browser.back();
  await expect.soft(orderTitle(screen, 'وصلك طلبك')).toBeVisible({ timeout: 10_000 });
  await expect.soft(rating).toHaveCount(0);

  // The same email again: the order is rated, so its rating shows.
  await browser.goto(older.link);
  await expect.soft(rating).toContainText(`تقييمك للمتجر في طلب \u2066${older.number}\u2069`, { timeout: 10_000 });
  await expect.soft(rating.getByText('4 نجوم، جيد جداً')).toBeVisible();
  await expect.soft(rating.getByText('بانتظار المراجعة', { exact: true })).toBeVisible();
  await expect.soft(rating.getByRole('radio')).toHaveCount(0);
  await lookEverywhere(browser, screen, 'rating already given', orderPage);
  await rating.getByRole('button', 'إغلاق', { exact: true }).last().tap();
  await expect.soft(rating).toHaveCount(0);

  // «ليس الآن» on the other request also holds on the next visit, where the site would ask about it by itself.
  await browser.goto(latest.link);
  await expect.soft(rating).toContainText(latest.number, { timeout: 10_000 });
  await rating.getByRole('button', 'ليس الآن').tap();
  await expect.soft(rating).toHaveCount(0);
  const pending = browser.waitForResponse('**/api/customers/store-feedback/pending');
  await app.open('/account');
  expect.soft((await (await pending).json<{ data: { order: { order_number: string } } }>()).data.order.order_number).toBe(latest.number);
  await fromAccount(screen, 'المفضلة');
  await expect(main.getByRole('heading', { level: 1 })).toContainText('المفضلة', { timeout: 10_000 });
  await expect.soft(ratingTag(screen)).toHaveCount(0);

  // An order that no longer counts as received explains itself. The status is a stand-in: staff
  // corrected the delivery after the email left.
  const answer = await apiAnswer<{ data: { order: { status: string } } }>(browser, `/api/customers${new URL(latest.link).pathname}`);
  answer.data.order.status = 'processing';
  await browser.route(/\/api\/customers\/orders\/\d+$/, (route) => route.fulfill({ status: 200, json: answer }));
  await browser.goto(latest.link);
  await expect.soft(rating).toContainText('يمكنك تقييم المتجر بعد استلام الطلب', { timeout: 10_000 });
  await expect.soft(rating.getByRole('radio')).toHaveCount(0);
  await lookEverywhere(browser, screen, 'rating not open', new URL(latest.link).pathname);
});

test('a rating link of another customer opens nothing of the order', async ({ app, browser, screen }) => {
  await app.open('/');
  const [older] = ratingRequests();
  await signInAtOrder(browser, screen, older.link, 'customer');
  await expect.soft(orderTitle(screen, 'لم نجد هذا الطلب')).toBeVisible({ timeout: 10_000 });
  await expect.soft(screen.getByRole('main')).not.toContainText(older.number);
  await expect.soft(screen.getByRole('dialog')).toHaveCount(0);
});

test('a customer asks for the invoice of an order again, as often as a day allows', { timeout: 120_000 }, async ({ app, browser, screen }) => {
  const RESEND = '**/api/customers/orders/*/invoice';
  const main = screen.getByRole('main');
  const again = main.getByRole('button', INVOICE_BUTTON);
  const onItsWay = toast(screen, `فاتورة طلبك في طريقها إلى بريدك الإلكتروني \u2066${customer()}\u2069`);
  await app.open('/');
  const { number, link } = ratingRequests()[1];
  await signInAtOrder(browser, screen, link.split('?')[0], 'returnWindow');
  await expect.soft(receipt(screen)).toContainText(number, { timeout: 10_000 });
  expect(invoicesOf(number)).toBe(1); // checkout sent it

  for (let sent = 2; sent <= 1 + RESENDS_PER_DAY; sent += 1) {
    const [response] = await Promise.all([browser.waitForResponse(RESEND), again.tap()]);
    expect(response.status).toBe(202);
    await expect.soft(onItsWay).toBeVisible();
    await waitForEmail({ to: customer(), subject: `فاتورة طلبك ${number}`, count: sent });
    expect(invoicesOf(number)).toBe(sent);
  }

  const [refused] = await Promise.all([browser.waitForResponse(RESEND), again.tap()]);
  expect(refused.status).toBe(429);
  const limit = toast(screen, 'بلغت الحد اليومي لإعادة إرسال فاتورة هذا الطلب. أعد المحاولة غداً.');
  await expect.soft(limit).toBeVisible();
  // Toasts only inform: the X is their only button.
  await expect.soft(limit.getByRole('button')).toHaveCount(1);
  expect(invoicesOf(number)).toBe(1 + RESENDS_PER_DAY);

  // English says the same, and an order cancelled while the page was open loses the button.
  await readIn(screen, 'en');
  const inEnglish = main.getByRole('button', 'Email me the invoice');
  await inEnglish.tap();
  await expect.soft(toast(screen, 'You have reached today’s limit for sending the invoice of this order again. Try again tomorrow.')).toBeVisible({ timeout: 10_000 });
  await browser.route(RESEND, (route) => route.fulfill({ status: 409, json: { code: 'order_cancelled', message: 'Cancelled.' } }));
  await inEnglish.tap();
  await expect.soft(toast(screen, 'This order was cancelled, so its invoice is not sent.')).toBeVisible();
  await expect.soft(orderTitle(screen, 'This order was cancelled')).toBeVisible();
  await expect.soft(inEnglish).toHaveCount(0);
});

test('the paper of an order ends with a button that sends the invoice again', { tags: ['live-model'], timeout: 120_000 }, async ({ app, agent, browser, screen }) => {
  await app.open('/');
  const { number, link } = ratingRequests()[1];
  await browser.setViewport({ width: 390, height: 844 });
  await signInAtOrder(browser, screen, link.split('?')[0], 'returnWindow');
  await expect(receipt(screen)).toContainText(number, { timeout: 10_000 });
  const again = receipt(screen).getByRole('button', INVOICE_BUTTON);
  await expect(again).toBeVisible();
  await again.scrollIntoView();
  await agent.assert(
    'On the light sheet of paper that lists the order, under the rows with the amounts, the last of which starts with المبلغ الكلي, stands one outlined button that reads أرسل الفاتورة إلى بريدي. The button lies completely inside the sheet, touches neither the last row of amounts above it nor the torn lower edge of the sheet, and its label is on one line and not cut off.',
    { vision: 'only', timeout: 120_000 },
  );
});
