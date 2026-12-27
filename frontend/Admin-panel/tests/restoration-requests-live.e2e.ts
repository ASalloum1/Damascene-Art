import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { requestPanel } from '../../tests/support/requestsPage.mjs';
import { customerApi, loadedPictures, sendRestoration } from './support/restorationRequests.ts';

// #415, ADR 0027: whether the damage is easy to find, and whether the page looks finished without a proposal,
// are judgments a locator cannot state. CI has no model, so it skips live-model tests. The live model reads a
// test's name with its question, so a name says only what the picture shows. It cannot tell the three small
// pictures apart: restoration-requests.e2e.ts measures them. The box is drawn by the seeder (MakesRestorations).

async function openRequest({ app, browser }, id: number, language: string, theme: string) {
  await browser.setViewport({ width: 1440, height: 1100 });
  await app.open('/');
  await browser.evaluate(([chosen, look]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', chosen);
    localStorage.setItem('damascene.auth.staff.theme.v1', look);
  }, [language, theme]);
  await app.open(`/special-requests?request=${id}`);
}

test('an enlarged photo of a patterned box lid with a red line around the damage', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  const id = await sendRestoration(await customerApi(app.baseUrl), { withProposal: true, note: 'سقطت ثلاث نجوم من زاوية الغطاء.' });
  await openRequest({ app, browser }, id, 'ar', 'light');
  await expect(requestPanel(screen).getByRole('region', 'صور الطلب')).toBeVisible({ timeout: 15_000 });
  expect(await loadedPictures(browser)).toHaveLength(3);
  await screen.getByRole('button', 'تكبير: مكان الكسر').tap();
  await expect(screen.getByRole('dialog', 'مكان الكسر')).toBeVisible();
  await agent.assert(
    'A window titled مكان الكسر shows one large picture of a patterned box lid. A part of the pattern is missing, and a bright red line runs all around that bare part, so it is found at a glance. The whole lid is in view, not cut off at any side.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('two photos of a box and a sentence that there is no proposed restoration', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  const id = await sendRestoration(await customerApi(app.baseUrl), { withProposal: false, note: 'Please keep the original shell.' });
  await openRequest({ app, browser }, id, 'en', 'dark');
  await expect(requestPanel(screen).getByRole('region', 'Request pictures')).toBeVisible({ timeout: 15_000 });
  expect(await loadedPictures(browser)).toHaveLength(2);
  await agent.assert(
    'In English, a dark panel with light text stands at the right side. Its part Request pictures holds two pictures side by side, named Original photo and Damaged area, and under them a readable sentence says that there is no proposed restoration. There is no empty frame and no broken-image symbol where a third picture could be.',
    { vision: 'only', timeout: 120_000 },
  );
});
