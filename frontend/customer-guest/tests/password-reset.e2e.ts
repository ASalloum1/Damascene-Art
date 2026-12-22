import { test, type Browser } from '@e2e-dev/web';
import type { App, Screen } from 'e2e';
import { expect } from 'e2e';
import { capturedEmails, waitForEmail } from '../../tests/support/capturedEmails.mjs';
import { lookProblems, readPageLook } from '../../tests/support/pageLook.mjs';
import { toast } from './support/toast.ts';

// #384: a customer who forgot the password chooses a new one through an emailed link. The stack
// keeps its limiter between runs, so each run signs up with its own address. This file sends 2 real
// sign-ups and 5 requests for a link. The account waits for activation, and the link opens it too.
const OLD = 'Forgotten-384';
const NEW = 'Remembered-384';
const run = Date.now();
const OVER = 'هذا الرابط لم يعد يعمل';

async function signUp(app: App, screen: Screen, email: string) {
  const main = screen.getByRole('main');
  await app.open('/register');
  await main.getByLabel('الاسم الأول').fill('Huda');
  await main.getByLabel('اسم العائلة').fill('Haddad');
  await main.getByLabel('البريد الإلكتروني').fill(email);
  await main.getByLabel('رقم الهاتف').fill('0999000384');
  await main.getByLabel('العنوان').fill('Damascus');
  await main.getByLabel('كلمة المرور', { exact: true }).fill(OLD);
  await main.getByLabel('تأكيد كلمة المرور').fill(OLD);
  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expect(main.getByRole('heading', 'افتح بريدك الإلكتروني')).toBeVisible({ timeout: 10_000 });
}

async function signIn(screen: Screen, email: string, password: string) {
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(email);
  await main.getByLabel('كلمة المرور').fill(password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
}

/** Asks on the «نسيت كلمة المرور» page, which must be open. */
async function askForLink(screen: Screen, email: string) {
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'نسيت كلمة المرور؟')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('البريد الإلكتروني').fill(email);
  await main.getByRole('button', 'إرسال الرابط').tap();
  await expect(main.getByRole('heading', 'افتح بريدك الإلكتروني')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(email)).toBeVisible();
  // An outage of the mail service can hold the message for hours, so the page gives no time.
  await expect(main).not.toContainText('دقائق');
}

async function passwordLink(email: string, count = 1): Promise<string> {
  const { links } = await waitForEmail({ to: email, subject: 'اختر كلمة مرور جديدة', count });
  return links.find((link: string) => link.includes('/reset-password#'))!;
}

async function fillNewPassword(screen: Screen, password: string, confirmation = password) {
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'كلمة مرور جديدة')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('كلمة المرور', { exact: true }).fill(password);
  await main.getByLabel('تأكيد كلمة المرور').fill(confirmation);
  await main.getByRole('button', 'حفظ كلمة المرور').tap();
}

test('a customer who forgot the password chooses a new one from the emailed link and signs in with it', { timeout: 90_000 }, async ({ app, browser, screen }) => {
  const email = `forgotten.${run}@example.com`;
  const main = screen.getByRole('main');
  await signUp(app, screen, email);
  await app.open('/login');
  await main.getByRole('button', 'نسيت كلمة المرور؟').tap();
  await expect(browser).toHaveURL('/forgot-password');
  await askForLink(screen, email);
  const link = await passwordLink(email);

  // An email scanner that only loads the address uses nothing up.
  expect((await fetch(link)).status).toBe(200);
  await app.open(link);
  await fillNewPassword(screen, 'short', 'short');
  await expect(main.getByLabel('كلمة المرور', { exact: true })).toBeFocused();
  await expect(main.getByText('كلمة المرور 8 أحرف على الأقل')).toBeVisible();
  await fillNewPassword(screen, NEW, 'another-password');
  await expect(main.getByLabel('تأكيد كلمة المرور')).toBeFocused();
  await expect(main.getByText('التأكيد لا يطابق كلمة المرور')).toBeVisible();
  await fillNewPassword(screen, NEW);

  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await expect(toast(screen, 'تم تغيير كلمة المرور، سجّل الدخول بها الآن.')).toBeVisible();
  await signIn(screen, email, OLD);
  await expect(toast(screen, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.')).toBeVisible({ timeout: 10_000 });
  await signIn(screen, email, NEW);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });

  // The link works once. It says why, and leads to a new one.
  await app.open('/about');
  await app.open(link);
  await expect(main.getByRole('heading', OVER)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('يعمل الرابط لمدة ساعة ومرة واحدة', { exact: false })).toBeVisible();
  await main.getByRole('button', 'طلب رابط جديد').tap();
  await expect(browser).toHaveURL('/forgot-password');
});

