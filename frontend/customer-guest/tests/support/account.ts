import type { Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { waitForEmail } from '../../../tests/support/capturedEmails.mjs';

/** The first step of the open Arabic sign-up page: who the customer is. The second one asks for the password. */
export async function fillSignUpDetails(screen: Screen, email: string, { first = 'Huda', last = 'Haddad', phone = '0999000379' } = {}) {
  const main = screen.getByRole('main');
  await main.getByLabel('الاسم الأول').fill(first);
  await main.getByLabel('اسم العائلة').fill(last);
  await main.getByLabel('البريد الإلكتروني').fill(email);
  await main.getByLabel('رقم الهاتف').fill(phone);
  await main.getByRole('button', 'التالي: كلمة المرور').tap();
  await expect(main.getByRole('heading', 'اختر كلمة المرور')).toBeVisible();
}

/** Signs up a new customer in Arabic. The account then waits for the link that it was sent. */
export async function signUp(app: App, screen: Screen, email: string, password: string) {
  const main = screen.getByRole('main');
  await app.open('/register');
  await fillSignUpDetails(screen, email);
  await main.getByLabel('كلمة المرور', { exact: true }).fill(password);
  await main.getByLabel('تأكيد كلمة المرور').fill(password);
  await main.getByRole('button', 'إنشاء الحساب').tap();
  await expectEmailSent(screen, email);
}

/** The page that says an email was sent, after sign-up or a forgotten password. */
export async function expectEmailSent(screen: Screen, email: string) {
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'افتح بريدك الإلكتروني')).toBeVisible({ timeout: 10_000 });
  await expect(main).toContainText(email);
  // An outage of the mail service can hold the message for hours, so the page gives no time.
  await expect(main).not.toContainText('دقائق');
}

/** Signs in on the sign-in page, which must be open in Arabic. */
export async function signIn(screen: Screen, email: string, password: string) {
  const main = screen.getByRole('main');
  await main.getByLabel('البريد الإلكتروني').fill(email);
  await main.getByLabel('كلمة المرور').fill(password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
}

/** Opens a page of the customer's own as a visitor. It says why it asks for signing in, and its link leads there and back. */
export async function askToSignIn(app: App, screen: Screen, page: string, english = false) {
  const main = screen.getByRole('main'), name = english ? 'Sign in' : 'تسجيل الدخول';
  await app.open(page);
  await main.getByRole('link', name).tap();
  await expect(main.getByRole('heading', name, { level: 1 })).toBeVisible();
}

/** Signs in a seeded customer by the name e2e.config.ts gives them. */
export function signInAs(screen: Screen, name: string) {
  const { username, password } = credentials.user(name);
  return signIn(screen, username, password);
}

const LINKS = {
  activate: 'فعّل حسابك',
  'reset-password': 'اختر كلمة مرور جديدة',
  'confirm-email': 'أكّد بريدك الجديد',
};

/** The link to one of the pages behind an emailed link, from the latest of `count` such emails. */
export async function emailedLink(page: keyof typeof LINKS, email: string, count = 1): Promise<string> {
  const { links } = await waitForEmail({ to: email, subject: LINKS[page], count });
  return links.find((link: string) => link.includes(`/${page}#`))!;
}

/**
 * What the API answers the signed-in customer, for a stand-in that repeats it with a change. Read it before
 * browser.route(): a handler that still waits for the real answer when its route is removed fails the test.
 */
export async function apiAnswer<T>(browser: Browser, path: string) {
  return await browser.evaluate(async (url: string) => {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response.json();
  }, path) as T;
}

/** An email scanner that only loads the address uses nothing up. */
export async function scanLink(link: string) {
  expect((await fetch(link)).status).toBe(200);
}
