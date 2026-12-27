import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #201, ADR 0027: a judgment a locator cannot state.
test('the English dark treasury statement is one calm dark surface', {
  session: 'store-manager', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await app.open('/store/reports?tab=treasury');
  await expect(screen.getByRole('main').getByText('Calculated balance').first()).toBeVisible();
  await agent.assert(
    'The page is in English. The work area under the top bar is dark. The large panel under the Treasury tab is dark brown with light text that reads easily, and it is not white or cream. Its opening balance, in, out and calculated balance sit in one row. The date field and the actual amount field have a visible outline.',
    { vision: 'only', timeout: 120_000 },
  );
});
