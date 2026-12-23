import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { capturedEmails, waitForEmail } from '../../tests/support/capturedEmails.mjs';
import { emailedLink, expectEmailSent, saveFirstAddress, scanLink, signInAs } from './support/account.ts';
import { addProductToCart, customerRequest } from './support/customer-api.ts';
import { goToGoogle, pickGoogleAccount, rememberedDays, signInWithGoogle } from './support/google.ts';
import { LOOKS, problemsAtBothSizes, saveLook } from './support/looks.ts';
import { toast } from './support/toast.ts';

// «الدخول عبر Google» (#390, ADR 0057) through the real routes, with scripts/google-stand-in.js for Google.
// Each new customer signs up in one test only, because the stack seeds once per run.
const PASSWORD_PAGE = 'أدخل كلمة مرور حسابك';
const CANCELLED = 'لم يكتمل الدخول عبر Google. أعد المحاولة، أو ادخل ببريدك وكلمة المرور.';

test('a visitor signs up with Google and completes an order after typing a phone and an address', { timeout: 90_000 }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const email = 'huda_haddad@gmail.com';
  await app.open('/register');
  await goToGoogle(screen);
  await pickGoogleAccount(screen, email);

  // Signed in at once: no form, no link to open, no email.
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await expect(header.getByRole('button', 'هدى قائمة الحساب')).toBeVisible();
  const card = main.getByRole('complementary', 'المعلومات الشخصية');
  await expect(card.getByText('هدى الحداد')).toBeVisible({ timeout: 10_000 });
  await expect(card.getByText(email)).toBeVisible();
  // Without «تذكرني», which the register page does not have.
  expect(await rememberedDays(browser)).toBe(null);

  await addProductToCart(browser, 'Wooden Box');
  await app.open('/checkout');
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('هدى', { timeout: 10_000 });
  await expect(main.getByLabel('اسم العائلة')).toHaveValue('الحداد');
  // Google gives neither of these, so the customer types them once, here.
  await saveFirstAddress(screen);
  const confirm = main.getByRole('button', 'تأكيد الطلب');
  await expect(confirm).toBeEnabled({ timeout: 10_000 });
  await expect(main.getByLabel('رقم الهاتف')).toHaveValue('');
  await confirm.tap();
  await expect(main.getByLabel('رقم الهاتف')).toHaveAttribute('aria-invalid', 'true');
  await main.getByLabel('رقم الهاتف').fill('0999000390');
  await confirm.tap();
  await expect(main.getByRole('heading', 'شكراً لك! تم تأكيد طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/^ORD-\d{8}-\d{4}$/)).toBeVisible();

  // The order's invoice is the only email so far: no welcome, no activation.
  await waitForEmail({ to: email, subject: 'فاتورة' });
  expect(capturedEmails().filter((sent) => sent.to.includes(email))).toHaveLength(1);
});

test('the customer comes back to the page they wanted, in their language and theme, and to the same account the next time', { timeout: 60_000 }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const email = 'omar_nasser@gmail.com';
  const me = async () => (await customerRequest(browser, '/api/customers/me')).body?.data?.user?.id;
  await app.open('/faq');
  await saveLook(browser, 'en', 'dark');
  await app.open('/addresses');
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await main.getByRole('checkbox', /Remember me/).check();
  await goToGoogle(screen, true);
  await pickGoogleAccount(screen, email);

  await expect(browser).toHaveURL('/addresses', { timeout: 10_000 });
  await expect(main.getByRole('heading', 'My addresses')).toBeVisible({ timeout: 10_000 });
  expect(await problemsAtBothSizes(browser, 'after Google', 'en', 'dark', '/addresses')).toEqual([]);
  expect(await rememberedDays(browser)).toBe(30);
  const first = await me();
  expect(typeof first).toBe('number');

  // The return page has nothing left to do for somebody who is in.
  await app.open('/login/google');
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await browser.setViewport({ width: 1280, height: 900 });
  await header.getByRole('button', /Account menu/).tap();
  await header.getByRole('button', 'Sign out').tap();
  await expect.poll(me).toBe(undefined);
  await app.open('/login');
  await goToGoogle(screen, true);
  await pickGoogleAccount(screen, email);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  expect(await me()).toBe(first);
});

test('a customer with an account opens it with Google and finds their orders', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/orders');
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await goToGoogle(screen);
  await pickGoogleAccount(screen, 'customer1@example.com');

  // Google vouches for the address: no password, no link, no second account.
  await expect(browser).toHaveURL('/orders', { timeout: 10_000 });
  await expect(main.getByRole('listitem').filter({ hasText: 'Mosaic Mirror' }).first()).toBeVisible({ timeout: 10_000 });
  // The name that the account had, and not the one at Google.
  await expect(screen.getByRole('banner').getByRole('button', 'Rama قائمة الحساب')).toBeVisible();
});