test('a new password signs out the browser that was signed in, and only the newest link works', { timeout: 90_000 }, async ({ app, browser, screen }) => {
  const email = `forgotten.again.${run}@example.com`;
  const main = screen.getByRole('main');
  await signUp(app, screen, email);
  await app.open('/forgot-password');
  await askForLink(screen, email);
  await app.open(await passwordLink(email));
  await fillNewPassword(screen, OLD);
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await signIn(screen, email, OLD);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });

  await app.open('/forgot-password');
  await askForLink(screen, email);
  const replaced = await passwordLink(email, 2);
  await main.getByRole('button', 'إرسال رابط جديد').tap();
  await expect(toast(screen, 'إن كان لديك حساب بهذا البريد، فسيصلك رابط جديد قريباً.')).toBeVisible({ timeout: 10_000 });
  const newest = await passwordLink(email, 3);

  await app.open(replaced);
  await expect(main.getByRole('heading', OVER)).toBeVisible({ timeout: 10_000 });
  // The new link in the same tab: only the part after # changes, so the page does not load again.
  await browser.evaluate((hash: string) => { window.location.hash = hash; }, new URL(newest).hash);
  await fillNewPassword(screen, NEW);
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await expect(main.getByRole('heading', 'تسجيل الدخول')).toBeVisible();
  await app.open('/account');
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
});

test('an address without an account sees the same page, and can be corrected', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const email = `nobody.${run}@example.com`;
  await app.open('/forgot-password');
  const send = main.getByRole('button', 'إرسال الرابط');
  await send.tap();
  const address = main.getByLabel('البريد الإلكتروني');
  await expect(address).toBeFocused();
  await expect(address).toHaveAttribute('aria-invalid', 'true');
  await askForLink(screen, email);
  // The pressed button is gone, so the keyboard goes on from the heading.
  await expect(main.getByRole('heading', 'افتح بريدك الإلكتروني')).toBeFocused();
  await expect(screen.getByRole('alert')).toHaveCount(0);
  expect(capturedEmails().filter((sent) => sent.to.includes(email))).toEqual([]);

  await main.getByRole('button', 'اكتب بريداً آخر').tap();
  await expect(main.getByRole('heading', 'نسيت كلمة المرور؟')).toBeFocused();
});

