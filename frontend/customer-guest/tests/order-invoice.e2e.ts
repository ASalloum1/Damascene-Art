import { test, type Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { capturedEmails, waitForEmail } from '../../tests/support/capturedEmails.mjs';
import { signInAs } from './support/account.ts';
import { addProductToCart, emptyCart } from './support/customer-api.ts';
import { fromAccount, guestButton } from './support/header.ts';
import { LOOKS, problemsAtBothSizes, saveLook } from './support/looks.ts';
import { orderTitle, receipt, signInAtOrder } from './support/orders.ts';

// #381: the order invoice, from the checkout to the order its button opens. The stack keeps each
// email as a file instead of sending it. This customer is not the shared `customer` session, so
// signing out here leaves that session alone.
const CUSTOMER = 'supportUploads';
const PRODUCT = 'Copper Tray';
const COPY = {
  ar: {
    review: 'راجع طلبك وأكّده',
    confirm: 'تأكيد الطلب',
    thanks: 'شكراً لك! تم تأكيد طلبك',
    onItsWay: (email: string) => `فاتورة طلبك في طريقها إلى بريدك الإلكتروني \u2066${email}\u2069`,
  },
  en: {
    review: 'Look over your order and confirm it',
    confirm: 'Confirm order',
    thanks: 'Thank you! Your order is confirmed',
    onItsWay: (email: string) => `Your order invoice is on its way to \u2066${email}\u2069`,
  },
};
type Page = { app: App; browser: Browser; screen: Screen };
const scrolled = (browser: Browser) => browser.evaluate(() => Math.round(window.scrollY));

async function signOut(screen: Screen) {
  await fromAccount(screen, 'تسجيل الخروج');
  await expect(guestButton(screen)).toBeVisible({ timeout: 10_000 });
}

/** Signs in on the open sign-in page, buys one product, and returns the number its confirmation shows. */
async function buy({ app, browser, screen }: Page, language: 'ar' | 'en', theme: 'light' | 'dark'): Promise<string> {
  const main = screen.getByRole('main');
  await signInAs(screen, CUSTOMER);
  await expect(main.getByRole('navigation', 'أقسام حسابك')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/account');
  await emptyCart(browser);
  await addProductToCart(browser, PRODUCT);
  await saveLook(browser, language, theme);
  await app.open('/checkout');
  await expect(main.getByRole('heading', COPY[language].review)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(PRODUCT, { exact: true })).toBeVisible();
  // On a phone the button stands far down the page, so where the next page opens says something.
  await browser.setViewport({ width: 390, height: 844 });
  const confirm = main.getByRole('button', COPY[language].confirm);
  await confirm.scrollIntoView();
  expect(await scrolled(browser)).toBeGreaterThan(300);
  await confirm.tap();
  const thanks = main.getByRole('status').filter({ hasText: COPY[language].thanks });
  await expect(thanks).toBeVisible({ timeout: 10_000 });
  return (await thanks.getByText(/^ORD-\d{8}-\d{4}$/).textContent())!.trim();
}

test('a confirmed order sends one invoice, and its button opens that order after sign-in', { timeout: 180_000 }, async ({ app, browser, screen }) => {
  const customer = credentials.user(CUSTOMER).username;
  const main = screen.getByRole('main');
  await app.open('/login');
  const orderNumber = await buy({ app, browser, screen }, 'ar', 'light');
  await expect.soft(main.getByText(COPY.ar.onItsWay(customer))).toBeVisible();
  // The page opens at its very top, so the header covers nothing of it.
  await expect.poll(() => scrolled(browser)).toBe(0);
  await browser.setViewport({ width: 1280, height: 720 });

  const invoice = await waitForEmail({ to: customer, subject: orderNumber });
  expect(invoice.subject).toBe(`فاتورة طلبك ${orderNumber}`);
  expect(invoice.to).toEqual([customer]);
  for (const fact of ['dir="rtl"', orderNumber, PRODUCT, '$65.00', 'Corniche Street', 'الدفع عند الاستلام', 'src="cid:']) {
    expect(invoice.html).toContain(fact);
  }
  const link = invoice.links.find((address) => address.includes('/orders/'))!;

  // Signed out, the page behind the button asks to sign in first, and the order still opens after it.
  await signOut(screen);
  await signInAtOrder(browser, screen, link, CUSTOMER);
  await expect.soft(orderTitle(screen, 'وصلنا طلبك')).toBeVisible({ timeout: 10_000 });
  await expect.soft(browser).toHaveURL(new URL(link).pathname);
  await expect.soft(receipt(screen)).toContainText(orderNumber);
  await expect.soft(receipt(screen).getByText(PRODUCT)).toBeVisible();

  // Another customer who gets hold of the link sees nothing of the order.
  await signOut(screen);
  await signInAtOrder(browser, screen, link, 'customer');
  await expect.soft(orderTitle(screen, 'لم نجد هذا الطلب')).toBeVisible({ timeout: 10_000 });
  await expect.soft(main).not.toContainText(orderNumber);
  await expect.soft(main).not.toContainText(PRODUCT);

  expect(capturedEmails().filter((email) => email.subject.includes(orderNumber))).toHaveLength(1);
});

test('an order confirmed in English gets an English invoice, and its confirmation reads well in every look', { timeout: 180_000 }, async ({ app, browser, screen }) => {
  const customer = credentials.user(CUSTOMER).username;
  const main = screen.getByRole('main');
  // No address inside a link decides where sign-in returns to.
  await app.open('/login?next=https://example.com/orders/1&returnTo=//example.com');
  const orderNumber = await buy({ app, browser, screen }, 'en', 'dark');

  const invoice = await waitForEmail({ to: customer, subject: orderNumber });
  expect(invoice.subject).toBe(`Invoice for your order ${orderNumber}`);
  expect(invoice.html).toContain('dir="ltr"');
  expect(invoice.html).toContain('Cash on delivery');

  // languages-themes.e2e.ts opens /confirmation without an order, so the page with one is checked here.
  const problems: string[] = [];
  for (const [language, theme] of LOOKS) {
    await saveLook(browser, language, theme);
    await browser.reload();
    await expect.soft(main.getByText(COPY[language].onItsWay(customer))).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'confirmation', language, theme, '/confirmation'));
  }
  expect(problems.join('\n')).toBe('');
});

test('the confirmation tells the customer where the invoice is going', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/login');
  await buy({ app, browser, screen }, 'ar', 'light');
  const sentence = screen.getByRole('main').getByText(COPY.ar.onItsWay(credentials.user(CUSTOMER).username));
  await expect(sentence).toBeVisible();
  await sentence.scrollIntoView();
  await agent.assert(
    'Under the small word الفاتورة stands one calm sentence in Arabic saying that the order invoice is on its way to customer2@example.com. The sentence starts at the right edge like the word above it and reads easily, not pale or faint, and neither it nor the email address is cut off or runs over anything else.',
    { vision: 'only', timeout: 120_000 },
  );
});