test('a customer whose email Google does not vouch for types the password once, and never again', { timeout: 60_000 }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const email = 'customer3@example.com';
  const password = main.getByLabel('كلمة المرور');
  const submit = main.getByRole('button', 'تسجيل الدخول', { exact: true });
  await app.open('/addresses');
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await goToGoogle(screen);
  await pickGoogleAccount(screen, email);

  await expect(main.getByRole('heading', PASSWORD_PAGE)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(email)).toBeVisible();
  await submit.tap();
  await expect(main.getByText('هذا الحقل مطلوب')).toBeVisible();
  await password.fill('not-the-password');
  await submit.tap();
  await expect(toast(screen, 'كلمة المرور غير صحيحة.')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/login/google');
  await password.fill('password123');
  await submit.tap();
  await expect(browser).toHaveURL('/addresses', { timeout: 10_000 });

  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('button', 'تسجيل الخروج').tap();
  await expect.poll(async () => (await customerRequest(browser, '/api/customers/me')).status).toBe(401);
  await signInWithGoogle(app, screen, email);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
});

test('a new customer whose email Google does not vouch for opens the emailed link once, then Google signs them in', { timeout: 90_000 }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const email = 'rana_haddad@example.com';
  await signInWithGoogle(app, screen, email);
  await expect(browser).toHaveURL('/check-email', { timeout: 10_000 });
  await expectEmailSent(screen, email);
  expect((await customerRequest(browser, '/api/customers/me')).status).toBe(401);

  // Before the link is opened, the button leads back to the same page and the first link still works.
  await signInWithGoogle(app, screen, email);
  await expect(browser).toHaveURL('/check-email', { timeout: 10_000 });
  await expectEmailSent(screen, email);
  const link = await emailedLink('activate', email);
  expect(capturedEmails().filter((sent) => sent.to.includes(email))).toHaveLength(1);
  await scanLink(link);
  await app.open(link);
  await expect(toast(screen, 'تم تفعيل حسابك، سجّل الدخول الآن.')).toBeVisible({ timeout: 10_000 });

  for (let press = 0; press < 2; press += 1) {
    await signInWithGoogle(app, screen, email);
    await expect(browser).toHaveURL('/account', { timeout: 10_000 });
    await header.getByRole('button', 'رنا قائمة الحساب').tap();
    await header.getByRole('button', 'تسجيل الخروج').tap();
    await expect.poll(async () => (await customerRequest(browser, '/api/customers/me')).status).toBe(401);
  }
});

test('a customer who cancels at Google is told so on the sign-in page and still reaches the page they wanted', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/orders');
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await goToGoogle(screen);
  await screen.getByRole('link', 'إلغاء').tap();

  await expect(toast(screen, CANCELLED)).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/login');
  await expect(main.getByRole('button', 'الدخول عبر Google')).toBeEnabled();
  await signInAs(screen, 'customer');
  await expect(browser).toHaveURL('/orders', { timeout: 10_000 });
});

test('Google without an answer and an unverified address each end on the sign-in page with the reason', { timeout: 90_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // Google takes longer than the site waits. Meanwhile the page says what it does, and its address no longer has the code.
  await signInWithGoogle(app, screen, 'slow_answer@gmail.com');
  await expect(main.getByRole('heading', 'جارٍ الدخول عبر Google…')).toBeVisible({ timeout: 10_000 });
  expect(new URL(await browser.url()).pathname + new URL(await browser.url()).search).toBe('/login/google');
  await expect(toast(screen, 'لم يصلنا تأكيد من Google.')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/login');

  for (const [email, reason] of [
    ['broken_answer@gmail.com', 'لم يصلنا تأكيد من Google. أعد المحاولة بعد قليل، أو ادخل ببريدك وكلمة المرور.'],
    ['unverified@example.com', 'بريدك غير مؤكّد في حساب Google. أكّده هناك ثم أعد المحاولة.'],
  ]) {
    await signInWithGoogle(app, screen, email);
    await expect(toast(screen, reason)).toBeVisible({ timeout: 10_000 });
    await expect(browser).toHaveURL('/login');
  }
  expect((await customerRequest(browser, '/api/customers/me')).status).toBe(401);
});

test('a manager who picks Google is led to the staff sign-in page', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await signInWithGoogle(app, screen, 'manager1@example.com');
  await expect(main.getByRole('heading', 'هذا الحساب مخصّص لمدخل المدراء')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'العودة إلى تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/login');

  await signInWithGoogle(app, screen, 'manager1@example.com');
  await main.getByRole('link', 'دخول المدراء').tap();
  await expect(browser).toHaveURL('/staff/login', { timeout: 10_000 });
});