test('a failure says so and keeps what was typed', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/password-reset-link', (route) => route.fulfill({ status: 429, json: { error_code: 'rate_limited', message: 'Too many requests for an email. Try again later.' } }));
  await app.open('/forgot-password');
  await main.getByLabel('البريد الإلكتروني').fill('huda@example.com');
  await main.getByRole('button', 'إرسال الرابط').tap();
  await expect(toast(screen, 'طلبات كثيرة لرابط جديد، انتظر بضع دقائق ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByLabel('البريد الإلكتروني')).toHaveValue('huda@example.com');

  const answers = [
    { status: 500, json: { message: 'Unable to update password right now.' } },
    { status: 422, json: { message: 'Validation failed.', errors: { password: ['The password field must be at least 8 characters.'] }, error_codes: { password: 'too_short' } } },
    { status: 410, json: { message: 'This link does not work any more.', code: 'link_invalid' } },
  ];
  await browser.route('**/api/customers/password-reset/check', (route) => route.fulfill({ status: 204 }));
  await browser.route('**/api/customers/password-reset', (route) => route.fulfill(answers.shift()!));
  await app.open('/reset-password#token');
  await fillNewPassword(screen, NEW);
  await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
  // The passwords are still there: empty fields would not reach the server's next answer.
  await main.getByRole('button', 'حفظ كلمة المرور').tap();
  await expect(main.getByText('كلمة المرور 8 أحرف على الأقل')).toBeVisible({ timeout: 10_000 });
  // The link can end while the page is open.
  await main.getByRole('button', 'حفظ كلمة المرور').tap();
  await expect(main.getByRole('heading', OVER)).toBeFocused({ timeout: 10_000 });
});

test('a request that never reaches the server says so in the words of the other pages', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const unreachable = toast(screen, 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.');
  await browser.route('**/api/customers/password-reset-link', (route) => route.abort());
  await app.open('/forgot-password');
  await main.getByLabel('البريد الإلكتروني').fill('huda@example.com');
  await main.getByRole('button', 'إرسال الرابط').tap();
  await expect(unreachable).toBeVisible({ timeout: 10_000 });

  await browser.route('**/api/customers/password-reset/check', (route) => route.fulfill({ status: 204 }));
  await browser.route('**/api/customers/password-reset', (route) => route.abort());
  await app.open('/reset-password#token');
  await fillNewPassword(screen, NEW);
  await expect(unreachable).toBeVisible({ timeout: 10_000 });
});

test('a visitor signed in with another account is told to sign out before using the new password', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/customers/password-reset/check', (route) => route.fulfill({ status: 204 }));
  await browser.route('**/api/customers/password-reset', (route) => route.fulfill({ status: 200, json: { message: 'Password updated successfully.' } }));
  await app.open('/reset-password#token');
  await fillNewPassword(screen, NEW);

  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await expect(toast(screen, 'تم تغيير كلمة المرور. أنت الآن داخل بحساب آخر، فسجّل الخروج منه أولاً.')).toBeVisible();
});

// languages-themes.e2e.ts opens both pages as they are. These states need an answer first.
const LOOKS = [['ar', 'light'], ['ar', 'dark'], ['en', 'light'], ['en', 'dark']] as const;
const TEXT = {
  ar: { email: 'البريد الإلكتروني', send: 'إرسال الرابط', sent: 'افتح بريدك الإلكتروني', title: 'كلمة مرور جديدة', save: 'حفظ كلمة المرور', required: 'هذا الحقل مطلوب', over: OVER },
  en: { email: 'Email address', send: 'Send the link', sent: 'Check your email', title: 'New password', save: 'Save password', required: 'This field is required', over: 'This link no longer works' },
};

async function problemsAtBothSizes(browser: Browser, where: string, language: 'ar' | 'en', theme: 'light' | 'dark') {
  const problems: string[] = [];
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    await browser.setViewport(viewport);
    problems.push(...lookProblems(await browser.evaluate(readPageLook), { language, theme, where: `${where} at ${viewport.width}px` }));
  }
  return problems;
}

for (const [language, theme] of LOOKS) {
  test(`the password pages read well in ${language} and ${theme}`, { timeout: 90_000 }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const text = TEXT[language];
    await browser.route('**/api/customers/password-reset-link', (route) => route.fulfill({ status: 202, json: { message: 'Check your email to continue.' } }));
    await browser.route('**/api/customers/password-reset/check', (route) => route.fulfill({ status: JSON.parse(route.request.postData!).token === 'over' ? 410 : 204 }));
    await app.open('/faq');
    await browser.evaluate(([lang, mode]) => {
      localStorage.setItem('damascene.auth.customer.language.v1', lang);
      localStorage.setItem('damascene.auth.customer.theme.v1', mode);
    }, [language, theme]);

    const problems: string[] = [];
    await app.open('/forgot-password');
    await main.getByLabel(text.email).fill('a.customer.with.quite.a.long.email.address@mail.example.com');
    await main.getByRole('button', text.send).tap();
    await expect(main.getByRole('heading', text.sent)).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'link sent', language, theme));

    await app.open('/reset-password#works');
    await expect(main.getByRole('heading', text.title)).toBeVisible({ timeout: 10_000 });
    await main.getByRole('button', text.save).tap();
    await expect(main.getByText(text.required)).toHaveCount(2);
    problems.push(...await problemsAtBothSizes(browser, 'new password', language, theme));

    await app.open('/faq');
    await app.open('/reset-password#over');
    await expect(main.getByRole('heading', text.over)).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'link over', language, theme));
    expect(problems.join('\n')).toBe('');
  });
}
