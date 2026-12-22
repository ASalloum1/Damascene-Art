import { test, type Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { capturedEmails, waitForEmail } from '../../tests/support/capturedEmails.mjs';
import { lookProblems, readPageLook } from '../../tests/support/pageLook.mjs';
import { addProductToCart, emptyCart } from './support/customer-api.ts';

// #381: the order invoice, from the checkout to the order its button opens. The stack keeps each
// email as a file instead of sending it. This customer is not the shared `customer` session, so
// signing out here leaves that session alone.
const CUSTOMER = 'supportUploads';
const PRODUCT = 'Copper Tray';
const COPY = {
  ar: {
    confirm: 'تأكيد الطلب',
    title: 'شكراً لك! تم تأكيد طلبك',
    onItsWay: (email: string) => `فاتورة طلبك في طريقها إلى بريدك الإلكتروني ${email}`,
  },
  en: {
    confirm: 'Confirm order',
    title: 'Thank you! Your order is confirmed',
    onItsWay: (email: string) => `Your order invoice is on its way to ${email}`,
  },
};

async function signIn(screen, name: typeof CUSTOMER | 'customer') {
  const customer = credentials.user(name);
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
}

async function signOut(screen) {
  const header = screen.getByRole('banner');
  await header.getByRole('button', / قائمة الحساب$/).tap();
  await header.getByRole('button', 'تسجيل الخروج').tap();
  await expect(header.getByRole('button', 'الدخول قائمة الحساب')).toBeVisible({ timeout: 10_000 });
}

function savePreferences(browser: Browser, language: 'ar' | 'en', theme: 'light' | 'dark') {
  return browser.evaluate(([lang, mode]) => {
    localStorage.setItem('damascene.auth.customer.language.v1', lang);
    localStorage.setItem('damascene.auth.customer.theme.v1', mode);
  }, [language, theme]);
}

/** Signs in on the open sign-in page, buys one product, and returns the number its confirmation shows. */
async function confirmOrder({ app, browser, screen }, language: 'ar' | 'en', theme: 'light' | 'dark'): Promise<string> {
  const main = screen.getByRole('main');
  await signIn(screen, CUSTOMER);
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/account');
  await emptyCart(browser);
  await addProductToCart(browser, PRODUCT);
  await savePreferences(browser, language, theme);
  await app.open('/checkout');
  await expect(main.getByText(PRODUCT, { exact: true })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', COPY[language].confirm).tap();
  await expect(main.getByRole('heading', COPY[language].title, { level: 1 })).toBeVisible({ timeout: 10_000 });
  return (await main.getByText(/^ORD-\d{8}-\d{4}$/).textContent())!.trim();
}

test('a confirmed order sends one invoice, and its button opens that order after sign-in', { timeout: 180_000 }, async ({ app, browser, screen }) => {
  const customer = credentials.user(CUSTOMER).username;
  const main = screen.getByRole('main');
  await app.open('/login');
  const orderNumber = await confirmOrder({ app, browser, screen }, 'ar', 'light');
  await expect(main.getByText(COPY.ar.onItsWay(customer))).toBeVisible();

  const invoice = await waitForEmail({ to: customer, subject: orderNumber });
  expect(invoice.subject).toBe(`فاتورة طلبك ${orderNumber}`);
  expect(invoice.to).toEqual([customer]);
  for (const fact of ['dir="rtl"', orderNumber, PRODUCT, '$65.00', 'Corniche Street', 'الدفع عند الاستلام', 'src="cid:']) {
    expect(invoice.html).toContain(fact);
  }
  const link = invoice.links.find((address) => address.includes('/orders/'))!;

  // Signed out, the button asks to sign in first. A phone can reload the page while the customer
  // looks for the password, and the order still opens after it.
  await signOut(screen);
  await browser.goto(link);
  await expect(browser).toHaveURL('/login', { timeout: 15_000 });
  await browser.reload();
  await signIn(screen, CUSTOMER);
  await expect(main.getByRole('heading', `الطلب ${orderNumber}`)).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL(new URL(link).pathname);
  await expect(main.getByRole('region', 'المنتجات').getByText(PRODUCT)).toBeVisible();

  // Another customer who gets hold of the link sees nothing of the order.
  await signOut(screen);
  await browser.goto(link);
  await expect(browser).toHaveURL('/login', { timeout: 15_000 });
  await signIn(screen, 'customer');
  await expect(main.getByText('لم نجد هذا الطلب', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(main).not.toContainText(orderNumber);
  await expect(main).not.toContainText(PRODUCT);

  expect(capturedEmails().filter((email) => email.subject.includes(orderNumber))).toHaveLength(1);
});

test('an order confirmed in English gets an English invoice, and its confirmation reads well in every look', { timeout: 180_000 }, async ({ app, browser, screen }) => {
  const customer = credentials.user(CUSTOMER).username;
  const main = screen.getByRole('main');
  // No address inside a link decides where sign-in returns to.
  await app.open('/login?next=https://example.com/orders/1&returnTo=//example.com');
  const orderNumber = await confirmOrder({ app, browser, screen }, 'en', 'dark');

  const invoice = await waitForEmail({ to: customer, subject: orderNumber });
  expect(invoice.subject).toBe(`Invoice for your order ${orderNumber}`);
  expect(invoice.html).toContain('dir="ltr"');
  expect(invoice.html).toContain('Cash on delivery');

  // languages-themes.e2e.ts opens /confirmation without an order, so the page with one is checked here.
  const problems: string[] = [];
  for (const [language, theme] of [['en', 'dark'], ['en', 'light'], ['ar', 'light'], ['ar', 'dark']] as const) {
    await savePreferences(browser, language, theme);
    await browser.reload();
    await expect(main.getByText(COPY[language].onItsWay(customer))).toBeVisible({ timeout: 10_000 });
    for (const width of [1280, 390]) {
      await browser.setViewport({ width, height: 844 });
      const look = await browser.evaluate(readPageLook);
      problems.push(...lookProblems(look, { language, theme, where: `confirmation at ${width}px`, path: '/confirmation' }));
    }
  }
  expect(problems.join('\n')).toBe('');
});

test('the confirmation tells the customer where the invoice is going', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/login');
  await confirmOrder({ app, browser, screen }, 'ar', 'light');
  await expect(screen.getByRole('main').getByText(COPY.ar.onItsWay(credentials.user(CUSTOMER).username))).toBeVisible();
  // The site scrolls smoothly to the top of a new page.
  await expect.poll(() => browser.evaluate(() => Math.round(window.scrollY))).toBeLessThan(100);
  await agent.assert(
    'Under the green check mark and the thank-you heading, the order number is followed by one calm sentence in Arabic saying the order invoice is on its way to customer2@example.com. The sentence is centred and reads easily, and neither it nor the email address is cut off or touches the order details card below it.',
    { vision: 'only', timeout: 120_000 },
  );
});
