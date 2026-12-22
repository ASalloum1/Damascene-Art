import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #255: visual search design C shows the other close products as rows (RankedRow in
// VisualSearchPage.jsx); the old ResultCard is no longer rendered. This keeps that card test's
// intent on the rows the customer sees: a sold-out product stays listed with its badge, a new
// search shows the new details, and a row click opens the product with the right click log.
// The first search uses the stack's visual-search stand-in; the second answer is the first one
// edited. Design C clears the rows while a search runs, so they mount again rather than update
// in place (a stale memo comparator on RankedRow does not fail this test).

const MATCHING_PHOTO = 'tests/fixtures/reference.png';
const DROP_ZONE = 'منطقة رفع الصورة. اضغط لاختيار صورة أو اسحب صورة من جهازك';
const SOLD_OUT = 'غير متوفر';

test('design C result rows show the sold-out badge, show a new search\'s details and open the product', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/visual-search');
  const main = screen.getByRole('main');
  const others = main.getByRole('region', /^منتجات قريبة أخرى/);

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    main.getByRole('button', DROP_ZONE).setInputFiles(MATCHING_PHOTO),
  ]);
  expect(response.status).toBe(200);
  const body = await response.json();
  await expect(others.getByRole('button', /^عرض المنتج: /)).toHaveCount(2);
  await expect(others.getByText(SOLD_OUT)).toHaveCount(0);

  // The same products again: the first row's product is now sold out, the second is renamed and repriced.
  const [soldOutResult, renamedResult] = body.results.slice(1);
  const soldOutName = soldOutResult.product.name;
  const renamedName = `Updated ${renamedResult.product.name}`;
  const updated = structuredClone(body);
  updated.results[1].product = { ...soldOutResult.product, in_stock: false };
  updated.results[2].product = { ...renamedResult.product, name: renamedName, price: 125 };
  await browser.route('**/api/visual-search', (route) => route.fulfill({ status: 200, json: updated }));
  const clickLogs: unknown[] = [];
  await browser.route('**/api/visual-search/click', (route) => {
    clickLogs.push(JSON.parse(route.request.postData ?? 'null'));
    return route.fulfill({ status: 204 });
  });

  await browser.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await main.getByRole('button', 'بحث بصورة أخرى').setInputFiles(MATCHING_PHOTO);

  const soldOutRow = others.getByRole('button', `عرض المنتج: ${soldOutName}`);
  await expect(soldOutRow.getByText(SOLD_OUT)).toBeVisible({ timeout: 10_000 });
  await expect(soldOutRow).not.toContainText('$');
  const renamedRow = others.getByRole('button', `عرض المنتج: ${renamedName}`);
  await expect(renamedRow.getByText('$125')).toBeVisible();
  await expect(renamedRow.getByText(SOLD_OUT)).toHaveCount(0);
  await expect(others.getByRole('button', `عرض المنتج: ${renamedResult.product.name}`)).toHaveCount(0);

  // A sold-out row still opens its product, and the click log names that product and its row.
  await browser.route('**/api/customers/products/details', async (route) => {
    const response = await route.fetch();
    const details = await response.json();
    details.data.product.in_stock = false;
    await route.fulfill({ status: response.status, json: details });
  });
  await soldOutRow.tap();
  await expect(main.getByRole('heading', soldOutName, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL(new RegExp(`/products/${soldOutResult.product.id}$`));
  await expect(main.getByRole('button', 'اطلبه لنصنعه من أجلك')).toBeVisible();
  expect(clickLogs).toEqual([{
    query_id: updated.query_id,
    product_id: soldOutResult.product.id,
    result_position: soldOutResult.rank,
    similarity_score: soldOutResult.similarity_score,
  }]);
});
