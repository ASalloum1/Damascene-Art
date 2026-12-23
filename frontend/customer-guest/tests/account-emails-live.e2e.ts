import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { emailedLink, signIn, signUp } from './support/account.ts';
import { saveLook } from './support/looks.ts';

// #379, ADR 0027: judgments a locator cannot state about the pages around the account emails. CI has
// no model, so it skips live-model tests. The stack keeps its limiter between runs, so each run has
// its own addresses.
const PASSWORD = 'AccountEmails-379';
const run = Date.now();

test('the page after asking for a password link reads easily on a dark English phone', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await saveLook(browser, 'en', 'dark');
  await app.open('/forgot-password');
  await main.getByLabel('Email address').fill(`nobody.${run}@example.com`);
  await main.getByRole('button', 'Send the link').tap();
  await expect(main.getByRole('heading', 'Check your email')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => Math.round(window.scrollY))).toBeLessThan(10);
  await agent.assert(
    'A dark navy card shows the heading Check your email in light text, then two short paragraphs of light grey text that read easily. The email address in the first paragraph stands out in bold and is not cut off. Below them one wide button with a gold outline reads Send a new link in clearly readable text, and two small lines with underlined gold links follow it. Nothing overlaps.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a waiting email stands clearly apart from the current one on an Arabic phone', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  const main = screen.getByRole('main');
  const email = `live.${run}@example.com`;
  await browser.setViewport({ width: 390, height: 844 });
  await signUp(app, screen, email, PASSWORD);
  await app.open(await emailedLink('activate', email));
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await app.open('/login');
  await signIn(screen, email, PASSWORD);
  const details = main.getByRole('region', 'المعلومات الشخصية');
  await details.getByRole('button', 'تعديل').tap();
  await details.getByLabel('البريد الإلكتروني').fill(`new.${run}@example.com`);
  await details.getByRole('button', 'حفظ التغييرات').tap();
  await expect(details.getByText('بانتظار التأكيد', { exact: true })).toBeVisible({ timeout: 10_000 });
  // Below the sticky header, with the whole row of the waiting email in one screenshot.
  await browser.evaluate(() => {
    [...document.querySelectorAll('main button')].find((button) => button.textContent?.trim() === 'إرسال رابط جديد')
      ?.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await agent.assert(
    'In a white card in Arabic, the row البريد الجديد shows a new email address with a small tinted badge بانتظار التأكيد near it. The badge does not cover the address, and neither is cut off. A short grey help text under them reads easily, and below it stand two actions in one line with clear space between them: a gold outlined button إرسال رابط جديد and a plain text button إلغاء التغيير.',
    { vision: 'only', timeout: 120_000 },
  );
});
