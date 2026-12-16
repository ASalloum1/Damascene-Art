import { test } from '@e2e-dev/web';
import type { Screen } from 'e2e';
import { credentials, expect } from 'e2e';
import { toast } from './support/toast.ts';

// #243 round 2. The register 422 carries `error_codes` (backend CustomerRegisterRequest):
// a taken email is a Toast plus a mark under the field that stays. A Toast only informs: its one
// button is the close X (owner, 2026-12-13, ADR 0034); the page's own «سجّل الدخول» leads to sign-in.
// a too long or invalid email is a field error; a 429 or a server failure is a Toast.
// Real submits reach the customer-register limiter (backend/config/auth.php), per IP, and
// every E2E request comes from 127.0.0.1; the default-path stack keeps its cache between
// runs. So this file sends 4 real attempts a run and stubs the rest: two back-to-back runs
// stay under the minute limit.
const TAKEN_TOAST = {
  ar: 'هذا البريد الإلكتروني مسجّل مسبقاً، سجّل الدخول أو استخدم بريداً آخر.',
  en: 'This email is already registered. Sign in or use another email.',
};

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
  await main.getByLabel(english ? 'Address' : 'العنوان').fill('Damascus');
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

test('a taken email shows a Toast with no action for about 8 seconds and a field mark that stays', async ({ app, browser, screen }) => {
  const taken = credentials.user('customer').username;
  const main = screen.getByRole('main');
  const email = main.getByLabel('البريد الإلكتروني');

  await app.open('/register');
  await expect(main.getByRole('heading', 'إنشاء حساب جديد')).toBeVisible();
  await expect(main.getByRole('group', 'بياناتك')).toBeVisible();
  await expect(main.getByRole('group', 'عنوان التوصيل')).toBeVisible();
  await expect(main.getByRole('group', 'كلمة المرور')).toBeVisible();
  await expect(main.getByLabel('اللغة')).toHaveCount(0);
  await expect(main.getByLabel('المظهر')).toHaveCount(0);
  await fillForm(screen, taken);
  await main.getByRole('button', 'إنشاء الحساب').tap();

  const arToast = toast(screen, TAKEN_TOAST.ar);
  await expect(arToast).toBeVisible({ timeout: 10_000 });
  // Only the close X, drawn without a box.
  await expect(arToast.getByRole('button')).toHaveCount(1);
  await expect(arToast.getByRole('button', 'إغلاق الإشعار')).toBeVisible();
  expect(await closeButtonLook(browser, TAKEN_TOAST.ar)).toBe('none rgba(0, 0, 0, 0)');
  await expect(main.getByText(TAKEN_TOAST.ar)).toHaveCount(0);
  await expect(main.getByText('مسجّل مسبقاً', { exact: true })).toBeVisible();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(main).not.toContainText('Validation failed');

  // Still up after the default 4 s, gone by about 8 s; the field mark stays.
  await new Promise((resolve) => setTimeout(resolve, 5_500));
  await expect(arToast).toBeVisible();
  await expect(arToast).toBeHidden({ timeout: 5_000 });
  await expect(main.getByText('مسجّل مسبقاً', { exact: true })).toBeVisible();
  await expect(email).toHaveAttribute('aria-invalid', 'true');

  // Changing the email clears the mark.
  await email.fill(`x${taken}`);
  await expect(main.getByText('مسجّل مسبقاً', { exact: true })).toHaveCount(0);
  await expect(email).toHaveAttribute('aria-invalid', 'false');

  // English: the same Toast and mark; the X closes the Toast at once, the mark stays, and the
  // page's own «Sign in» leads to sign-in.
  await switchToEnglish(screen);
  await main.getByLabel('Email address').fill(taken);
  await main.getByRole('button', 'Create account').tap();
  const enToast = toast(screen, TAKEN_TOAST.en);
  await expect(enToast).toBeVisible({ timeout: 10_000 });
  await expect(enToast.getByRole('button')).toHaveCount(1);
  await expect(main.getByText('Already registered', { exact: true })).toBeVisible();
  // Well under the Toast's 8 s, so only the X can hide it in time.
  await enToast.getByRole('button', 'Close').tap();
  await expect(enToast).toBeHidden({ timeout: 2_000 });
  await expect(main.getByText('Already registered', { exact: true })).toBeVisible();
  await main.getByRole('button', 'Sign in').tap();
  await expect(browser).toHaveURL('/login');
});

test('a too long or invalid email is named under the field, not as already registered', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const tooLong = `${'a'.repeat(250)}@example.com`;

  await app.open('/register');
  await fillForm(screen, tooLong);
  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expect(main.getByText('البريد الإلكتروني أطول من المسموح.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveAttribute('aria-invalid', 'true');
  await expect(screen.getByText(TAKEN_TOAST.ar)).toHaveCount(0);
  await expect(main.getByText('مسجّل مسبقاً', { exact: true })).toHaveCount(0);

  // The page's own check passes it; the server's email rule refuses the double dot.
  await main.getByLabel('البريد الإلكتروني').fill('huda..haddad@example.com');
  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expect(main.getByText('أدخل بريداً إلكترونياً صحيحاً.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('البريد الإلكتروني أطول من المسموح.')).toHaveCount(0);
  await expect(screen.getByText(TAKEN_TOAST.ar)).toHaveCount(0);

  // Caught before sending: also under the field.
  await main.getByLabel('البريد الإلكتروني').fill('not-an-email');
  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expect(main.getByText('أدخل بريداً إلكترونياً صحيحاً.')).toBeVisible();
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveAttribute('aria-invalid', 'true');

  // English copy for the server's too_long code; stubbed to keep the real attempts at 4.
  await browser.route('**/api/customers/register', (route) => route.fulfill({ status: 422, json: {
    message: 'Validation failed.',
    errors: { email: ['The email field must not be greater than 255 characters.'] },
    error_codes: { email: 'too_long' },
  } }));
  await switchToEnglish(screen);
  await main.getByLabel('Email address').fill(tooLong);
  await main.getByRole('button', 'Create account').tap();
  await expect(main.getByText('This email is too long.')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText(TAKEN_TOAST.en)).toHaveCount(0);
});

test('too many attempts and server failures are Toasts', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const answers = [
    { status: 429, json: { error_code: 'rate_limited', message: 'Too many registration attempts. Try again later.' }, headers: { 'Retry-After': '60' } },
    { status: 500, json: { message: 'Unable to register customer right now.' } },
    { status: 429, json: { error_code: 'rate_limited', message: 'Too many registration attempts. Try again later.' }, headers: { 'Retry-After': '60' } },
  ];
  await browser.route('**/api/customers/register', (route) => route.fulfill(answers.shift()!));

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
});
