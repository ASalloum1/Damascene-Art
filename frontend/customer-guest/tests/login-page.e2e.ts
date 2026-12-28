import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInAs } from './support/account.ts';
import { accountButton, banner, cartLink } from './support/header.ts';
import { trouble } from './support/toast.ts';

test('sign-in focuses the first missing credential on each submit', async ({ app, screen }) => {
  await app.open('/login');
  const main = screen.getByRole('main');
  const email = main.getByLabel('البريد الإلكتروني');
  const submit = main.getByRole('button', 'تسجيل الدخول');
  const required = main.getByText('هذا الحقل مطلوب');
  await submit.tap();
  await expect.soft(email).toBeFocused();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(required).toHaveCount(2);
  await email.fill('visitor@example.com');
  await submit.tap();
  await expect(main.getByLabel('كلمة المرور')).toBeFocused();
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  await expect(required).toHaveCount(1);
});

test('registration focuses the first missing field even when an earlier value is invalid', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    if (location.pathname === '/register') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  await app.open('/register');
  const main = screen.getByRole('main');
  const firstName = main.getByLabel('First name');
  const lastName = main.getByLabel('Last name');
  const submit = main.getByRole('button', 'Next: Password');
  await submit.tap();
  await expect.soft(firstName).toBeFocused();
  await firstName.fill('Huda');
  await submit.tap();
  await expect.soft(lastName).toBeFocused();
  await lastName.fill('Haddad');
  await main.getByLabel('Email address').fill('invalid');
  await submit.tap();
  const phone = main.getByLabel('Phone number');
  await expect(phone).toBeFocused();
  // The other wrong field says so too, and takes the focus once nothing is missing.
  const email = main.getByLabel('Email address');
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await phone.fill('0999000243');
  await submit.tap();
  await expect(email).toBeFocused();
  await email.fill('visitor@example.com');
  await submit.tap();

  // The second step has the same rule.
  await expect(main.getByRole('heading', 'Choose a password')).toBeFocused();
  await main.getByLabel('Password', { exact: true }).fill('short');
  const create = main.getByRole('button', 'Create account');
  await create.tap();
  await expect(main.getByLabel('Confirm password')).toBeFocused();
  await expect(trouble(screen, 'Check the highlighted fields and try again.')).toBeVisible();
});

test('the sign-in page offers only what works: a forgotten password and Google, and no other social sign-in button', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/login');
  await expect(main.getByRole('button', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('heading', 'تسجيل الدخول')).toBeVisible();
  await expect(main.getByRole('link', 'دخول المدراء')).toHaveAttribute('href', '/staff/login');
  await expect(main.getByRole('switch', /تذكرني/)).toBeVisible();
  await expect(main.getByText('يبقى دخولك 30 يوماً على هذا الجهاز.')).toBeVisible();
  // The language is chosen in the header alone.
  await expect(banner(screen).getByRole('button', 'English')).toBeVisible();
  await expect(main.getByRole('button', 'English')).toHaveCount(0);
  await expect(main.getByRole('button', 'الدخول عبر Google')).toBeVisible();
  // The server has no route behind these.
  await expect(main.getByRole('button', /Facebook|Apple/)).toHaveCount(0);
  await main.getByRole('link', 'نسيت كلمة المرور؟').tap();
  await expect(browser).toHaveURL('/forgot-password');
});

test('a cart click during sign-in wins even if the session is checked again before the page opens', async ({ app, browser, screen }) => {
  await app.open('/login');
  await expect(screen.getByRole('main').getByRole('button', 'تسجيل الدخول')).toBeVisible();
  // Keep the next pages on the way while the header is already usable.
  const pages = Promise.withResolvers<void>(), session = Promise.withResolvers<void>();
  await browser.route(/\.(?:tsx|js)(\?|$)/, async (route) => { await pages.promise; await route.continue(); });
  try {
    await signInAs(screen, 'customer');
    await expect(accountButton(screen)).toBeVisible();
    await expect(browser).toHaveURL('/login');
    await cartLink(screen).tap();
    // Coming back to the tab checks who is signed in, without changing where the customer wants to go.
    await browser.route('**/api/customers/me', async (route) => { await session.promise; await route.continue(); });
    const checking = screen.getByRole('main').getByText('جارٍ التحقق من الجلسة…');
    await browser.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(checking).toBeVisible();
    session.resolve();
    await expect(checking).toHaveCount(0);
  } finally {
    session.resolve();
    pages.resolve();
  }
  await expect(browser).toHaveURL('/cart');
  await expect(screen.getByRole('main').getByRole('heading', 'سلتك', { level: 1 })).toBeVisible();
});

test('the order that a visitor asked for still opens after the forgotten password and sign-up pages', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const main = screen.getByRole('main');
  await app.open('/orders/1');
  await expect(main.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('link', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/login');

  await main.getByRole('link', 'نسيت كلمة المرور؟').tap();
  await expect(browser).toHaveURL('/forgot-password');
  // A phone can reload the page while the customer looks for the password.
  await browser.reload();
  await main.getByRole('link', 'سجّل الدخول').tap();
  await expect(browser).toHaveURL('/login');
  await main.getByRole('link', 'سجّل الآن').tap();
  await expect(browser).toHaveURL('/register');
  await main.getByRole('link', 'سجّل الدخول').tap();
  await expect(browser).toHaveURL('/login');

  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/orders/1', { timeout: 10_000 });
});
