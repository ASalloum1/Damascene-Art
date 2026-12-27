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
    'An English page. The work area under the top bar is dark. In it one dark panel at the top holds the three totals Due to vendors, Paid to vendors and Store expenses, and a large dark panel stands below. Both have light text that reads easily, and neither is white, cream or pale. Between them is a row of four section tabs in one box. Only Vendor invoices looks chosen, on a field of its own.',
    { vision: 'only', timeout: 120_000 },
  );
});
