import { test } from '@e2e-dev/web';
import type { Screen } from 'e2e';
import { expect } from 'e2e';
import { toast } from './support/toast.ts';

// #243 round 2. The register 422 carries `error_codes` (backend CustomerRegisterRequest):
// a too long or invalid email is a field error; a 429 or a server failure is a Toast. A Toast only
// informs: its one button is the close X (owner, 2026-12-13, ADR 0034). An address that already has
// an account is no error: activation.e2e.ts signs up with one (#383).
// Real submits reach the customer-register limiter (backend/config/auth.php), per IP, and
// every E2E request comes from 127.0.0.1; the default-path stack keeps its cache between
// runs. So this file sends 2 real attempts a run and stubs the rest.
async function switchToEnglish(screen: Screen) {
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await header.getByRole('button', /Account menu/).tap();
}

async function fillForm(screen: Screen, email: string, english = false) {
  const main = screen.getByRole('main');
  await main.getByLabel(english ? 'First name' : 'الاسم الأول').fill('Huda');
  await main.getByLabel(english ? 'Last name' : 'اسم العائلة').fill('Haddad');
  await main.getByLabel(english ? 'Email address' : 'البريد الإلكتروني').fill(email);
  await main.getByLabel(english ? 'Phone number' : 'رقم الهاتف').fill('0999000243');
  // A throwaway password: these accounts are never created.
  await main.getByLabel(english ? 'Password' : 'كلمة المرور', { exact: true }).fill('Register-243-r2');
  await main.getByLabel(english ? 'Confirm password' : 'تأكيد كلمة المرور').fill('Register-243-r2');
}

/** The close X draws no box of its own: no border and no background (owner, 2026-12-13). */
async function closeButtonLook(browser, text: string) {
  return browser.evaluate((wanted: string) => {
    const item = [...document.querySelectorAll('[role="alert"]')].find((node) => (node.textContent ?? '').includes(wanted));
    const close = item?.querySelector('button');
    if (!close) return 'missing';
    const style = getComputedStyle(close);
    return `${style.borderTopStyle} ${style.backgroundColor}`;
  }, text);
}

test('a failure Toast has no action, only a close X without a box', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/register', (route) => route.fulfill({ status: 500, json: { message: 'Unable to register customer right now.' } }));

  await app.open('/register');
  await expect(main.getByRole('heading', 'إنشاء حساب جديد')).toBeVisible();
  await expect(main.getByRole('group', 'بياناتك')).toBeVisible();
  // Addresses belong to the account page and the order (owner, 2026-12-23, ADR 0055).
  await expect(main.getByRole('group')).toHaveCount(2);
  await expect(main.getByLabel('العنوان')).toHaveCount(0);
  await expect(main.getByRole('group', 'كلمة المرور')).toBeVisible();
  await expect(main.getByLabel('اللغة')).toHaveCount(0);
  await expect(main.getByLabel('المظهر')).toHaveCount(0);
  await fillForm(screen, 'new.customer.243@example.com');
  await main.getByRole('button', 'إنشاء الحساب').tap();

  const failed = toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(failed).toBeVisible({ timeout: 10_000 });
  await expect(failed.getByRole('button')).toHaveCount(1);
  await expect(failed.getByRole('button', 'إغلاق الإشعار')).toBeVisible();
  expect(await closeButtonLook(browser, 'حدث خطأ في الخادم')).toBe('none rgba(0, 0, 0, 0)');
});

test('a too long or invalid email is named under the field', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const tooLong = `${'a'.repeat(250)}@example.com`;

  await app.open('/register');
  await fillForm(screen, tooLong);
  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expect(main.getByText('البريد الإلكتروني أطول من المسموح.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveAttribute('aria-invalid', 'true');

  // The page's own check passes it; the server's email rule refuses the double dot.
  await main.getByLabel('البريد الإلكتروني').fill('huda..haddad@example.com');
  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expect(main.getByText('أدخل بريداً إلكترونياً صحيحاً.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('البريد الإلكتروني أطول من المسموح.')).toHaveCount(0);

  // Caught before sending: also under the field.
  await main.getByLabel('البريد الإلكتروني').fill('not-an-email');
  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expect(main.getByText('أدخل بريداً إلكترونياً صحيحاً.')).toBeVisible();
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveAttribute('aria-invalid', 'true');

  // English copy for the server's too_long code; stubbed to keep the real attempts at 2.
  await browser.route('**/api/customers/register', (route) => route.fulfill({ status: 422, json: {
    message: 'Validation failed.',
    errors: { email: ['The email field must not be greater than 255 characters.'] },
    error_codes: { email: 'too_long' },
  } }));
  await switchToEnglish(screen);
  await main.getByLabel('Email address').fill(tooLong);
  await main.getByRole('button', 'Create account').tap();
  await expect(main.getByText('This email is too long.')).toBeVisible({ timeout: 10_000 });
});

test('too many attempts, server failures and no answer are Toasts', async ({ app, browser, screen }) => {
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

  await app.open('/register');
  await fillForm(screen, 'new.customer.243@example.com');
  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expect(toast(screen, 'محاولات كثيرة لإنشاء حساب، انتظر بضع دقائق ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('محاولات كثيرة لإنشاء حساب', { exact: false })).toHaveCount(0);
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveAttribute('aria-invalid', 'false');

  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toHaveCount(0);
  await expect(main).not.toContainText('Unable to register');

  await switchToEnglish(screen);
  await main.getByRole('button', 'Create account').tap();
  const enLimit = toast(screen, 'Too many attempts to create an account. Wait a few minutes and try again.');
  await expect(enLimit).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText('Too many registration attempts')).toHaveCount(0);
  // Well under the Toast's 4 s timer, so only the Close button can hide it in time.
  await enLimit.getByRole('button', 'Close').tap();
  await expect(enLimit).toBeHidden({ timeout: 1_000 });

  await main.getByRole('button', 'Create account').tap();
  await expect(toast(screen, 'Could not reach the server. Check the connection and try again.')).toBeVisible({ timeout: 10_000 });
});