test('a visitor at another address of the site is led to its own address, where Google works', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/faq');
  const own = new URL(await browser.url());
  await app.open(`http://localhost:${own.port}/login`);
  await main.getByRole('button', 'الدخول عبر Google').tap();
  const notice = main.getByRole('alert');
  await expect(notice).toContainText('يعمل الدخول عبر Google من عنوان الموقع الأصلي فقط.', { timeout: 10_000 });
  await notice.getByRole('link', 'افتح الصفحة من هناك').tap();
  await expect(browser).toHaveURL(`${own.origin}/login`, { timeout: 10_000 });
  await goToGoogle(screen);
});

test('without Google the two pages offer the form alone', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/sign-in-options', (route) => route.fulfill({ json: { data: { google: false } } }));
  for (const [path, submit] of [['/login', 'تسجيل الدخول'], ['/register', 'إنشاء الحساب']]) {
    const answered = browser.waitForResponse('**/api/customers/sign-in-options');
    await app.open(path);
    await answered;
    await expect(main.getByRole('button', submit)).toBeVisible({ timeout: 10_000 });
    await expect(main.getByRole('button', 'الدخول عبر Google')).toHaveCount(0);
    await expect(main.getByText('أو', { exact: true })).toHaveCount(0);
  }
});

test('a press that does not reach Google says why and can be repeated', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const answers = [{ status: 429, json: { message: 'Too Many Attempts.' } }, { status: 500, json: { message: 'Server Error' } }, { status: 404, json: { code: 'google_sign_in_off' } }];
  await browser.route('**/api/customers/google/start', (route) => {
    const answer = answers.shift();
    return answer ? route.fulfill(answer) : route.abort();
  });
  await app.open('/login');
  for (const reason of [
    'محاولات كثيرة متتالية، انتظر قليلاً ثم أعد المحاولة.',
    'تعذّر الدخول عبر Google، حاول مرة أخرى.',
    'الدخول عبر Google غير متاح الآن. ادخل ببريدك وكلمة المرور.',
    'تعذّر الاتصال بالخادم، حاول مرة أخرى.',
  ]) {
    await main.getByRole('button', 'الدخول عبر Google').tap();
    await expect(toast(screen, reason)).toBeVisible({ timeout: 10_000 });
  }

  // Without internet a site on the same computer still answers, and Google's page could not open.
  await browser.unroute('**/api/customers/google/start');
  await browser.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: false }));
  await main.getByRole('button', 'الدخول عبر Google').tap();
  await expect(toast(screen, 'لم يصلنا تأكيد من Google. أعد المحاولة بعد قليل، أو ادخل ببريدك وكلمة المرور.')).toBeVisible();
  await expect(browser).toHaveURL('/login');
});

