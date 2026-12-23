import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { addProductToCart, emptyCart } from './support/customer-api.ts';

// #375: what a locator cannot judge about products that are «غير متوفر حالياً».
const TEAPOT = 'E2E Sold Out Teapot';

test('the sold-out section and page read as an offer to make the product, not as a purchase', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');
  await app.open('/shop?sold_out=1');
  const card = main.getByRole('article').filter({ hasText: TEAPOT });
  await expect(card).toBeVisible();
  // The model misses a hidden badge and text that overlaps here, so both are checked without it.
  await expect(card.getByText('غير متوفر', { exact: true })).toBeVisible();
  expect(await browser.evaluate(() => {
    const heading = document.querySelector('main h2[data-sold-out]')!;
    const sentence = [...document.querySelectorAll('main p')].find((p) => p.textContent === 'يمكنك اختيار أحد هذه المنتجات لنصنعه خصيصاً لك.')!;
    return sentence.getBoundingClientRect().top >= heading.getBoundingClientRect().bottom;
  })).toBe(true);
  await agent.assert(
    'The page lists products that are unavailable now: its heading says so, and a sentence under the heading says the customer can choose one to have it made. The product card shows no price. In the filters sidebar, one full-width button leads back to the available products and is clearly separate from the filter fields. The text of the heading, the sentence and that button is easy to read against its background.',
    { vision: 'only', timeout: 120_000 },
  );

  await card.tap();
  await expect(main.getByRole('heading', TEAPOT, { level: 1 })).toBeVisible();
  await agent.assert(
    'The product page shows an unavailable badge near the product name. One bordered box holds a sentence saying the product is unavailable now but can be made for the customer, with a single gold button directly under it in the same box. There is no price, no quantity control, no cart button and no wishlist button beside the product image.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a sold-out line stands apart in the English dark cart, and checkout says what to do about it', { tags: ['live-model'], session: 'customer' }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await emptyCart(browser);
  try {
    await addProductToCart(browser, 'Wall Hanging');
    await addProductToCart(browser, 'Copper Tray');
    // The second product sells out while it is in the cart; the server's totals then leave it out.
    await browser.route('**/api/customers/cart-summary', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      const [kept, soldOut] = body.data.product_carts;
      Object.assign(soldOut, { in_stock: false, quantity_available: false });
      const total = kept.current_sum_price;
      Object.assign(body.data, { subtotal: total, total });
      Object.assign(body.data.cart, { total_price_before_coupon: total, total_price_after_coupon: total });
      await route.fulfill({ status: 200, json: body });
    });
    await browser.evaluate(() => {
      localStorage.setItem('damascene.auth.customer.language.v1', 'en');
      localStorage.setItem('damascene.auth.customer.theme.v1', 'dark');
    });
    await app.open('/cart');
    await expect(screen.getByRole('main')).toContainText('Currently unavailable');
    // Measured, because the model misses text that overlaps here: the message stands under the product's name.
    expect(await browser.evaluate(() => {
      const message = [...document.querySelectorAll('main p')].find((p) => p.textContent!.startsWith('This product is currently unavailable.'))!.closest('[role=status]')!;
      return message.getBoundingClientRect().top >= message.previousElementSibling!.getBoundingClientRect().bottom;
    })).toBe(true);
    await agent.assert(
      'The cart holds two products on a dark background. One shows its price. The other shows no dollar amount at all, neither on its own card nor in the order summary; a message on its card says it is currently unavailable and must be removed to place the order. The order total equals the price of the available product.',
      { vision: 'only', timeout: 120_000 },
    );

    const main = screen.getByRole('main');
    await app.open('/checkout');
    await main.getByRole('button', 'Confirm order').tap();
    await expect(main.getByRole('alert')).toContainText('Products currently unavailable');
    await expect(main.getByRole('alert').getByRole('link')).toHaveText(['Order it separately', 'Contact us']);
    expect(await browser.evaluate(() => [...document.querySelectorAll('main [role=alert] a')].map((link) => getComputedStyle(link).textDecorationLine))).toEqual(['underline', 'underline']);
    await browser.evaluate(() => document.querySelector('main [role=alert]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await agent.assert(
      'A red-bordered box lists one product under a heading that says it is currently unavailable. Under the product name, separate from it, short text says to remove the product from the cart, to order it separately, or to contact the store. A return to cart button follows that text. All text inside the box is legible on the dark background and none of it overlaps or is cut off; ignore everything outside the box.',
      { vision: 'only', timeout: 120_000 },
    );
  } finally {
    await emptyCart(browser);
  }
});
