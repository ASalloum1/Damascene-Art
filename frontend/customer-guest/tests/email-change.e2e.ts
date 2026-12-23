import { test, type Browser } from '@e2e-dev/web';
import type { App, Screen } from 'e2e';
import { credentials, expect } from 'e2e';
import { capturedEmails } from '../../tests/support/capturedEmails.mjs';
import { apiAnswer, emailedLink, scanLink, signIn, signUp } from './support/account.ts';
import { LOOKS, problemsAtBothSizes, saveLook } from './support/looks.ts';
import { toast } from './support/toast.ts';

// #385: a new email waits until the link sent to it is opened; the current one signs in until then.
// The tests that really change an email use an account of their own: the seeded customer signs the
// other files in. The stack keeps its limiter between runs, so each run has its own addresses.
const PASSWORD = 'EmailChange-385';
const PROFILE = '/api/customers/profile';
const run = Date.now();
const SAVED_WAITING = 'تم حفظ معلوماتك الشخصية. بريدك الجديد بانتظار التأكيد.';
const CONFIRMED = 'تم تأكيد بريدك الجديد. استخدمه لتسجيل الدخول من الآن.';
const RESENT = 'وصلنا طلبك. إن لم يصلك رابط جديد، فجرّب عنواناً آخر.';

/** Opening the page also takes away the Toast of the step before. */
async function openAndSignIn(app: App, screen: Screen, email: string) {
  await app.open('/login');
  await signIn(screen, email, PASSWORD);
}

async function signOut(screen: Screen) {
  const main = screen.getByRole('main');
  await main.getByRole('button', 'تسجيل الخروج').tap();
  await expect(main.getByRole('heading', 'حسابي')).toHaveCount(0, { timeout: 10_000 });
}

/** A new customer, active and signed in, on the account page. */
async function newCustomer(app: App, browser: Browser, screen: Screen, email: string) {
  await signUp(app, screen, email, PASSWORD);
  await app.open(await emailedLink('activate', email));
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await openAndSignIn(app, screen, email);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await expect(details(screen).getByText(email)).toBeVisible({ timeout: 10_000 });
}

const details = (screen: Screen) => screen.getByRole('main').getByRole('region', 'المعلومات الشخصية');

async function saveEmail(screen: Screen, email: string, firstName?: string) {
  const profile = details(screen);
  await profile.getByRole('button', 'تعديل').tap();
  if (firstName) await profile.getByLabel('الاسم الأول').fill(firstName);
  await profile.getByLabel('البريد الإلكتروني').fill(email);
  await profile.getByRole('button', 'حفظ التغييرات').tap();
  await expect(profile.getByText(SAVED_WAITING)).toBeVisible({ timeout: 10_000 });
}

