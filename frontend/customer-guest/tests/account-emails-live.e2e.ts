import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { emailedLink, signIn, signUp } from './support/account.ts';
import { saveLook } from './support/looks.ts';

// #379, ADR 0027: judgments a locator cannot state about the pages around the account emails. CI has
// no model, so it skips live-model tests. The stack keeps its limiter between runs, so each test has
// its own address, also when it runs several times in a row.
const PASSWORD = 'AccountEmails-379';

test('the page after asking for a password link reads easily on a dark English phone', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await saveLook(browser, 'en', 'dark');
  await app.open('/forgot-password');
  await main.getByLabel('Email address').fill(`nobody.${Date.now()}@example.com`);
  await main.getByRole('button', 'Send the link').tap();
  await expect(main.getByRole('heading', 'Check your email')).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => Math.round(window.scrollY))).toBeLessThan(10);
  await agent.assert(
    'A phone page in English on a very dark reddish-brown background. A pale paper shaped like a letter shows the email address in bold, whole and not cut off. Under it stand the light heading "Check your email", two short paragraphs, one outlined button "Send a new link", and two short lines that each end in an underlined link. All of these words are easy to read and none of them overlaps another.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a new email that waits for its link is clear on an Arabic phone', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  const main = screen.getByRole('main');
  const run = Date.now(), email = `live.${run}@example.com`;
  await browser.setViewport({ width: 390, height: 844 });
  await signUp(app, screen, email, PASSWORD);
  await app.open(await emailedLink('activate', email));
  await expect(browser).toHaveURL('/login', { timeout: 10_000 });
  await app.open('/login');
  await signIn(screen, email, PASSWORD);
  const details = main.getByRole('region', 'بياناتك');
  await details.getByRole('button', 'تعديل البريد').tap();
  await details.getByLabel('البريد الإلكتروني').fill(`new.${run}@example.com`);
  await details.getByRole('button', 'حفظ التعديل').tap();
  await expect(details.getByText(/^البريد الجديد .*بانتظار التأكيد\.$/)).toBeVisible({ timeout: 10_000 });
  // Everything about the waiting email in one screenshot, and the pointer away from the new buttons: it fills the one it rests on.
  await browser.mouse.move(0, 0);
  await browser.evaluate(() => document.querySelector('main .hm-waits')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await agent.assert(
    'A phone page in Arabic. One sentence begins with البريد الجديد, shows a new email address in bold and ends with بانتظار التأكيد. The address is whole and not cut off. A short sentence of help follows, and then two outlined buttons, إرسال رابط جديد and إلغاء التغيير, with clear space between them. All of these words are easy to read, none of them pale or faint, and nothing covers them.',
    { vision: 'only', timeout: 120_000 },
  );
});
