import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #201, ADR 0027: a judgment a locator cannot state. CI has no model, so it skips live-model tests.
test('the English dark expenses page is one calm dark surface with a clear chosen section', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await app.open('/expenses-vendors');
  await expect(screen.getByRole('main').getByRole('heading', 'Vendor invoices')).toBeVisible();
  await expect(screen.getByRole('main').getByText('Loading records…')).toHaveCount(0);
  await agent.assert(
    'An English page that is dark all over. At the top one dark panel holds the three totals Due across branches, Paid to vendors and Branch expenses, and a large dark panel stands below. Both have light text that reads easily, and neither is white, cream or pale. Between them is a row of four section tabs made of text. Only Vendor invoices looks chosen, with a light line under it.',
    { vision: 'only', timeout: 120_000 },
  );
});