test('the return page gives the reason when the account does not open', { session: 'customer' }, async ({ app, browser, screen }) => {
  // The first tab signed in to another account while this one was at Google.
  await browser.route('**/api/customers/google/verify', (route) => route.fulfill({ json: { data: { status: 'verified' } } }));
  await browser.route('**/api/customers/google/login', (route) => route.fulfill({ status: 409, json: { code: 'already_authenticated' } }));
  await app.open('/login/google?state=a-state&code=a-code');
  await expect(toast(screen, 'أنت الآن داخل بحساب آخر، فسجّل الخروج منه أولاً.')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/account');

  await browser.route('**/api/customers/google/verify', (route) => route.fulfill({ status: 429, json: { message: 'Too Many Attempts.' } }));
  await app.open('/login/google?state=a-state&code=a-code');
  await expect(toast(screen, 'محاولات كثيرة متتالية، انتظر قليلاً ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
});

test('the password can be sent again after a failure, and the page leaves when its time is over', { timeout: 60_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const password = main.getByLabel('كلمة المرور');
  const submit = main.getByRole('button', 'تسجيل الدخول', { exact: true });
  const sent: unknown[] = [];
  const answers = [
    { status: 409, json: { code: 'password_needed', email: 'rana@example.com' } },
    { status: 429, json: { message: 'Too Many Attempts.' } },
    { status: 500, json: { message: 'Server Error' } },
    { status: 410, json: { code: 'google_sign_in_expired' } },
  ];
  await browser.route('**/api/customers/google/verify', (route) => route.fulfill({ json: { data: { status: 'verified' } } }));
  await browser.route('**/api/customers/google/login', (route) => {
    sent.push(JSON.parse(route.request.postData ?? 'null'));
    return route.fulfill(answers.shift()!);
  });
  await app.open('/login/google?state=a-state&code=a-code');
  await password.fill('a-password');
  for (const reason of ['محاولات كثيرة متتالية، انتظر قليلاً ثم أعد المحاولة.', 'تعذّر الدخول عبر Google، حاول مرة أخرى.']) {
    await submit.tap();
    await expect(toast(screen, reason)).toBeVisible({ timeout: 10_000 });
    // The keyboard stays where it was: the button was disabled while the request ran.
    await expect(submit).toBeFocused();
  }
  await submit.tap();
  await expect(toast(screen, 'انتهت مهلة الدخول عبر Google، أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/login');
  expect(sent).toEqual([{ state: 'a-state' }, ...Array(3).fill({ state: 'a-state', password: 'a-password' })]);
});

// GoogleAccountTakenBackTest.php says when the server asks this.
test('the password page of a linked account with another address names no address', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/google/verify', (route) => route.fulfill({ json: { data: { status: 'verified' } } }));
  await browser.route('**/api/customers/google/login', (route) => route.fulfill({ status: 409, json: { code: 'password_needed', email: null } }));
  await app.open('/faq');
  for (const [language, line] of [['ar', 'حساب Google الذي اخترته مربوط بحساب لدينا.'], ['en', 'The Google account you chose is linked to an account with us.']] as const) {
    await saveLook(browser, language, 'light');
    await app.open('/login/google?state=a-state&code=a-code');
    await expect(main.getByRole('status')).toContainText(line, { timeout: 10_000 });
    await expect(main.getByText(/@|null|لدينا حساب بالبريد|We have an account with/)).toHaveCount(0);
    // A password manager would keep the password under the wrong address.
    await expect(browser.locator('input[name="username"]')).toHaveCount(0);
  }
});

test('the password page reads well in both languages and themes and leads to a forgotten password', { timeout: 120_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const email = 'a_customer_with_quite_a_long_address.of-the-family@mail.example.com';
  await browser.route('**/api/customers/google/verify', (route) => route.fulfill({ json: { data: { status: 'verified' } } }));
  await browser.route('**/api/customers/google/login', (route) => route.fulfill({ status: 409, json: { code: 'password_needed', email } }));
  await app.open('/faq');
  const problems: string[] = [];
  for (const [language, theme] of LOOKS) {
    const english = language === 'en';
    await saveLook(browser, language, theme);
    await app.open('/login/google?state=a-state&code=a-code');
    await expect(main.getByRole('heading', english ? 'Enter your account’s password' : PASSWORD_PAGE)).toBeVisible({ timeout: 10_000 });
    await main.getByRole('button', english ? 'Sign in' : 'تسجيل الدخول', { exact: true }).tap();
    await expect(main.getByText(english ? 'This field is required' : 'هذا الحقل مطلوب')).toBeVisible();
    problems.push(...await problemsAtBothSizes(browser, 'password page', language, theme, '/login/google'));
    await app.screenshot(`google-password-${language}-${theme}`);
  }
  expect(problems).toEqual([]);
  await main.getByRole('button', 'Forgot your password?').tap();
  await expect(browser).toHaveURL('/forgot-password');
});

test('the staff notice and the wrong-address line read well in both languages and themes', { timeout: 120_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/google/verify', (route) => route.fulfill({ json: { data: { status: 'verified' } } }));
  await browser.route('**/api/customers/google/login', (route) => route.fulfill({ status: 403, json: { code: 'wrong_portal', login_url: '/staff/login' } }));
  await browser.route('**/api/customers/google/start', (route) => route.fulfill({ status: 409, json: { code: 'wrong_address', url: 'http://127.0.0.1/login' } }));
  await app.open('/faq');
  const problems: string[] = [];
  for (const [language, theme] of LOOKS) {
    const english = language === 'en';
    await saveLook(browser, language, theme);
    await app.open('/login/google?state=a-state&code=a-code');
    await expect(main.getByRole('heading', english ? 'This account belongs to the staff portal' : 'هذا الحساب مخصّص لمدخل المدراء')).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'staff notice', language, theme, '/login/google'));
    await app.screenshot(`google-staff-${language}-${theme}`);

    await app.open('/login');
    await main.getByRole('button', english ? 'Continue with Google' : 'الدخول عبر Google').tap();
    await expect(main.getByRole('link', english ? 'Open this page there' : 'افتح الصفحة من هناك')).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'wrong address', language, theme, '/login'));
    await app.screenshot(`google-wrong-address-${language}-${theme}`);
  }
  expect(problems).toEqual([]);
});
