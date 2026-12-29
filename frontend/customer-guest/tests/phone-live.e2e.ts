import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { saveLook } from './support/looks.ts';
import { showPlainPictures } from './support/plain-pictures.ts';
import { madePicture, makeButton, prepareScene } from './support/scene.ts';
import { still } from './support/still.ts';

// ADR 0027: judgments a locator cannot state, for the phone layouts of #179. The columns and the
// buttons' places are measured in shop-page.e2e.ts and scene-editor-a-prime.e2e.ts.
test('two search results in a row read well on an Arabic phone', { tags: ['live-model'], timeout: 180_000 }, async ({ app, agent, browser }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await saveLook(browser, 'ar', 'light');
  await app.open('/search?q=da');
  await expect.poll(() => browser.locator('main .card-item').count()).toBeGreaterThan(1);
  await browser.evaluate(() => document.querySelector('main .card-item')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await showPlainPictures(browser);
  await still(browser);
  await agent.assert(
    'Two product cards stand side by side in one row, equally wide. Each card shows the same plain gold test picture with a round heart button on it, and under the picture a product name and a price in dollars. Every name and price can be read whole inside its own card, and in the cards no text overlaps other text.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('under a tall picture its product and three buttons read as one group on a phone', { tags: ['live-model'], session: 'customer', timeout: 180_000 }, async ({ app, agent, browser, screen }) => {
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024"><rect width="100%" height="100%" fill="#1d6b52"/></svg>';
  await browser.route(/\/api\/customers\/scene\/customer-edit$/, (route) => route.fulfill({ status: 200, json: { id: 94576, image_url: '/test-scene-tall.svg' } }));
  await browser.route(/\/test-scene-tall\.svg$/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: picture }));
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/faq');
  await saveLook(browser, 'ar', 'light');
  await app.open('/scene-editor');
  await prepareScene(screen, 'رف خشبي');
  await makeButton(screen).tap();
  await expect(madePicture(screen, 'رف خشبي')).toBeVisible({ timeout: 10_000 });
  await browser.evaluate(() => document.querySelector('.rm-answer .rm-ways')!.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await still(browser);
  // scene-editor-a-prime measures that the buttons lie over nothing of the picture; the model judges the look only.
  await agent.assert(
    'Under a solid green picture stands a row between two thin lines, with a small square test picture of one plain colour, the name of a product and its price in dollars. Under the row stand three wide buttons, one under the other: a filled dark one that says أضف إلى السلة with a bag icon, an outlined one that says احفظ الصورة with a download icon, and an outlined one that says جرّب مكاناً آخر. The words and the icons are clearly legible against their buttons, no word on the three buttons is cut off or covered, and they look like one group that belongs to the picture.',
    { vision: 'only', timeout: 120_000 },
  );
});
