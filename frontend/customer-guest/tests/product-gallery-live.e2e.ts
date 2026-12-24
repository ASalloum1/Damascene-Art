import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { expectLimitHint } from './support/order-limit-hint.ts';
import { addProductToCart, emptyCart } from './support/customer-api.ts';

test('the limit hint belongs to the quantity controls beside the gallery', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const [details] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    app.open('/products/3'),
  ]);
  const { max_quantity: limit } = (await details.json()).data.product;
  const main = screen.getByRole('main');
  const gallery = main.getByRole('region', 'صور المنتج');
  await gallery.getByRole('button', 'الصورة التالية').tap();
  await expect(gallery.getByRole('img', 'Copper Tray، صورة 2')).toBeVisible();
  const increase = main.getByRole('button', 'زيادة الكمية');
  for (let count = 1; count < limit; count++) await increase.tap();
  await expect(increase).toBeDisabled();
  await expectLimitHint(main, `تحتاج أكثر من ${limit} قطع؟ تواصل معنا`);
  await expect(main.getByRole('button', 'أضف للسلة')).toBeEnabled();
  await agent.assert(
    'A product page in Arabic. A white card beside the large product picture shows the price, then the quantity control, then one small line that ends in one underlined link, then the total. The small line reads as part of the quantity above it. It stands clearly apart from the two buttons under the card, a gold one and an outlined one. All words are easy to read and nothing overlaps.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the English dark cart reads clearly', { tags: ['live-model'], session: 'customer' }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await emptyCart(browser);
  try {
    await addProductToCart(browser, 'Wall Hanging');
    await browser.evaluate(() => {
      localStorage.setItem('damascene.auth.customer.language.v1', 'en');
      localStorage.setItem('damascene.auth.customer.theme.v1', 'dark');
    });
    await app.open('/cart');
    const main = screen.getByRole('main');
    const increase = main.getByRole('button', 'Increase quantity');
    await increase.tap();
    await expect(main).toContainText('×2');
    await increase.tap();
    await expectLimitHint(main, 'Need more than 3? Contact us');
    await agent.assert(
      'The cart reads left to right in English on a dark background. The item, quantity controls, gold contact link below them, coupon field, dollar totals and checkout action are easy to read, with no overlapping or clipped text.',
      { vision: 'only', timeout: 120_000 },
    );
  } finally {
    await emptyCart(browser);
  }
});
