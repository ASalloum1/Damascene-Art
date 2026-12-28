import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { addProductToCart, emptyCart } from './support/customer-api.ts';
import { saveLook } from './support/looks.ts';
import { expectLimitHint } from './support/order-limit-hint.ts';
import { shown } from './support/still.ts';

test('the limit hint belongs to the quantity on a product\'s page', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const [details] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    app.open('/products/3'),
  ]);
  const { max_quantity: limit } = (await details.json()).data.product;
  const main = screen.getByRole('main'), increase = main.getByRole('button', 'أكثر');
  for (let count = 1; count < limit; count++) await increase.tap();
  await expect(increase).toHaveAttribute('aria-disabled', 'true');
  await expectLimitHint(main, `تحتاج أكثر من ${limit}؟ تواصل معنا`);
  await shown(browser);
  await agent.assert(
    `A product page in Arabic. Under the large name of the product stands its price, and under that one row with the quantity control, a wide dark button and a round heart button. Right under that row, one short line names a sum in dollars, asks تحتاج أكثر من ${limit}؟ and ends in the underlined link تواصل معنا. The line does not overlap the row above it or the text below it. Its letters are dark, neither pale nor faint.`,
    { vision: 'only', timeout: 120_000 },
  );
});

test('the English dark cart reads clearly', { tags: ['live-model'], session: 'customer' }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await emptyCart(browser);
  try {
    await addProductToCart(browser, 'Wall Hanging');
    await saveLook(browser, 'en', 'dark');
    await app.open('/cart');
    const main = screen.getByRole('main'), quantity = main.getByRole('group', 'Quantity of Wall Hanging');
    for (const count of ['2', '3']) {
      await quantity.getByRole('button', 'More').tap();
      await expect(quantity).toContainText(count);
    }
    await expectLimitHint(main, 'Need more than 3? Contact us');
    await shown(browser);
    await agent.assert(
      'A shopping cart in English on a dark background. The product with its quantity 3, the short line with an underlined "Contact us", the coupon field, the total in dollars and the button "Check out" are all easy to read. No text is cut off or overlaps other text.',
      { vision: 'only', timeout: 120_000 },
    );
  } finally {
    await emptyCart(browser);
  }
});
