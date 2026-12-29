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
    'An Arabic sign-in page. A wide dark filled button تسجيل الدخول is followed by the small word أو between two thin lines, and then by a white button with a thin outline that is as wide as the dark one. The white button shows the Google G in its four colours, red, yellow, green and blue, to the right of the clearly readable dark words الدخول عبر Google. Nothing overlaps the two buttons.',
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
    'A phone page in English on a very dark reddish-brown background. A light filled button "Next: Password" is followed by the small word "or" between two thin lines, and then by a white button of the same width that reads "Continue with Google" in clearly readable dark text. Its Google G has its four colours, red, yellow, green and blue. Nothing covers either button.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('what is typed into the sign-up form stands where it belongs', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 1000 });
  await app.open('/register');
  const main = screen.getByRole('main');
  await main.getByLabel('الاسم الأول').fill('هدى');
  await main.getByLabel('اسم العائلة').fill('حداد');
  await main.getByLabel('البريد الإلكتروني').fill('huda@example.com');
  await main.getByLabel('رقم الهاتف').fill('0987654321');
  await agent.assert(
    'An Arabic sign-up form with four fields: two names, an email and a phone, and none about a delivery address. Every label stands at the right edge above its field. In the two name fields هدى and حداد stand at the right end. The email huda@example.com and the phone 0987654321 each start at the left end of their field. Nothing overlaps.',
    { vision: 'only', timeout: 120_000 },
  );

  await main.getByRole('button', 'التالي: كلمة المرور').tap();
  await main.getByLabel('كلمة المرور', { exact: true }).fill('Shown-389');
  await main.getByLabel('تأكيد كلمة المرور').fill('Shown-389');
  // Both shown, so the runner paints neither field black.
  const eyes = main.getByRole('button', 'أظهر كلمة المرور');
  await expect(eyes).toHaveCount(2);
  for (const eye of [eyes.first(), eyes.last()]) {
    await eye.tap();
    await expect(eye).toHaveAttribute('aria-pressed', 'true');
  }
  await agent.assert(
    'An Arabic form with two password fields. Shown-389 stands in both of them and starts at the left end of its field. At the right end of each field is a small crossed-out eye, which the text does not touch. Every label stands at the right edge above its field, and nothing overlaps.',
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
    'A phone page in Arabic on a very dark reddish-brown background shows a large light heading, one short paragraph that reads easily, then one light filled button دخول المدراء with dark text, and below it one underlined link. The button is clearly the main action. Nothing covers these words and none of them is cut off.',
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
    'A light phone page in English shows a large dark heading, then a short paragraph in which the email address rana.haddad@mail.example.com stands out in bold and is not cut off. Below it are the label Password, a solid black block with which the screenshot always covers the field, one dark filled button "Sign in", and two underlined links. All the words outside that block read easily and nothing overlaps them.',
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
  const section = screen.getByRole('main').getByRole('region', 'بياناتك');
  await section.getByRole('button', 'إنشاء كلمة مرور').tap();
  await expect(section.getByRole('status').filter({ hasText: 'customer1@example.com' })).toBeVisible({ timeout: 10_000 });
  // The whole part about the password in one screenshot.
  await browser.evaluate(() => {
    [...document.querySelectorAll('main .hm-says')].find((part) => part.textContent?.includes('customer1@example.com') && part.querySelector('[role=status] strong'))
      ?.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await agent.assert(
    'A phone page in Arabic. A short sentence about signing in with Google is followed by a sentence that shows the email address customer1@example.com in bold, whole and not cut off, then by a sentence of help, and then by an outlined button إرسال رابط جديد. These words read easily, none of them pale or faint, and the button covers none of them.',
    { vision: 'only', timeout: 120_000 },
  );
});
