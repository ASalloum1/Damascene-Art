import { test } from '@e2e-dev/web';
import type { Screen } from 'e2e';
import { expect } from 'e2e';
import { fillSignUpDetails } from './support/account.ts';
import { banner, readIn } from './support/header.ts';
import { toasts, trouble } from './support/toast.ts';

// #243 round 2. The register 422 carries `error_codes` (backend CustomerRegisterRequest): a too long or
// invalid email is a field error. A 429 or a server failure is said beside the button (ADR 0066). An address
// that already has an account is no error: activation.e2e.ts signs up with one (#383).
// Real submits reach the customer-register limiter (backend/config/auth.php), per IP, and
// every E2E request comes from 127.0.0.1; the default-path stack keeps its cache between
// runs. So this file sends 2 real attempts a run and stubs the rest.

/** Fills both steps of the open Arabic sign-up page and sends them. */
async function register(screen: Screen, email: string) {
  const main = screen.getByRole('main');
  await fillSignUpDetails(screen, email, { phone: '0999000243' });
  // A throwaway password: these accounts are never created.
  await main.getByLabel('كلمة المرور', { exact: true }).fill('Register-243-r2');
  await main.getByLabel('تأكيد كلمة المرور').fill('Register-243-r2');
  await main.getByRole('button', 'إنشاء الحساب').tap();
}

test('sign-up asks for four details and a password, and for no address', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/register');
  await expect(main.getByRole('heading', 'إنشاء حساب جديد')).toBeVisible();
  // Addresses belong to the account page and the order (owner, 2026-12-23, ADR 0055).
  await expect(main.getByRole('textbox')).toHaveCount(4);
  // The language is chosen in the header alone.
  await expect(banner(screen).getByRole('button', 'English')).toBeVisible();
  await expect(main.getByRole('button', 'English')).toHaveCount(0);
  await fillSignUpDetails(screen, 'new.customer.243@example.com');
  await expect(main.getByRole('textbox')).toHaveCount(2);

  // What was typed waits in the first step.
  await main.getByRole('button', 'رجوع إلى بياناتك').tap();
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveValue('new.customer.243@example.com');
});

test('a too long or invalid email is named under the field', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const tooLong = `${'a'.repeat(250)}@example.com`;

  const email = main.getByLabel('البريد الإلكتروني'), wrong = main.getByText('أدخل بريداً إلكترونياً صحيحاً.'), long = main.getByText('البريد الإلكتروني أطول من المسموح.');
  const next = main.getByRole('button', 'التالي: كلمة المرور'), send = main.getByRole('button', 'إنشاء الحساب');
  await app.open('/register');
  await register(screen, tooLong);
  // The refused field stands in the first step, so that step opens.
  await expect(long).toBeVisible({ timeout: 10_000 });
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toBeFocused();

  // The page's own check passes it; the server's email rule refuses the double dot.
  await email.fill('huda..haddad@example.com');
  await next.tap();
  await send.tap();
  await expect(wrong).toBeVisible({ timeout: 10_000 });
  await expect(long).toHaveCount(0);

  // Caught before sending: also under the field.
  await email.fill('not-an-email');
  await expect(wrong).toHaveCount(0);
  await next.tap();
  await expect(wrong).toBeVisible();
  await expect(email).toHaveAttribute('aria-invalid', 'true');

  // English copy for the server's too_long code; stubbed to keep the real attempts at 2.
  await browser.route('**/api/customers/register', (route) => route.fulfill({ status: 422, json: {
    message: 'Validation failed.',
    errors: { email: ['The email field must not be greater than 255 characters.'] },
    error_codes: { email: 'too_long' },
  } }));
  await readIn(screen, 'en');
  await main.getByLabel('Email address').fill(tooLong);
  await main.getByRole('button', 'Next: Password').tap();
  await main.getByRole('button', 'Create account').tap();
  await expect(main.getByText('This email is too long.')).toBeVisible({ timeout: 10_000 });
});

test('too many attempts, server failures and no answer are said beside the button', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const answers = [
    { status: 429, json: { error_code: 'rate_limited', message: 'Too many registration attempts. Try again later.' }, headers: { 'Retry-After': '60' } },
    { status: 500, json: { message: 'Unable to register customer right now.' } },
    { status: 429, json: { error_code: 'rate_limited', message: 'Too many registration attempts. Try again later.' }, headers: { 'Retry-After': '60' } },
  ];
  // After the last answer the server is out of reach.
  await browser.route('**/api/customers/register', (route) => {
    const answer = answers.shift();
    return answer ? route.fulfill(answer) : route.abort();
  });

  const send = main.getByRole('button', 'إنشاء الحساب');
  const limit = trouble(screen, 'محاولات كثيرة لإنشاء حساب، انتظر بضع دقائق ثم أعد المحاولة.'), failure = trouble(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await app.open('/register');
  await register(screen, 'new.customer.243@example.com');
  await expect(limit).toBeVisible({ timeout: 10_000 });
  await expect(toasts(screen)).toHaveCount(0);
  // Nothing is wrong with what was typed, so the password step stays open as it is, and the same button sends it again.
  await expect(main.getByRole('heading', 'اختر كلمة المرور')).toBeVisible();

  await send.tap();
  await expect(failure).toBeVisible({ timeout: 10_000 });
  await expect(limit).toHaveCount(0);
  await expect(main).not.toContainText('Unable to register');

  await readIn(screen, 'en');
  await main.getByRole('button', 'Create account').tap();
  await expect(trouble(screen, 'Too many attempts to create an account. Wait a few minutes and try again.')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText('Too many registration attempts')).toHaveCount(0);

  await main.getByRole('button', 'Create account').tap();
  await expect(trouble(screen, 'Could not reach the server. Check the connection and try again.')).toBeVisible({ timeout: 10_000 });
});
