import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { App, Screen } from 'e2e';
import { fillSignUpDetails } from './support/account.ts';
import { saveLook } from './support/looks.ts';

// Owner, 2026-12-23: every password field has an eye that shows what was typed, a typed email, phone or
// password starts on the left in Arabic too, and a free-text field on the side of its language (ADR 0039).
type Page = { path: string; passwords: string[]; others: string[]; stand?: (browser: Browser) => Promise<unknown>; open?: (screen: Screen, language: Language) => Promise<unknown> };
type Language = 'ar' | 'en';

// The eye keeps its name; whether it is pressed says what it shows now.
const EYE = { ar: 'أظهر كلمة المرور', en: 'Show the password' };
const VISITOR_PAGES: Page[] = [
  { path: '/login', passwords: ['password'], others: ['email'] },
  { path: '/register', passwords: [], others: ['email', 'phone'] },
  { path: '/register', passwords: ['password', 'password_confirmation'], others: [], open: async (screen, language) => {
    if (language === 'ar') return fillSignUpDetails(screen, 'huda@example.com');
    const main = screen.getByRole('main');
    for (const [label, text] of [['First name', 'Huda'], ['Last name', 'Haddad'], ['Email address', 'huda@example.com'], ['Phone number', '0999000379']]) await main.getByLabel(label).fill(text);
    await main.getByRole('button', 'Next: Password').tap();
  } },
  { path: '/forgot-password', passwords: [], others: ['email'] },
  { path: '/reset-password#a-token', passwords: ['password', 'password_confirmation'], others: [],
    stand: (browser) => browser.route('**/api/customers/password-reset/check', (route) => route.fulfill({ json: { data: { valid: true } } })) },
  { path: '/login/google?state=a-state&code=a-code', passwords: ['password'], others: [], stand: async (browser) => {
    await browser.route('**/api/customers/google/verify', (route) => route.fulfill({ json: { data: { status: 'verified' } } }));
    await browser.route('**/api/customers/google/login', (route) => route.fulfill({ status: 409, json: { code: 'password_needed', email: 'rana@example.com' } }));
  } },
];
const ACCOUNT: Page = { path: '/account', passwords: ['current_password', 'password', 'password_confirmation'], others: [],
  open: (screen, language) => screen.getByRole('main').getByRole('button', language === 'ar' ? 'تغيير كلمة المرور' : 'Change password').tap() };

/** Of each named field: its type, the side its text starts on, and the side its eye stands on. */
function look(browser: Browser, names: string[]) {
  return browser.evaluate((wanted: string[]) => wanted.map((name) => {
    const input = document.querySelector<HTMLInputElement>(`main input[name="${name}"]`)!;
    const { direction, textAlign } = getComputedStyle(input);
    const start = textAlign === 'start' ? (direction === 'rtl' ? 'right' : 'left') : textAlign;
    const eye = input.parentElement!.querySelector('button')?.getBoundingClientRect();
    const box = input.getBoundingClientRect();
    const side = !eye ? 'none' : box.right - eye.right < 8 && eye.right <= box.right && eye.left > box.left + box.width / 2 ? 'right' : 'left';
    return `${name}: ${input.type}, text ${start}, eye ${side}`;
  }), names);
}

async function checkPage({ app, browser, screen }: { app: App; browser: Browser; screen: Screen }, page: Page, language: Language) {
  await page.stand?.(browser);
  await app.open('/faq');
  await saveLook(browser, language, 'light');
  await app.open(page.path);
  await page.open?.(screen, language);
  const [first, ...rest] = page.passwords;
  await expect(browser.locator(`main input[name="${first ?? page.others[0]}"]`)).toBeVisible({ timeout: 10_000 });

  for (const name of page.others) expect(await look(browser, [name])).toEqual([`${name}: ${name === 'phone' ? 'tel' : 'email'}, text left, eye none`]);
  const hidden = page.passwords.map((name) => `${name}: password, text left, eye right`);
  expect(await look(browser, page.passwords)).toEqual(hidden);
  if (!first) return;

  // By mouse: this field alone opens, the writer stays in it, and nothing is sent.
  // A form that was sent would name its empty fields, or say what went wrong. e2e reads nothing from a hidden password field itself.
  const alerts = browser.locator('main :is(.field-error, [role="alert"])').filter({ hasText: /\S/ });
  const field = browser.locator(`main input[name="${first}"]`);
  await field.fill('Shown-389');
  const eye = screen.getByRole('main').getByRole('button', EYE[language]).first();
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  await eye.tap();
  await expect(eye).toHaveAttribute('aria-pressed', 'true');
  expect(await look(browser, page.passwords)).toEqual([`${first}: text, text left, eye right`, ...rest.map((name) => `${name}: password, text left, eye right`)]);
  await expect(field).toHaveValue('Shown-389');
  await expect(field).toBeFocused();
  await expect(alerts).toHaveCount(0);
  // By keyboard: the eye is the next stop after its field, and Enter hides the password without sending the form.
  await browser.keyboard.press('Tab');
  await expect(eye).toBeFocused();
  await browser.keyboard.press('Enter');
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  expect(await look(browser, page.passwords)).toEqual(hidden);
  await expect(alerts).toHaveCount(0);
}

for (const language of ['ar', 'en'] as const) {
  test(`the eye and the side of every email, phone and password field for a visitor (${language})`, { timeout: 90_000 }, async (fixtures) => {
    for (const page of VISITOR_PAGES) await checkPage(fixtures, page, language);
  });

  test(`the eye and the side of the password fields on the account page (${language})`, { session: 'customer' }, (fixtures) => checkPage(fixtures, ACCOUNT, language));
}

test('a free-text field starts on the side of what is typed, and an empty one on the side of the page', { session: 'customer', timeout: 60_000 }, async ({ app, browser, screen }) => {
  for (const [language, empty] of [['ar', 'rtl'], ['en', 'ltr']] as const) {
    await app.open('/faq');
    await saveLook(browser, language, 'light');
    for (const [path, selector] of [['/account', 'input[name="first_name"]'], ['/contact', 'textarea']]) {
      await app.open(path);
      if (path === '/account') await screen.getByRole('main').getByRole('button', language === 'ar' ? 'تعديل الاسم' : 'Edit your name').tap();
      const field = browser.locator(`main ${selector}`).first();
      await expect(field).toBeVisible({ timeout: 10_000 });
      for (const [text, side] of [['', empty], ['أحمد', 'rtl'], ['Ahmad', 'ltr'], ['', empty]]) {
        await field.fill(text);
        const direction = await browser.evaluate((wanted: string) => getComputedStyle(document.querySelector(`main ${wanted}`)!).direction, selector);
        expect(`${path} ${language} «${text}» ${direction}`).toBe(`${path} ${language} «${text}» ${side}`);
      }
      // What was typed and not saved would open again on the next visit.
      if (path === '/account') await screen.getByRole('main').getByRole('button', language === 'ar' ? 'إلغاء' : 'Cancel').tap();
    }
  }
});
