import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { ARABIC_INDIC_DIGITS, fitsViewport, imageLoaded, inputs, judgeScreen, mainText, observeFetches, pauseService, resumeService, usePreferences } from './support/round';

// Visual search against the real service (DINOv2 + FAISS on the owner's photos). Each query is
// a photo held out of the index: a customer's other photo of an indexed product. Ranking and
// no-match quality were measured in the #117 round; these tests cover the journey around them.
const FROM_DEVICE = { ar: 'اختر صورة من جهازك', en: 'Choose a photo from your device' };

// The product names on the results, in page order: the closest beside the photo (rank 1), then the
// other close products under it (#255).
async function resultNames(browser): Promise<string[]> {
  return browser.evaluate(() => [...document.querySelectorAll('.ph-closest .ph-name bdi, .ph-others li a strong bdi')].map((name) => name.textContent));
}

// The products they lead to. An English page names them in English, the answer of the search in Arabic.
async function resultIds(browser): Promise<number[]> {
  return browser.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('.ph a[href^="/products/"], .ph-others li a')].map((link) => Number(link.pathname.split('/').pop())));
}

// The photo of one result: the closest one's stands beside the customer's own photo, another one's
// beside its link. Neither has an alt text of its own.
async function resultPhotoLoaded(browser, name: string): Promise<boolean> {
  return browser.evaluate((name: string) => {
    const closest = document.querySelector('.ph-closest .ph-name bdi')?.textContent === name;
    const place = closest ? document.querySelector('.ph-ours') : [...document.querySelectorAll('.ph-others li')].find((item) => item.querySelector('a bdi')?.textContent === name);
    const image = place?.querySelector('img');
    image?.scrollIntoView({ block: 'center' });
    return Boolean(image?.complete && image.naturalWidth > 0);
  }, name);
}

/** Drops a photo on the page: the way to another one while a search is still on its way. */
async function dropPhoto(browser, file: string) {
  await browser.evaluate(([bytes, name]) => {
    const photo = new File([Uint8Array.from(atob(bytes), (one) => one.charCodeAt(0))], name, { type: 'image/jpeg' });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(photo);
    document.querySelector('.ph')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
  }, [readFileSync(file).toString('base64'), path.basename(file)]);
}

