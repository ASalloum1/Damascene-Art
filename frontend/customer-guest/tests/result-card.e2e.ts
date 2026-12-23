import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// #255: visual search design C shows the other close products as rows (RankedRow in
// VisualSearchPage.jsx); the old ResultCard is no longer rendered. This keeps that card test's
// intent on the rows the customer sees: a sold-out product stays listed with its badge, a new
// search shows the new details, and a row click opens the product with the right click log,
// in a new tab too.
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
  await expect(others.getByRole('link', /^عرض المنتج: /)).toHaveCount(2);
  await expect(others.getByText(SOLD_OUT)).toHaveCount(0);

  // The same products again: the first row is now the seeded sold-out product, the second is renamed and repriced.
  const [soldOutResult, renamedResult] = body.results.slice(1);
  const listed = await (await fetch(new URL('/api/customers/products', app.baseUrl))).json();
  const soldOutProduct = listed.data.products.find((product: { in_stock: boolean }) => !product.in_stock);
  const soldOutName = soldOutProduct.name;
  const renamedName = `Updated ${renamedResult.product.name}`;
  const updated = structuredClone(body);
  updated.results[1].product = { ...soldOutResult.product, id: soldOutProduct.id, name: soldOutName, in_stock: false };
  updated.results[2].product = { ...renamedResult.product, name: renamedName, price: 125 };
  await browser.route('**/api/visual-search', (route) => route.fulfill({ status: 200, json: updated }));
  const clickLogs: unknown[] = [];
  await browser.route('**/api/visual-search/click', (route) => {
    clickLogs.push(JSON.parse(route.request.postData ?? 'null'));
    return route.fulfill({ status: 204 });
  });

  await browser.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await main.getByRole('button', 'بحث بصورة أخرى').setInputFiles(MATCHING_PHOTO);

  const soldOutRow = others.getByRole('link', `عرض المنتج: ${soldOutName}`, { exact: false });
  await expect(soldOutRow.getByText(SOLD_OUT)).toBeVisible({ timeout: 10_000 });
  await expect(soldOutRow).not.toContainText('$');
  const renamedRow = others.getByRole('link', `عرض المنتج: ${renamedName}`, { exact: false });
  await expect(renamedRow.getByText('$125')).toBeVisible();
  await expect(renamedRow.getByText(SOLD_OUT)).toHaveCount(0);
  await expect(others.getByRole('link', `عرض المنتج: ${renamedResult.product.name}`, { exact: false })).toHaveCount(0);

  // Ctrl-click opens the product in a new tab: this page stays, and the click is logged all the same.
  await renamedRow.tap({ modifiers: ['Control'] });
  await expect.poll(() => clickLogs).toEqual([{
    query_id: updated.query_id,
    product_id: renamedResult.product.id,
    result_position: renamedResult.rank,
    similarity_score: renamedResult.similarity_score,
  }]);
  await expect(browser).toHaveURL(/\/visual-search/);
  clickLogs.length = 0;

  // A sold-out row still opens its product, and the click log names that product and its row.
  await soldOutRow.tap();
  await expect(main.getByRole('heading', soldOutName, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL(new RegExp(`/products/${soldOutProduct.id}$`));
  await expect(main.getByRole('button', 'اطلبه لنصنعه من أجلك')).toBeVisible();
  expect(clickLogs).toEqual([{
    query_id: updated.query_id,
    product_id: soldOutProduct.id,
    result_position: soldOutResult.rank,
    similarity_score: soldOutResult.similarity_score,
  }]);
});
