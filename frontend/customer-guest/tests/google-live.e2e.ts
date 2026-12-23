import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { apiAnswer } from './support/account.ts';
import { saveLook } from './support/looks.ts';

// #389, ADR 0027: judgments a locator cannot state about the screens of sign-in with Google. CI has no
// model, so it skips live-model tests. The answers of the return page are made here, because the journeys
// through the real routes are in google-sign-in.e2e.ts and google-account-page.e2e.ts.
// The runner paints password fields black in its screenshots, so no judgment is about such a field.
const VERIFY = '**/api/customers/google/verify';
const LOGIN = '**/api/customers/google/login';
const RETURN = '/login/google?state=a-state&code=a-code';
const verified = { json: { data: { status: 'verified' } } };

test('the Google button stands apart from the sign-in form on an Arabic computer', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/login');
  await expect(screen.getByRole('main').getByRole('button', 'الدخول عبر Google')).toBeVisible({ timeout: 10_000 });
  await agent.assert(
    'On the white half of an Arabic card, a wide solid gold button تسجيل الدخول is followed by the small word أو between two thin lines, and then by a white button with a thin outline that is as wide as the gold one. The white button shows the Google G in its four colours, red, yellow, green and blue, to the right of the clearly readable dark words الدخول عبر Google. The three small lines with links come after it, and nothing overlaps.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the Google button reads easily after the register form on a dark English phone', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await saveLook(browser, 'en', 'dark');
  await app.open('/register');
  await expect(screen.getByRole('main').getByRole('button', 'Continue with Google')).toBeVisible({ timeout: 10_000 });
  // The form is taller than the phone: the end of it, below the sticky header, in one screenshot.
  await browser.evaluate(() => {
    [...document.querySelectorAll('main button')].find((button) => button.textContent?.trim() === 'Continue with Google')
      ?.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await agent.assert(
    'On a dark navy page in English, a wide solid gold button is followed by the small word or between two thin lines, and then by an outlined button of the same width that reads Continue with Google in clearly readable light text. Its Google G has its four colours, red, yellow, green and blue, on a small white shape, so that it does not sink into the dark button. Nothing covers either button.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the sign-up form shows where Arabic names, an email, a phone and a shown password start', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 1000 });
  await app.open('/register');
  const main = screen.getByRole('main');
  await main.getByLabel('الاسم الأول').fill('هدى');
  await main.getByLabel('البريد الإلكتروني').fill('huda@example.com');
  await main.getByLabel('رقم الهاتف').fill('0987654321');
  await main.getByLabel('كلمة المرور', { exact: true }).fill('Shown-389');
  await main.getByLabel('تأكيد كلمة المرور').fill('Shown-389');
  // Both shown, so the runner paints neither field black. A pressed eye changes its name.
  await main.getByRole('button', 'إظهار كلمة المرور').first().tap();
  await main.getByRole('button', 'إظهار كلمة المرور').tap();
  await expect(main.getByRole('button', 'إظهار كلمة المرور')).toHaveCount(0);
  await agent.assert(
    'On the white half of an Arabic card, a sign-up form has two groups, بياناتك and كلمة المرور, and none about a delivery address. Every label stands at the right edge above its field. In the first name field هدى stands at the right end, and the grey example in the family name field stands at the right end too. The email huda@example.com, the phone 0987654321 and Shown-389 in both password fields each start at the left end of their field. At the right end of each password field is a small crossed-out eye, which the text does not touch. Nothing overlaps.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a manager who picked Google sees where to sign in on a dark Arabic phone', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await saveLook(browser, 'ar', 'dark');
  await browser.route(VERIFY, (route) => route.fulfill(verified));
  await browser.route(LOGIN, (route) => route.fulfill({ status: 403, json: { code: 'wrong_portal', login_url: '/staff/login' } }));
  await app.open(RETURN);
  await expect(screen.getByRole('main').getByRole('heading', 'هذا الحساب مخصّص لمدخل المدراء')).toBeVisible({ timeout: 10_000 });
  await agent.assert(
    'A dark navy card in Arabic shows a large light heading, one short paragraph of light grey text that reads easily, then one wide solid gold button دخول المدراء with dark text, and below it one small underlined gold link. The button is clearly the main action. Nothing overlaps and no text is cut off.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a customer who has to type the password once sees which account it is for on an English phone', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await saveLook(browser, 'en', 'light');
  await browser.route(VERIFY, (route) => route.fulfill(verified));
  await browser.route(LOGIN, (route) => route.fulfill({ status: 409, json: { code: 'password_needed', email: 'rana.haddad@mail.example.com' } }));
  await app.open(RETURN);
  await expect(screen.getByRole('main').getByLabel('Password')).toBeVisible({ timeout: 10_000 });
  await agent.assert(
    'A white card in English shows a large dark heading, then a short paragraph in which the email address rana.haddad@mail.example.com stands out in bold and is not cut off. Below it are one field labelled Password, one wide solid gold button Sign in, and two small lines with underlined links. The words read easily and nothing overlaps.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a customer without a password sees that a link is on its way on an Arabic phone', { tags: ['live-model'], session: 'customer', timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  const me = await apiAnswer<{ data: { user: Record<string, unknown> } }>(browser, '/api/customers/me');
  await browser.route('**/api/customers/me', (route) => route.fulfill({ json: { data: { user: { ...me.data.user, has_password: false } } } }));
  await browser.route('**/api/customers/profile/password-link', (route) => route.fulfill({ status: 202, json: { message: 'Check your email to continue.' } }));
  await app.open('/account');
  const section = screen.getByRole('main').getByRole('region', 'كلمة المرور');
  await section.getByRole('button', 'إنشاء كلمة مرور').tap();
  await expect(section.getByRole('status')).toContainText('customer1@example.com', { timeout: 10_000 });
  // Below the sticky header, with the whole section in one screenshot.
  await browser.evaluate(() => {
    document.getElementById('account-b-password')?.closest('section')?.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await agent.assert(
    'In a white card in Arabic, the heading كلمة المرور has a small key icon, with a short grey sentence under it on one or two lines, and then an outlined button إرسال رابط جديد. Below them a green message shows the email address customer1@example.com, which is not cut off, and a grey help text follows it. The texts read easily, and the button covers none of them.',
    { vision: 'only', timeout: 120_000 },
  );
});
