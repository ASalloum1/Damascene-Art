import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// The products after the closest one, under «منتجات قريبة أخرى» (src/seek/PhotoSearch.tsx). A sold-out product
// stays among them and says so, a new search shows the new details, and a press opens the product with the right
// click log, in a new tab too.
// The first search uses the stack's visual-search stand-in; the second answer is the first one edited.

const MATCHING_PHOTO = 'tests/fixtures/reference.png';
const SOLD_OUT = 'غير متوفر';

test('the other close products say what is sold out, show a new search\'s details and open the product', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/visual-search');
  const main = screen.getByRole('main');
  const others = browser.locator('.ph-others');

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/visual-search'),
    main.getByRole('button', 'اختر صورة من جهازك').setInputFiles(MATCHING_PHOTO),
  ]);
  expect(response.status).toBe(200);
  const body = await response.json();
  await expect(others.getByRole('heading', 'منتجات قريبة أخرى')).toBeVisible();
  await expect(others.getByRole('link')).toHaveCount(2);
  await expect(others.getByText(SOLD_OUT)).toHaveCount(0);

  // The same products again: the first of them is now the seeded sold-out product, the second is renamed and repriced.
  const [soldOutResult, renamedResult] = body.results.slice(1);
  await expect(others.getByText(renamedResult.product.name, { exact: true })).toBeVisible();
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
  await main.getByRole('button', 'ابحث بصورة أخرى').setInputFiles(MATCHING_PHOTO);

  const soldOutRow = others.getByRole('link').filter({ hasText: soldOutName });
  await expect(soldOutRow.getByText(SOLD_OUT)).toBeVisible({ timeout: 10_000 });
  await expect(soldOutRow).not.toContainText('$');
  const renamedRow = others.getByRole('link').filter({ hasText: renamedName });
  await expect(renamedRow.getByText('$125')).toBeVisible();
  await expect(renamedRow.getByText(SOLD_OUT)).toHaveCount(0);
  // The first answer is gone: what it called the renamed product is only a part of its new name.
  await expect(others.getByRole('link')).toHaveCount(2);
  await expect(others.getByText(renamedResult.product.name, { exact: true })).toHaveCount(0);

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

  // A sold-out product still opens its product, and the click log names that product and its place.
  await soldOutRow.tap();
  await expect(main.getByRole('heading', soldOutName, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL(new RegExp(`/products/${soldOutProduct.id}$`));
  await expect(main.getByRole('link', 'اطلبه كطلب مخصص')).toBeVisible();
  expect(clickLogs).toEqual([{
    query_id: updated.query_id,
    product_id: soldOutProduct.id,
    result_position: soldOutResult.rank,
    similarity_score: soldOutResult.similarity_score,
  }]);
});
