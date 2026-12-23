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
    'The page is in English and dark all over: the four total cards, the row of section buttons and the large panel below them have dark fills with light text that reads easily, and none of them is white or cream. Small differences between the dark fills are fine. Among the four section buttons, Vendor invoices looks chosen: its outline or fill differs from the other three.',
    { vision: 'only', timeout: 120_000 },
  );
});