test('an Arabic customer finds a real product from another photo of it', { tags: ['live-model', 'case:vs-result', 'case:combo-digits'] }, async ({ app, agent, browser, screen }) => {
  const query = inputs().heldOut[0];
  await browser.setViewport({ width: 1280, height: 800 });
  await usePreferences(browser, 'customer', 'ar', 'light');
  await app.open('/visual-search');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'ابحث بصورة', { level: 1 })).toBeVisible({ timeout: 15_000 });

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/visual-search', { timeout: 30_000 }),
    main.getByRole('button', FROM_DEVICE.ar).setInputFiles(query.file),
  ]);
  expect(response.status).toBe(200);
  const body = await response.json();
  const names: string[] = body.results.map((result) => result.product.name);
  // One card per product, and the product is in the first five (#93).
  expect(new Set(names).size).toBe(names.length);
  expect(names.slice(0, 5)).toContain(query.product);
  const hit = body.results.find((result) => result.product.name === query.product);

  // The closest product stands beside the photo, the rest follow under it, in the order of the answer (#255).
  await expect(main.getByRole('heading', 'الأقرب إلى صورتك', { level: 1 })).toBeVisible();
  await expect(browser.locator('.ph-others').getByRole('link')).toHaveCount(names.length - 1);
  expect(await resultNames(browser)).toEqual(names);
  const closest = names[0] === query.product;
  const card = closest ? browser.locator('.ph-closest') : browser.locator('.ph-others').getByRole('link').filter({ hasText: query.product });
  await expect(card.getByText(query.product, { exact: true })).toBeVisible();
  await expect(card).toContainText(`$${hit.product.price}`);
  await expect(card).toContainText(`يشبه صورتك بنسبة ${Math.round(hit.similarity_score * 100)}%`);
  expect(hit.product.currency).toBe('USD');
  expect(await mainText(browser)).not.toMatch(ARABIC_INDIC_DIGITS);
  // The photos under the closest one load lazily: the judgment needs both photos on screen with their pixels.
  await expect.poll(() => resultPhotoLoaded(browser, query.product), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => imageLoaded(browser, 'صورتك')).toBe(true);
  await judgeScreen(
    agent,
    "the picture of {product} on the results page shows the same kind of handcrafted piece as the customer's own photo beside the closest product",
    { product: query.product },
  );
  await app.screenshot('visual-search-results-ar-light-1280');

  await (closest ? main.getByRole('link', 'افتح صفحة المنتج') : card).tap();
  await expect(main.getByRole('heading', query.product, { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(browser).toHaveURL(new RegExp(`/products/${hit.product.id}$`));
});

test('a newer photo replaces a search still in flight, on an English dark phone', { tags: ['case:vs-superseded', 'case:combo-en', 'case:combo-dark', 'case:combo-mobile', 'case:combo-digits'] }, async ({ app, browser, screen }) => {
  const [, , first, , second] = inputs().heldOut;
  await browser.setViewport({ width: 390, height: 844 });
  await usePreferences(browser, 'customer', 'en', 'dark');
  const fetches = await observeFetches(browser, '/api/visual-search');
  await app.open('/visual-search');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'Search with a photo', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // The service is paused, so the first search is still waiting when the second photo comes.
  pauseService('visual-search');
  let latest;
  try {
    await main.getByRole('button', FROM_DEVICE.en).setInputFiles(first.file);
    await expect.poll(fetches).toEqual({ started: 1, aborted: 0, settled: 0 });
    latest = browser.waitForResponse('**/api/visual-search', { timeout: 90_000 });
    await expect(main.getByRole('button', 'Stop the search')).toBeVisible();
    await dropPhoto(browser, second.file);
    await expect.poll(fetches).toEqual({ started: 2, aborted: 1, settled: 0 });
  } finally {
    resumeService('visual-search');
  }

  // The backend answers the abandoned search first (one PHP worker), then the newer one.
  const response = await latest;
  expect(response.status).toBe(200);
  const products: { id: number; name: string }[] = (await response.json()).results.map((result) => result.product);
  expect(products.slice(0, 5).map(({ name }) => name)).toContain(second.product);
  await expect(main.getByRole('heading', 'Closest to your photo', { level: 1 })).toBeVisible({ timeout: 30_000 });
  // The results are the newer search's, in its order, and none is left from the first.
  expect(await resultIds(browser)).toEqual(products.map(({ id }) => id));
  expect(await fetches()).toEqual({ started: 2, aborted: 1, settled: 1 });
  expect(await mainText(browser)).not.toMatch(ARABIC_INDIC_DIGITS);
  expect(await fitsViewport(browser)).toBe(true);
  await app.screenshot('visual-search-superseded-en-dark-390');
});

test('an unresponsive visual-search service shows the unavailable state, and retry searches again once it is back', { tags: ['case:vs-unavailable', 'case:combo-dark'] }, async ({ app, browser, screen }) => {
  const query = inputs().heldOut[1];
  await browser.setViewport({ width: 1280, height: 800 });
  await usePreferences(browser, 'customer', 'ar', 'dark');
  await app.open('/visual-search');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'ابحث بصورة', { level: 1 })).toBeVisible({ timeout: 15_000 });

  pauseService('visual-search');
  try {
    // Laravel gives up after VISUAL_SEARCH_TIMEOUT (30 s) and answers 503.
    const [response] = await Promise.all([
      browser.waitForResponse('**/api/visual-search', { timeout: 90_000 }),
      main.getByRole('button', FROM_DEVICE.ar).setInputFiles(query.file),
    ]);
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.code).toBe('visual_search_unavailable');
    expect(JSON.stringify(body)).not.toMatch(/18002|127\.0\.0\.1|api[_-]?key/i);
  } finally {
    resumeService('visual-search');
  }

  await expect(main.getByRole('heading', 'لا نستطيع البحث بالصورة الآن')).toBeVisible();
  await expect(main.getByRole('alert')).toHaveText('أعد المحاولة بعد قليل، أو ابحث عن المنتج باسمه.');
  await expect(main.getByRole('link', 'ابحث بالكلمات')).toBeVisible();
  await app.screenshot('visual-search-unavailable-ar-dark-1280');

  const [retried] = await Promise.all([
    browser.waitForResponse('**/api/visual-search', { timeout: 60_000 }),
    main.getByRole('button', 'إعادة المحاولة').tap(),
  ]);
  expect(retried.status).toBe(200);
  await expect.poll(() => resultNames(browser), { timeout: 15_000 }).toContain(query.product);
});
