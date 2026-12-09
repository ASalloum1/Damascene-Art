import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { ARABIC_INDIC_DIGITS, fitsViewport, imageLoaded, inputs, judgeScreen, mainText, observeFetches, pauseService, resumeService, usePreferences } from './support/round';

// Visual search against the real service (DINOv2 + FAISS on the owner's photos). Each query is
// a photo held out of the index: a customer's other photo of an indexed product. Ranking and
// no-match quality were measured in the #117 round; these tests cover the journey around them.
const DROP_ZONE = {
  ar: 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك',
  en: 'Photo upload area. Click to choose a photo or drag one from your device',
};

// The product names on the result cards, in page order, read from each card's button label.
async function cardNames(browser, region: string, prefix: string): Promise<string[]> {
  return browser.evaluate(({ region, prefix }) => [...document.querySelectorAll(`[aria-label="${region}"] button[aria-label^="${prefix}"]`)]
    .map((button) => button.getAttribute('aria-label').slice(prefix.length)), { region, prefix });
}

test('an Arabic customer finds a real product from another photo of it', { tags: ['live-model', 'case:vs-result', 'case:combo-digits'] }, async ({ app, agent, browser, screen }) => {
  const query = inputs().heldOut[0];
  await browser.setViewport({ width: 1280, height: 800 });
  await usePreferences(browser, 'customer', 'ar', 'light');
  await app.open('/visual-search');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'البحث بالصورة', { level: 1 })).toBeVisible({ timeout: 15_000 });

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/visual-search', { timeout: 30_000 }),
    main.getByRole('button', DROP_ZONE.ar).setInputFiles(query.file),
  ]);
  expect(response.status).toBe(200);
  const body = await response.json();
  const names: string[] = body.results.map((result) => result.product.name);
  // One card per product, and the product is in the first five (#93).
  expect(new Set(names).size).toBe(names.length);
  expect(names.slice(0, 5)).toContain(query.product);
  const hit = body.results.find((result) => result.product.name === query.product);

  const results = main.getByRole('region', 'نتائج البحث البصري');
  await expect(results.getByRole('button', /^عرض المنتج: /)).toHaveCount(names.length);
  const card = results.getByRole('button', `عرض المنتج: ${query.product}`);
  await expect(card.getByRole('heading', query.product, { level: 3 })).toBeVisible();
  await expect(card).toContainText(`${hit.product.price} $`);
  await expect(card).toContainText(`${Math.round(hit.similarity_score * 100)}% تطابق`);
  expect(hit.product.currency).toBe('USD');
  expect(await mainText(browser)).not.toMatch(ARABIC_INDIC_DIGITS);
  // Card photos load lazily: the judgment needs both photos on screen with their pixels.
  await browser.evaluate((name: string) => (
    Array.from(document.images).find((image) => image.alt === name)?.scrollIntoView({ block: 'center' })
  ), query.product);
  await expect.poll(() => imageLoaded(browser, query.product), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => imageLoaded(browser, 'الصورة المرفوعة للبحث')).toBe(true);
  await judgeScreen(
    agent,
    'the result card for {product} shows a photo of the same kind of handcrafted piece as the uploaded photo in the preview',
    { product: query.product },
  );
  await app.screenshot('visual-search-results-ar-light-1280');

  await card.tap();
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
  await expect(main.getByRole('heading', 'Search by photo', { level: 1 })).toBeVisible({ timeout: 15_000 });

  // The service is paused, so the first search is still waiting when the second photo is chosen.
  pauseService('visual-search');
  let latest;
  try {
    await main.getByRole('button', DROP_ZONE.en).setInputFiles(first.file);
    await expect.poll(fetches).toEqual({ started: 1, aborted: 0, settled: 0 });
    latest = browser.waitForResponse('**/api/visual-search', { timeout: 90_000 });
    await main.getByRole('button', 'Search with another photo').setInputFiles(second.file);
    await expect.poll(fetches).toEqual({ started: 2, aborted: 1, settled: 0 });
  } finally {
    resumeService('visual-search');
  }

  // The backend answers the abandoned search first (one PHP worker), then the newer one.
  const response = await latest;
  expect(response.status).toBe(200);
  const names: string[] = (await response.json()).results.map((result) => result.product.name);
  expect(names.slice(0, 5)).toContain(second.product);
  const results = main.getByRole('region', 'Visual search results');
  await expect(results.getByRole('button', `View product: ${second.product}`)).toBeVisible({ timeout: 30_000 });
  // The cards are the newer search's results, in its order, and none is left from the first.
  expect(await cardNames(browser, 'Visual search results', 'View product: ')).toEqual(names);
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
  await expect(main.getByRole('heading', 'البحث بالصورة', { level: 1 })).toBeVisible({ timeout: 15_000 });

  pauseService('visual-search');
  try {
    // Laravel gives up after VISUAL_SEARCH_TIMEOUT (30 s) and answers 503.
    const [response] = await Promise.all([
      browser.waitForResponse('**/api/visual-search', { timeout: 90_000 }),
      main.getByRole('button', DROP_ZONE.ar).setInputFiles(query.file),
    ]);
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.code).toBe('visual_search_unavailable');
    expect(JSON.stringify(body)).not.toMatch(/18002|127\.0\.0\.1|api[_-]?key/i);
  } finally {
    resumeService('visual-search');
  }

  const alert = main.getByRole('alert');
  await expect(alert.getByRole('heading', 'خدمة البحث البصري غير متاحة حالياً')).toBeVisible();
  await expect(alert.getByRole('button', 'ابحث عن منتجاتنا بالاسم')).toBeVisible();
  await app.screenshot('visual-search-unavailable-ar-dark-1280');

  const [retried] = await Promise.all([
    browser.waitForResponse('**/api/visual-search', { timeout: 60_000 }),
    alert.getByRole('button', 'إعادة المحاولة').tap(),
  ]);
  expect(retried.status).toBe(200);
  await expect(main.getByRole('region', 'نتائج البحث البصري').getByRole('button', `عرض المنتج: ${query.product}`)).toBeVisible({ timeout: 15_000 });
});
