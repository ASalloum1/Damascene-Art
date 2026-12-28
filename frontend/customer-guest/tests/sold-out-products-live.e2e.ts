import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { addProductToCart, emptyCart } from './support/customer-api.ts';
import { saveLook } from './support/looks.ts';
import { card, productLink } from './support/shop.ts';
import { shown } from './support/still.ts';

// #375: what a locator cannot judge about products that are «غير متوفر حالياً».
const TEAPOT = 'E2E Sold Out Teapot';

test('a sold-out product reads as an offer to make it, not as a purchase', { tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');
  await app.open('/shop?sold_out=1');
  // The model misses a hidden status and text that overlaps here, so both are checked without it.
  await expect(card(browser, TEAPOT).getByText('غير متوفر حالياً', { exact: true })).toBeVisible();
  expect(await browser.evaluate(() => {
    const [title, note] = ['.shop-head h1', '.shop-head p'].map((one) => { const words = document.createRange(); words.selectNodeContents(document.querySelector(one)!); return words.getBoundingClientRect(); });
    return title.left >= note.right || note.top >= title.bottom;
  })).toBe(true);
  await shown(browser);
  await agent.assert(
    'An Arabic page that lists products which are not available now: its large heading says so, and a short sentence beside or under the heading says that the customer can ask for one like them as a custom order. The one product card shows a name and a status, and no price. Among the outlined buttons between the heading and the card, one says المنتجات المتوفرة. All of this text is easy to read, none of it pale or faint, and nothing is cut off.',
    { vision: 'only', timeout: 120_000 },
  );

  await productLink(main, TEAPOT).tap();
  await expect(main.getByRole('heading', TEAPOT, { level: 1 })).toBeVisible();
  await agent.assert(
    'A product page in Arabic. Under the product name, short bold words say that it is not available now, a sentence says that one like it can be made to order, and one dark filled button follows. There is no price, no quantity control, no button for the cart and no heart button. All text is easy to read, none of it pale or faint, and nothing overlaps.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a sold-out product stands apart on an English dark page', { tags: ['live-model'], session: 'customer' }, async ({ app, browser, screen, agent }) => {
  const main = screen.getByRole('main');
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
    await saveLook(browser, 'en', 'dark');
    await app.open('/cart');
    const line = browser.locator('main .line[data-problem]');
    await expect(line).toContainText('This product is currently unavailable. Remove it from your cart to place your order.');
    // Measured, because the model misses text that overlaps here: the message stands under the product's name.
    expect(await browser.evaluate(() => {
      const [name, note] = ['bdi', '.line-note'].map((one) => document.querySelector(`main .line[data-problem] ${one}`)!.getBoundingClientRect());
      return note.top >= name.bottom;
    })).toBe(true);
    await shown(browser);
    await agent.assert(
      'A shopping cart in English with two products on a dark background. One product shows its price in dollars. The other shows no dollar amount; a message on its line says that it is currently unavailable and has to be removed to place the order. The total equals the price of the first product. All of this text is easy to read, none of it pale or faint, and nothing overlaps.',
      { vision: 'only', timeout: 120_000 },
    );

    await app.open('/checkout');
    await main.getByRole('button', 'Confirm order').tap();
    const refusal = main.getByRole('alert').filter({ hasText: 'Products currently unavailable' });
    await expect(refusal.getByRole('link')).toHaveText(['Order it separately', 'Contact us', /cart/i]);
    expect(await browser.evaluate(() => [...document.querySelectorAll('main [role=alert] a')].map((link) => getComputedStyle(link).textDecorationLine))).toEqual(['underline', 'underline', 'underline']);
    await browser.evaluate(() => document.querySelector('main [role=alert]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await agent.assert(
      'On a dark page, one block with a heading says that products are currently unavailable and names one product. Under the name, short sentences say to remove it from the cart, to order it separately, or to contact the store, and a link leads back to the cart. All text in the block is easy to read, none of it pale or faint, and no line overlaps another.',
      { vision: 'only', timeout: 120_000 },
    );
  } finally {
    await emptyCart(browser);
  }
});
