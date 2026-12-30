import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { addProductToCart, emptyCart } from './support/customer-api.ts';
import { saveLook } from './support/looks.ts';
import { expectLimitHint } from './support/order-limit-hint.ts';
import { productLink } from './support/shop.ts';
import { shown } from './support/still.ts';

test('two lines of the Arabic product name', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const name = 'صندوق طاولة زهر مطعّم بالصدف';
  await browser.setViewport({ width: 1600, height: 900 });
  await app.open('/shop');
  const main = screen.getByRole('main');
  await productLink(main, name).tap();
  await expect(main.getByRole('heading', name, { level: 1 })).toBeVisible();
  await shown(browser);
  const title = await browser.evaluate(async () => {
    await document.fonts.ready;
    const heading = document.querySelector('.piece-buy h1')!;
    const style = getComputedStyle(heading), height = parseFloat(style.lineHeight);
    const ink = document.createElement('canvas').getContext('2d')!;
    ink.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const gap = height - ink.measureText('صندوق طاولة').actualBoundingBoxDescent - ink.measureText('زهر مطعّم بالصدف').actualBoundingBoxAscent;
    return { lines: Math.round(heading.clientHeight / height), spacing: height / parseFloat(style.fontSize), gap: Math.round(gap) };
  });
  expect(title.lines).toBe(2);
  await agent.assert(
    `Use the browser's measured gap between the ink of the two lines (${title.gap}px, negative for overlap) as context, without checking the number yourself. Judge only this: the large Arabic product name reads easily on two distinct lines, with no letters or accents touching or overlapping across the lines.`,
    { vision: 'only', timeout: 120_000 },
  );
  expect(title.spacing).toBeCloseTo(1.4);
});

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
    `A product page in Arabic. One row holds the quantity control, a wide dark button and a round heart button. Right under that row stands one line of small text: مجموع المنتجات with a sum in dollars, then the question تحتاج أكثر من ${limit}؟ and the underlined link تواصل معنا. Links with small icons follow close under it, which is right. Every word of the line can be read: nothing lies on top of it, and its letters are dark, neither pale nor faint.`,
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
