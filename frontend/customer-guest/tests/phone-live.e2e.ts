import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { saveLook } from './support/looks.ts';
import { showPlainPictures } from './support/plain-pictures.ts';

// ADR 0027: judgments a locator cannot state, for the phone layouts of #179. The columns and the
// buttons' places are measured in shop-page.e2e.ts and scene-editor-a-prime.e2e.ts.
test('two search results in a row read well on an Arabic phone', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await saveLook(browser, 'ar', 'light');
  await app.open('/search?q=da');
  const main = screen.getByRole('main');
  await expect.poll(() => main.getByRole('article').count()).toBeGreaterThan(1);
  await browser.evaluate(() => document.querySelector('main article')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await showPlainPictures(browser);
  await agent.assert(
    'Two product cards stand side by side in one row, equally wide. Each card shows the same plain gold test picture with a round heart button on it, and under the picture a product name and a price in dollars. Every name and price can be read whole inside its own card, and no text overlaps other text.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the two buttons of a tall scene read as its actions on a phone', { tags: ['live-model'], session: 'customer', timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024"><rect width="100%" height="100%" fill="#1d6b52"/></svg>';
  await browser.route(/\/api\/customers\/scene\/customer-edit$/, (route) => route.fulfill({ status: 200, json: { id: 94576, image_url: '/test-scene-tall.svg' } }));
  await browser.route(/\/test-scene-tall\.svg$/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: picture }));
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await saveLook(browser, 'ar', 'light');
  await app.open('/scene-editor');
  const main = screen.getByRole('main');
  await main.getByRole('button', /^اسحب صورة هنا أو انقر للاختيار/).setInputFiles('tests/fixtures/reference.png');
  await main.getByLabel('وصف المشهد').fill('رف خشبي');
  await expect(main.getByRole('button', 'توليد المشهد')).toBeEnabled({ timeout: 10_000 });
  await main.getByRole('button', 'توليد المشهد').tap();
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });
  await browser.evaluate(() => document.querySelector('img[alt="المشهد المُولَّد"]')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
  // scene-editor-a-prime measures that the buttons stand under the picture; the model judges the look only.
  await agent.assert(
    'The card shows a generated picture, the solid green rectangle, and its two actions: a gold button that says استخدم في طلب مخصص and a round button with a download icon. The words and the icon are clearly legible against their buttons, no word is cut off, and the two buttons look like one pair that belongs to the picture.',
    { vision: 'only', timeout: 120_000 },
  );
});
