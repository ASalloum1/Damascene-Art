import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { apiAnswer, emailedLink, signIn } from './support/account.ts';
import { customerRequest } from './support/customer-api.ts';
import { signInWithGoogle } from './support/google.ts';
import { LOOKS, problemsAtBothSizes, saveLook } from './support/looks.ts';
import { toast, toasts, trouble } from './support/toast.ts';

// #392 (ADR 0057): what a customer who came with Google finds on «حسابي». The picture and the emails go
// through the real backend, with scripts/google-stand-in.js for Google. The stack seeds once per run, so
// only the first test signs this person up.
const EMAIL = 'maya_khoury@gmail.com';
const PASSWORD = 'First-password-392';
const LINK_REQUEST = '**/api/customers/profile/password-link';
const PICTURE_REQUEST = '**/api/customers/profile/photo/google';

const TEXT = {
  ar: { details: 'بياناتك', create: 'إنشاء كلمة مرور', again: 'إرسال رابط جديد', change: 'تغيير كلمة المرور', current: 'كلمة المرور الحالية', soon: 'ستصلك قريباً رسالة على' },
  en: { details: 'Your details', create: 'Create password', again: 'Send a new link', change: 'Change password', current: 'Current password', soon: 'A message will reach you soon at' },
};

/** The part of «حسابي» that holds the password (src/home/Password.tsx). */
const details = (screen: Screen, language: keyof typeof TEXT = 'ar') => screen.getByRole('main').getByRole('region', TEXT[language].details);
/** What is said once a link was sent. */
const linkSent = (screen: Screen, language: keyof typeof TEXT = 'ar') => details(screen, language).getByRole('status').filter({ hasText: TEXT[language].soon });

/** The width of the picture file that the header and «حسابي» show, or null where they show initials. */
function pictureWidths(browser: Browser) {
  return browser.evaluate(() => ['header .hr-account img.face', 'main .hm-photo img']
    .map((selector) => document.querySelector<HTMLImageElement>(selector)?.naturalWidth ?? null));
}

/** Shows the open customer as one who came with Google. `browser` must be on a page of the site. */
async function asGoogleCustomer(browser: Browser, changes: Record<string, unknown>) {
  const me = await apiAnswer<{ data: { user: Record<string, unknown> } }>(browser, '/api/customers/me');
  await browser.route('**/api/customers/me', (route) => route.fulfill({ json: { data: { user: { ...me.data.user, ...changes } } } }));
}

test('a customer who came with Google sees their picture and creates a password that works beside Google', { timeout: 90_000 }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const section = details(screen);
  await signInWithGoogle(app, screen, EMAIL);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  const id = (await customerRequest(browser, '/api/customers/me')).body.data.user.id;

  // The picture arrives while the page is open: 256 pixels, sharp in both places on any screen.
  await browser.evaluate(() => { document.documentElement.dataset.opened = 'once'; });
  await expect.poll(() => pictureWidths(browser), { timeout: 15_000 }).toEqual([256, 256]);
  expect(await browser.evaluate(() => document.documentElement.dataset.opened)).toBe('once');
  await expect(toasts(screen)).toHaveCount(0);

  // No password yet, so nothing asks for the current one.
  await expect(section.getByRole('button', TEXT.ar.change)).toHaveCount(0);
  await section.getByRole('button', TEXT.ar.create).tap();
  await expect(linkSent(screen)).toContainText(EMAIL, { timeout: 10_000 });
  await expect(section.getByRole('button', TEXT.ar.again)).toBeFocused();

  await app.open(await emailedLink('reset-password', EMAIL));
  await expect(main.getByRole('heading', 'كلمة مرور جديدة')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('كلمة المرور', { exact: true }).fill(PASSWORD);
  await main.getByLabel('تأكيد كلمة المرور').fill(PASSWORD);
  await main.getByRole('button', 'حفظ كلمة المرور').tap();

  // The session ended, and the new password opens the same account with the normal form.
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await signIn(screen, EMAIL, PASSWORD);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await section.getByRole('button', TEXT.ar.change).tap();
  await expect(section.getByLabel(TEXT.ar.current)).toBeVisible();
  await expect(section.getByRole('button', TEXT.ar.create)).toHaveCount(0);
  await expect.poll(() => pictureWidths(browser), { timeout: 10_000 }).toEqual([256, 256]);

  // Google still opens it.
  expect((await customerRequest(browser, '/api/customers/logout', 'POST')).status).toBe(204);
  await signInWithGoogle(app, screen, EMAIL);
  await expect(browser).toHaveURL('/account', { timeout: 10_000 });
  await expect(section.getByRole('button', TEXT.ar.change)).toBeVisible({ timeout: 10_000 });
  expect((await customerRequest(browser, '/api/customers/me')).body.data.user.id).toBe(id);
});

