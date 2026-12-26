import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { customerApi, loadedPictures, sendRestoration } from './support/restorationRequests.ts';

// #415, ADR 0027: whether each picture shows what its name says is a judgment a locator cannot state.
// CI has no model, so it skips live-model tests. The live model reads a test's name with its question, so a
// name says only what the picture shows. The box is drawn by the seeder (MakesRestorations).

async function openRequest({ app, browser }, id: number, language: string, theme: string) {
  await browser.setViewport({ width: 1440, height: 1100 });
  await app.open('/');
  await browser.evaluate(([chosen, look]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', chosen);
    localStorage.setItem('damascene.auth.staff.theme.v1', look);
  }, [language, theme]);
  await app.open(`/special-requests?request=${id}`);
}

test('three named photos of one box: broken, broken with the damage outlined, and whole', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  const id = await sendRestoration(await customerApi(app.baseUrl), { withProposal: true, note: 'سقطت ثلاث نجوم من زاوية الغطاء.' });
  await openRequest({ app, browser }, id, 'ar', 'light');
  await expect(screen.getByRole('main').getByRole('region', 'صور الطلب')).toBeVisible({ timeout: 15_000 });
  expect(await loadedPictures(browser)).toHaveLength(3);
  await agent.assert(
    'In the panel صور الطلب three pictures of the same patterned box lid stand side by side, each under its own name. The picture named الصورة الأصلية has a brown bare patch in its pattern and no red line. The picture named مكان الكسر has the same patch with a red line around it. The picture named التصوّر المقترح shows the full pattern, with no bare patch and no red line.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('two photos of a box and a sentence that there is no proposed restoration', {
  session: 'admin', tags: ['live-model'],
}, async ({ app, agent, browser, screen }) => {
  const id = await sendRestoration(await customerApi(app.baseUrl), { withProposal: false, note: 'Please keep the original shell.' });
  await openRequest({ app, browser }, id, 'en', 'dark');
  await expect(screen.getByRole('main').getByRole('region', 'Request pictures')).toBeVisible({ timeout: 15_000 });
  expect(await loadedPictures(browser)).toHaveLength(2);
  await agent.assert(
    'An English page that is dark all over. The panel Request pictures holds two pictures side by side, named Original photo and Damaged area, and under them a readable sentence says that there is no proposed restoration. There is no empty frame and no broken-image symbol where a third picture could be.',
    { vision: 'only', timeout: 120_000 },
  );
});
