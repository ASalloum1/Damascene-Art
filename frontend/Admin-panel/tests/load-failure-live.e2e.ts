import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #179, ADR 0027: a judgment a locator cannot state. CI has no model, so it skips live-model tests.
test('a users page that could not load never reads as an empty one', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await browser.route(/\/api\/admin\/users(\?|$)/, (route) => (route.request.method === 'GET'
    ? route.fulfill({ status: 500, json: { message: 'Server error.' } })
    : route.continue()));
  await app.open('/users');
  await expect(screen.getByRole('main').getByRole('alert').filter({ hasText: 'تعذّر تحميل المستخدمين' })).toBeVisible();
  await agent.assert(
    'The main area says in Arabic that the users could not be loaded, gives a reason and offers one button to try again. Nothing in the main area says that there are no users or that nothing matches the search, and no table rows or totals of 0 are shown.',
    { vision: 'only', timeout: 120_000 },
  );
});
