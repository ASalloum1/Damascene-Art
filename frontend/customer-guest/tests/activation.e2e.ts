import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { waitForEmail } from '../../tests/support/capturedEmails.mjs';
import { emailedLink, saveFirstAddress, scanLink, signIn, signUp } from './support/account.ts';
import { addProductToCart } from './support/customer-api.ts';
import { LOOKS, problemsAtBothSizes, saveLook } from './support/looks.ts';
import { toast } from './support/toast.ts';

// #383: sign-up answers the same for every email, and an account opens only from the emailed
// link. The stack keeps its limiter between runs, so each run signs up with its own address.
// This file sends 3 real sign-ups and 2 requests for a link.
const PASSWORD = 'Activation-383';
const run = Date.now();
const SENT_AGAIN = 'إن كان حسابك بانتظار التفعيل، فسيصلك رابط جديد قريباً.';

test('a new customer signs up without an address, opens the emailed link, signs in and completes an order', { timeout: 90_000 }, async ({ app, browser, screen }) => {
  const email = `activation.${run}@example.com`;
  const main = screen.getByRole('main');
  await signUp(app, screen, email, PASSWORD);
  await expect(browser).toHaveURL('/check-email');
  const link = await emailedLink('activate', email);

  await scanLink(link);
  await app.open(link);

  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await expect(toast(screen, 'تم تفعيل حسابك، سجّل الدخول الآن.')).toBeVisible();
  await expect(main.getByRole('heading', 'تسجيل الدخول')).toBeVisible();
  await signIn(screen, email, PASSWORD);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await expect(main.getByText('Huda', { exact: false }).first()).toBeVisible();

  // The order asks for the address, which sign-up did not (owner, 2026-12-23).
  await addProductToCart(browser, 'Wooden Box');
  await app.open('/checkout');
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('Huda', { timeout: 10_000 });
  await expect(main.getByLabel('رقم الهاتف')).toHaveValue('0999000379');
  await saveFirstAddress(screen);
  await main.getByRole('button', 'تأكيد الطلب').tap();
  await expect(main.getByRole('heading', 'شكراً لك! تم تأكيد طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });

  await app.open('/about');
  await app.open(link);
  await expect(main.getByRole('heading', 'حسابك مفعّل')).toBeVisible({ timeout: 10_000 });
});

test('an account that is not activated asks for a new link from the sign-in page', async ({ app, browser, screen }) => {
  const email = `activation.again.${run}@example.com`;
  const main = screen.getByRole('main');
  const newLink = main.getByRole('button', 'إرسال رابط جديد');
  await signUp(app, screen, email, PASSWORD);
  const oldLink = await emailedLink('activate', email);
  await main.getByRole('button', 'سجّل الدخول').tap();

  await signIn(screen, email, 'not-the-password');
  await expect(toast(screen, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.')).toBeVisible({ timeout: 10_000 });
  await expect(newLink).toHaveCount(0);
  // A screen reader announces the button only in a region that was there before it.
  const announced = main.getByRole('status');
  await expect(announced).toHaveCount(1);

  await signIn(screen, email, PASSWORD);
  await expect(toast(screen, 'حسابك لم يُفعّل بعد.')).toBeVisible({ timeout: 10_000 });
  await expect(announced.getByRole('button', 'إرسال رابط جديد')).toBeVisible();
  await expect(browser).toHaveURL('/login');
  await newLink.tap();
  await expect(toast(screen, SENT_AGAIN)).toBeVisible({ timeout: 10_000 });
  const link = await emailedLink('activate', email, 2);

  await app.open(oldLink);
  await expect(main.getByRole('heading', 'هذا الرابط لا يعمل')).toBeVisible({ timeout: 10_000 });
  // The new link in the same tab: only the part after # changes, so the page does not load again.
  await browser.evaluate((hash: string) => { window.location.hash = hash; }, new URL(link).hash);
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await signIn(screen, email, PASSWORD);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
});

test('signing up with an address that has an account looks the same and emails its owner', async ({ app, screen }) => {
  const known = credentials.user('customer').username;
  await signUp(app, screen, known, PASSWORD);

  await expect(screen.getByRole('alert')).toHaveCount(0);
  const email = await waitForEmail({ to: known, subject: 'لديك حساب' });
  expect(email.links.some((link: string) => link.endsWith('/login'))).toBe(true);
  expect(email.links.some((link: string) => link.endsWith('/forgot-password'))).toBe(true);
  expect(email.links.some((link: string) => link.includes('/activate'))).toBe(false);
});

test('an expired link says why and asks for the email to send a new one to', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let requests = 0;
  await browser.route('**/api/customers/activation', (route) => {
    requests += 1;
    return route.fulfill({ status: 410, json: { message: 'This link has expired.', code: 'link_expired' } });
  });
  await app.open('/activate#expired');
  await expect(main.getByRole('heading', 'انتهت صلاحية الرابط')).toBeVisible({ timeout: 10_000 });

  const send = main.getByRole('button', 'إرسال رابط جديد');
  await send.tap();
  const email = main.getByLabel('البريد الإلكتروني');
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await email.fill(`nobody.${run}@example.com`);
  await send.tap();
  await expect(toast(screen, SENT_AGAIN)).toBeVisible({ timeout: 10_000 });
  // One link, one request: a second would answer for a link the first has used.
  expect(requests).toBe(1);
});

test('a failed activation can be tried again, and a failed request for a link says so', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const answers = [
    { status: 500, json: { message: 'Unable to activate the account right now.' } },
    { status: 200, json: { data: { status: 'already_active' } } },
  ];
  await browser.route('**/api/customers/activation', (route) => route.fulfill(answers.shift()!));
  await browser.route('**/api/customers/activation-link', (route) => route.fulfill({ status: 429, json: { error_code: 'rate_limited', message: 'Too many requests for an email. Try again later.' } }));
  await app.open('/activate#token');
  await expect(main.getByRole('heading', 'تعذّر تفعيل الحساب')).toBeVisible({ timeout: 10_000 });
  await expect(main).not.toContainText('Unable to activate');
  await main.getByRole('button', 'إعادة المحاولة').tap();
  const active = main.getByRole('heading', 'حسابك مفعّل');
  await expect(active).toBeVisible({ timeout: 10_000 });
  // The pressed button is gone, so the keyboard goes on from the heading.
  await expect(active).toBeFocused();

  await app.open('/check-email');
  await main.getByLabel('البريد الإلكتروني').fill('huda@example.com');
  await main.getByRole('button', 'إرسال رابط جديد').tap();
  await expect(toast(screen, 'طلبات كثيرة لرابط جديد، انتظر بضع دقائق ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
});

test('a visitor signed in with another account is told to sign out before using the new one', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/customers/activation', (route) => route.fulfill({ status: 200, json: { data: { status: 'activated' } } }));
  await app.open('/activate#token');

  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await expect(toast(screen, 'تم تفعيل الحساب الجديد. أنت الآن داخل بحساب آخر، فسجّل الخروج منه أولاً.')).toBeVisible();
});

// languages-themes.e2e.ts opens /check-email and /activate as they are. These states need an answer first.
const TEXT = {
  ar: { expired: 'انتهت صلاحية الرابط', active: 'حسابك مفعّل', email: 'البريد الإلكتروني', password: 'كلمة المرور', signIn: 'تسجيل الدخول', newLink: 'إرسال رابط جديد' },
  en: { expired: 'This link has expired', active: 'Your account is active', email: 'Email address', password: 'Password', signIn: 'Sign in', newLink: 'Send a new link' },
};

for (const [language, theme] of LOOKS) {
  test(`the activation states read well in ${language} and ${theme}`, { timeout: 90_000 }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const text = TEXT[language];
    const answers = [
      { status: 410, json: { code: 'link_expired' } },
      { status: 200, json: { data: { status: 'already_active' } } },
    ];
    await browser.route('**/api/customers/activation', (route) => route.fulfill(answers.shift()!));
    await browser.route('**/api/customers/login', (route) => route.fulfill({ status: 403, json: { code: 'not_activated' } }));
    await app.open('/faq');
    await saveLook(browser, language, theme);

    const problems: string[] = [];
    await app.open('/activate#expired');
    await expect(main.getByRole('heading', text.expired)).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'expired link', language, theme));

    await app.open('/faq');
    await app.open('/activate#used');
    await expect(main.getByRole('heading', text.active)).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'active account', language, theme));

    await app.open('/login');
    await main.getByLabel(text.email).fill('huda@example.com');
    await main.getByLabel(text.password).fill(PASSWORD);
    await main.getByRole('button', text.signIn).tap();
    await expect(main.getByRole('button', text.newLink)).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'sign-in before activation', language, theme));
    expect(problems.join('\n')).toBe('');
  });
}