test('a customer changes the email, signs in with the old one until the link is opened, then with the new one', { timeout: 120_000 }, async ({ app, browser, screen }) => {
  const oldEmail = `email.change.old.${run}@example.com`;
  const newEmail = `email.change.new.${run}@example.com`;
  const main = screen.getByRole('main');
  const profile = details(screen);
  await newCustomer(app, browser, screen, oldEmail);

  await saveEmail(screen, newEmail, 'Hala');
  await expect(screen.getByRole('banner').getByRole('button', /Hala.*قائمة الحساب/)).toBeVisible({ timeout: 10_000 });
  await expect(profile.getByText(oldEmail)).toBeVisible();
  await expect(profile.getByText(newEmail)).toBeVisible();
  await expect(profile.getByText('بانتظار التأكيد', { exact: true })).toBeVisible();

  const link = await emailedLink('confirm-email', newEmail);
  await scanLink(link);
  await signOut(screen);
  await openAndSignIn(app, screen, oldEmail);
  await expect(profile.getByText('بانتظار التأكيد', { exact: true })).toBeVisible({ timeout: 10_000 });
  await signOut(screen);

  await app.open(link);
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await expect(toast(screen, CONFIRMED)).toBeVisible();
  await openAndSignIn(app, screen, oldEmail);
  await expect(toast(screen, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.')).toBeVisible({ timeout: 10_000 });
  await openAndSignIn(app, screen, newEmail);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await expect(profile.getByText(newEmail)).toBeVisible({ timeout: 10_000 });
  await expect(profile.getByText('بانتظار التأكيد', { exact: true })).toHaveCount(0);
  await expect(main.getByText(oldEmail)).toHaveCount(0);

  await app.open('/about');
  await app.open(link);
  await expect(main.getByRole('heading', 'بريدك مؤكّد')).toBeVisible({ timeout: 10_000 });
});

test('a waiting email looks the same for every address, and can be sent again, replaced and cancelled', { timeout: 120_000 }, async ({ app, browser, screen }) => {
  const email = `email.wait.${run}@example.com`;
  const newEmail = `email.wait.new.${run}@example.com`;
  const taken = credentials.user('customer').username;
  const main = screen.getByRole('main');
  const profile = details(screen);
  const waiting = profile.getByText('بانتظار التأكيد', { exact: true });
  await newCustomer(app, browser, screen, email);

  await saveEmail(screen, taken);
  await expect(profile.getByText(taken)).toBeVisible();
  await expect(waiting).toBeVisible();
  await expect(screen.getByRole('alert')).toHaveCount(0);

  await saveEmail(screen, newEmail);
  await expect(profile.getByText(taken)).toHaveCount(0);
  const first = await emailedLink('confirm-email', newEmail);
  expect(capturedEmails().filter((sent) => sent.to.includes(taken) && sent.links.some((link) => link.includes('/confirm-email#')))).toEqual([]);

  // Another field saved alone leaves the waiting email as it is and sends nothing.
  await profile.getByRole('button', 'تعديل').tap();
  await expect(profile.getByLabel('البريد الإلكتروني')).toHaveValue(email);
  await profile.getByLabel('الهاتف').fill('0999000386');
  await profile.getByRole('button', 'حفظ التغييرات').tap();
  await expect(profile.getByText('تم حفظ معلوماتك الشخصية.', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(waiting).toBeVisible();

  await profile.getByRole('button', 'إرسال رابط جديد').tap();
  await expect(toast(screen, RESENT)).toBeVisible({ timeout: 10_000 });
  const second = await emailedLink('confirm-email', newEmail, 2);
  expect(capturedEmails().filter((sent) => sent.to.includes(newEmail))).toHaveLength(2);

  await app.open(first);
  await expect(main.getByRole('heading', 'هذا الرابط لا يعمل')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'فتح حسابي').tap();
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await profile.getByRole('button', 'إلغاء التغيير').tap();
  await expect(toast(screen, 'أُلغي تغيير البريد، وبقي بريدك كما هو.')).toBeVisible({ timeout: 10_000 });
  await expect(waiting).toHaveCount(0);
  await expect(profile.getByRole('button', 'تعديل')).toBeFocused();
  await app.open(second);
  await expect(main.getByRole('heading', 'هذا الرابط لا يعمل')).toBeVisible({ timeout: 10_000 });

  // Confirmed in another tab: the open account page shows it and keeps a draft.
  await app.open('/account');
  await saveEmail(screen, newEmail);
  const third = await emailedLink('confirm-email', newEmail, 3);
  await profile.getByRole('button', 'تعديل').tap();
  await profile.getByLabel('الاسم الأول').fill('Draft');
  await browser.evaluate((address: string) => { window.open(address); }, third);
  await expect(profile.getByLabel('البريد الإلكتروني')).toHaveValue(newEmail, { timeout: 15_000 });
  await expect(profile.getByLabel('الاسم الأول')).toHaveValue('Draft');
  await expect(main.getByRole('complementary', 'المعلومات الشخصية').getByText(newEmail)).toBeVisible();
});

test('a link that confirms nothing says why and offers the way on', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const refusals = [
    [410, 'link_expired', 'انتهت صلاحية الرابط', 'فتح حسابي'],
    [410, 'link_invalid', 'هذا الرابط لا يعمل', 'فتح حسابي'],
    [409, 'email_taken', 'هذا البريد مستخدم في حساب آخر', 'فتح حسابي'],
    [409, 'other_account', 'هذا الرابط يخص حساباً آخر', 'تسجيل الخروج'],
  ] as const;
  let answer: { status: number; json: object };
  let requests = 0;
  await browser.route('**/api/customers/email-confirmation', (route) => {
    requests += 1;
    return route.fulfill(answer);
  });
  for (const [status, code, heading, action] of refusals) {
    answer = { status, json: { message: 'An English server message.', code } };
    requests = 0;
    await app.open('/faq');
    await app.open(`/confirm-email#${code}`);
    await expect(main.getByRole('heading', heading)).toBeVisible({ timeout: 10_000 });
    await expect(main.getByRole('button', action)).toBeVisible();
    await expect(main).not.toContainText('English server message');
    // One link, one request: a second would answer for a link the first has used.
    expect(requests).toBe(1);
  }

  answer = { status: 500, json: { message: 'Unable to confirm the email right now.' } };
  requests = 0;
  await app.open('/faq');
  await app.open('/confirm-email#token');
  const failed = main.getByRole('heading', 'تعذّر تأكيد البريد');
  await expect(failed).toBeVisible({ timeout: 10_000 });
  // The pressed button is gone while the page tries again, so the keyboard goes on from the heading.
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(failed).toBeFocused();
  await expect(main.getByRole('button', 'إعادة المحاولة')).toBeVisible({ timeout: 10_000 });
  expect(requests).toBe(2);
  answer = { status: 200, json: { data: { status: 'confirmed' } } };
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await expect(toast(screen, CONFIRMED)).toBeVisible();
});

test('the form sends the email only when it changed, and too many changes say so and keep the draft', { session: 'customer' }, async ({ app, browser, screen }) => {
  const sentEmails: unknown[] = [];
  await browser.route('**/api/customers/profile', (route) => {
    if (route.request.method !== 'PUT') return route.fallback();
    sentEmails.push(JSON.parse(route.request.postData ?? '{}').email);
    return route.fulfill({ status: 429, json: { error_code: 'rate_limited', message: 'Too many requests. Try again later.' } });
  });
  await app.open('/account');
  const profile = details(screen);
  const save = profile.getByRole('button', 'حفظ التغييرات');
  await profile.getByRole('button', 'تعديل').tap();
  await profile.getByLabel('الاسم الأول').fill('Rima');
  await save.tap();
  await expect(toast(screen, 'محاولات كثيرة متتالية')).toBeVisible({ timeout: 10_000 });
  // A page left open can show an email that was replaced elsewhere: saving a name must not bring it back.
  expect(sentEmails).toEqual([undefined]);

  const email = profile.getByLabel('البريد الإلكتروني');
  await email.fill('another@example.com');
  await save.tap();
  await expect(toast(screen, 'طلبات كثيرة لتغيير البريد، أعد المحاولة بعد ساعة.')).toBeVisible({ timeout: 10_000 });
  await expect(email).toHaveValue('another@example.com');
  expect(sentEmails).toEqual([undefined, 'another@example.com']);
});

test('the keyboard goes on from the pressed button of a waiting email, or from Edit once none waits', { session: 'customer' }, async ({ app, browser, screen }) => {
  const waitingFor = (email: string | null) => ({ status: 200, email });
  // The server's answers, in the order of the presses below.
  const answers = [waitingFor('new@example.com'), { status: 500 }, { status: 500 }, waitingFor(null)];
  await app.open('/faq');
  const page = await apiAnswer<{ data: { profile: object } }>(browser, PROFILE);
  const answerWith = (email: string | null) => ({ data: { ...page.data, profile: { ...page.data.profile, pending_email: email } } });
  await browser.route(`**${PROFILE}`, (route) => {
    if (route.request.method === 'GET') return route.fulfill({ status: 200, json: answerWith('new@example.com') });
    const answer = answers.shift()!;
    return route.fulfill({ status: answer.status, json: 'email' in answer ? answerWith(answer.email) : { message: 'Unable to update profile right now.' } });
  });
  await browser.route('**/api/customers/profile/pending-email', (route) => route.fulfill({ status: answers.shift()!.status, json: { message: 'Unable to update profile right now.' } }));
  await app.open('/account');
  const profile = details(screen);
  const resend = profile.getByRole('button', 'إرسال رابط جديد');
  const cancel = profile.getByRole('button', 'إلغاء التغيير');
  const press = async (button: typeof resend) => {
    await button.focus();
    await browser.keyboard.press('Enter');
  };

  await expect(resend).toBeVisible({ timeout: 10_000 });
  await press(resend);
  await expect(toast(screen, RESENT)).toBeVisible({ timeout: 10_000 });
  await expect(resend).toBeFocused();
  await press(resend);
  await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
  await expect(resend).toBeFocused();
  await press(cancel);
  await expect.poll(() => answers.length).toBe(1);
  // Until the page has the answer, both buttons are disabled and the next press would go nowhere.
  await expect(cancel).toBeEnabled();
  await expect(cancel).toBeFocused();
  // The email was confirmed in another tab meanwhile.
  await press(resend);
  await expect(resend).toHaveCount(0, { timeout: 10_000 });
  await expect(profile.getByRole('button', 'تعديل')).toBeFocused();
});

// languages-themes.e2e.ts opens /account and /confirm-email as they are. These states need an answer first.
const TEXT = {
  ar: { waiting: 'بانتظار التأكيد', edit: 'تعديل', hint: /بانتظار تأكيد/, taken: 'هذا البريد مستخدم في حساب آخر', other: 'هذا الرابط يخص حساباً آخر' },
  en: { waiting: 'Waiting for confirmation', edit: 'Edit', hint: /Waiting for you to confirm/, taken: 'Another account uses this email', other: 'This link belongs to another account' },
};
const LONG_EMAIL = `${'a.very.long.address.of.a.customer'.repeat(2)}@a-long-company-name.example.com`;

for (const [language, theme] of LOOKS) {
  test(`a waiting email and its link's page read well in ${language} and ${theme}`, { session: 'customer', timeout: 90_000 }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const text = TEXT[language];
    const problems: string[] = [];
    const look = async (where: string) => problems.push(...await problemsAtBothSizes(browser, where, language, theme));
    const refusals = ['email_taken', 'other_account'];
    await browser.route('**/api/customers/email-confirmation', (route) => route.fulfill({ status: 409, json: { code: refusals.shift() } }));
    await app.open('/faq');
    await saveLook(browser, language, theme);
    const page = await apiAnswer<{ data: { profile: object } }>(browser, PROFILE);
    Object.assign(page.data.profile, { pending_email: LONG_EMAIL });
    await browser.route(`**${PROFILE}`, (route) => route.fulfill({ status: 200, json: page }));

    await app.open('/account');
    await expect(main.getByText(text.waiting, { exact: true })).toBeVisible({ timeout: 10_000 });
    await look('waiting email');
    await main.getByRole('button', text.edit).tap();
    await expect(main.getByText(text.hint)).toBeVisible();
    await look('waiting email in the form');

    await app.open('/confirm-email#taken');
    await expect(main.getByRole('heading', text.taken)).toBeVisible({ timeout: 10_000 });
    await look('taken email');
    await app.open('/faq');
    await app.open('/confirm-email#other');
    await expect(main.getByRole('heading', text.other)).toBeVisible({ timeout: 10_000 });
    await look('link of another account');
    expect(problems.join('\n')).toBe('');
  });
}