test('the link can be asked for again, and a request that sends nothing says why', { session: 'customer' }, async ({ app, browser, screen }) => {
  const section = details(screen);
  await app.open('/faq');
  await asGoogleCustomer(browser, { has_password: false });
  const limited = { status: 429, json: { error_code: 'rate_limited', message: 'Too many requests for an email. Try again later.' } };
  const sent = { status: 202, json: { message: 'Check your email to continue.' } };
  const answers = [limited, sent, sent, null];
  await browser.route(LINK_REQUEST, (route) => {
    const answer = answers.shift();
    return answer ? route.fulfill(answer) : route.abort();
  });
  await app.open('/account');

  await section.getByRole('button', TEXT.ar.create).tap();
  await expect(trouble(screen, 'طلبات كثيرة لرابط جديد. أعد المحاولة بعد ساعة.')).toBeVisible({ timeout: 10_000 });
  await expect(linkSent(screen)).toHaveCount(0);
  await section.getByRole('button', TEXT.ar.create).tap();
  await expect(linkSent(screen)).toContainText('customer1@example.com', { timeout: 10_000 });
  await section.getByRole('button', TEXT.ar.again).tap();
  await expect(toast(screen, 'سيصلك رابط جديد قريباً، والرابط السابق لم يعد يعمل.')).toBeVisible({ timeout: 10_000 });
  // The earlier link still works, so its message stays.
  await section.getByRole('button', TEXT.ar.again).tap();
  await expect(trouble(screen, 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(linkSent(screen)).toContainText('customer1@example.com');
});

test('a picture that does not come leaves the initials and disturbs nobody', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/faq');
  await asGoogleCustomer(browser, { google_picture_waiting: true });
  await browser.route(PICTURE_REQUEST, (route) => route.fulfill({ status: 503, json: { message: 'Unable to update your profile photo right now.' } }));
  const answered = browser.waitForResponse(PICTURE_REQUEST, { timeout: 15_000 });
  await app.open('/account');
  await answered;
  await expect(screen.getByRole('main').getByRole('button', 'إضافة صورة')).toBeVisible();
  expect(await pictureWidths(browser)).toEqual([null, null]);
  await expect(toasts(screen)).toHaveCount(0);
});

test('the section without a password reads well in both languages and themes', { session: 'customer', timeout: 120_000 }, async ({ app, browser, screen }) => {
  await app.open('/faq');
  await asGoogleCustomer(browser, { has_password: false, email: 'a.customer.with.quite.a.long.email.address@mail.example.com' });
  await browser.route(LINK_REQUEST, (route) => route.fulfill({ status: 202, json: { message: 'Check your email to continue.' } }));
  const problems: string[] = [];
  for (const [language, theme] of LOOKS) {
    const section = details(screen, language);
    await saveLook(browser, language, theme);
    await app.open('/account');
    await expect(section.getByRole('button', TEXT[language].create)).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'no password', language, theme, '/account'));
    await section.getByRole('button', TEXT[language].create).tap();
    await expect(linkSent(screen, language)).toBeVisible({ timeout: 10_000 });
    problems.push(...await problemsAtBothSizes(browser, 'link sent', language, theme, '/account'));
    if (language === 'ar') await browser.setViewport({ width: 1280, height: 900 });
    await linkSent(screen, language).scrollIntoView();
    await app.screenshot(`first-password-${language}-${theme}`);
  }
  expect(problems).toEqual([]);
});
