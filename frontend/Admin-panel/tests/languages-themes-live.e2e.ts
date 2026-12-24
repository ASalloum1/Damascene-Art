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
    'An English page that is dark all over. The four total cards and the large panel below them have dark fills with light text that reads easily; the first card is meant to be a little greyer than the other three. None of them is white, cream or pale. Between the cards and the panel is a row of four section buttons. Only Vendor invoices stands in a filled box with an outline, the other three have no box around them.',
    { vision: 'only', timeout: 120_000 },
  );
});
