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

// The product names on the results, read from each result's link in page order: the best
// match beside the photo (rank 1), then the ranked rows of the other close products (#255).
async function resultNames(browser, prefix: string): Promise<string[]> {
  return browser.evaluate((prefix: string) => [...document.querySelectorAll('main a[href^="/products/"]')]
    .filter((link) => link.textContent.startsWith(prefix)).map((link) => link.querySelector('bdi').textContent), prefix);
}

// The photo of one result: inside the best match's link, or beside a row's link, where the
// thumbnail has no alt text (its zoom button names it).
async function resultPhotoLoaded(browser, name: string): Promise<boolean> {
  return browser.evaluate((name: string) => {
    const link = [...document.querySelectorAll('main a[href^="/products/"]')].find((item) => item.querySelector('bdi')?.textContent === name);
    const image = (link?.closest('li') ?? link)?.querySelector('img');
    image?.scrollIntoView({ block: 'center' });
    return Boolean(image?.complete && image.naturalWidth > 0);
  }, name);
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

  // Design C (#255): the closest product stands beside the photo, the rest follow as rows.
  const best = main.getByRole('region', 'نتائج البحث بالصورة').getByRole('link', /^عرض المنتج: /);
  await expect(best).toHaveCount(1);
  await expect(main.getByRole('region', /^منتجات قريبة أخرى/).getByRole('link', /^عرض المنتج: /)).toHaveCount(names.length - 1);
  expect(await resultNames(browser, 'عرض المنتج: ')).toEqual(names);
  const card = main.getByRole('link', `عرض المنتج: ${query.product}`, { exact: false });
  await expect(card.getByText(query.product, { exact: true })).toBeVisible();
  await expect(card).toContainText(`$${hit.product.price}`);
  // The meter shows the percentage, and names it «التطابق» for screen readers only.
  await expect(card).toContainText(`${Math.round(hit.similarity_score * 100)}%`);
  await expect(card).toContainText('التطابق');
  expect(hit.product.currency).toBe('USD');
  expect(await mainText(browser)).not.toMatch(ARABIC_INDIC_DIGITS);
  // Row photos load lazily: the judgment needs both photos on screen with their pixels.
  await expect.poll(() => resultPhotoLoaded(browser, query.product), { timeout: 15_000 }).toBe(true);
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
  await expect(main.getByRole('link', `View product: ${second.product}`, { exact: false })).toBeVisible({ timeout: 30_000 });
  // The results are the newer search's, in its order, and none is left from the first.
  expect(await resultNames(browser, 'View product: ')).toEqual(names);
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
  await expect(alert.getByRole('heading', 'خدمة البحث بالصورة غير متاحة حالياً')).toBeVisible();
  await expect(alert.getByRole('button', 'ابحث عن منتجاتنا بالاسم')).toBeVisible();
  await app.screenshot('visual-search-unavailable-ar-dark-1280');

  const [retried] = await Promise.all([
    browser.waitForResponse('**/api/visual-search', { timeout: 60_000 }),
    alert.getByRole('button', 'إعادة المحاولة').tap(),
  ]);
  expect(retried.status).toBe(200);
  await expect(main.getByRole('link', `عرض المنتج: ${query.product}`, { exact: false })).toBeVisible({ timeout: 15_000 });
});
