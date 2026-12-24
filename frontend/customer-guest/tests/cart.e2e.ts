import { expectLimitHint, expectNoLimitHint } from './support/order-limit-hint.ts';
import { checkPurchaseRow } from './support/purchase-row.ts';
import { openCartDatabase } from './support/cart-database.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { addProductToCart, customerRequest, emptyCart } from './support/customer-api.ts';
import { priceChangeTest } from './support/price-change-fixture.ts';
import { toast } from './support/toast.ts';

// Seeded by backend/database/seeders/CatalogSeeder.php. The seeded customer
// starts with no in-progress cart, so after one add the cart holds one item.
const PRODUCT = { name: 'Wooden Box' };
const ADD = '**/api/customers/product-carts';

test('a cart 401 returns to the same product after signing in again', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const customer = credentials.user('customer');
  const signIn = async () => {
    await expect(browser).toHaveURL('/login');
    await main.getByLabel('البريد الإلكتروني').fill(customer.username);
    await main.getByLabel('كلمة المرور').fill(customer.password);
    await main.getByRole('button', 'تسجيل الدخول').tap();
  };
  await app.open('/login');
  await signIn();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible();
  await app.open('/shop');
  await main.getByRole('link', PRODUCT.name).tap();
  const heading = main.getByRole('heading', PRODUCT.name, { level: 1 });
  await expect(heading).toBeVisible();
  const path = await browser.evaluate(() => location.pathname);
  // End the session on the server while the product tab still shows the customer.
  await expect(screen.getByRole('banner').getByRole('button', 'Rama قائمة الحساب')).toBeVisible();
  await customerRequest(browser, '/api/customers/logout', 'POST');
  await customerRequest(browser, '/sanctum/customers/csrf-cookie');
  const [response] = await Promise.all([browser.waitForResponse(ADD), main.getByRole('button', 'أضف للسلة').tap()]);
  expect(response.status).toBe(401);
  await signIn();
  await expect(heading).toBeVisible();
  await expect(browser).toHaveURL(path);
});

// The checkout seed gives this product one contributing branch. Change its
// balance while the page is open, then restore it for the other checkout flows.
test('a drop from five to two refuses four without revealing stock or changing the policy limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const db = openCartDatabase();
  const bowl = db.prepare("SELECT id FROM products WHERE name = 'Limited Quantity Bowl'").get()!;
  const balance = db.prepare('SELECT id, quantity FROM store_stock_balances WHERE product_id = ? AND quantity > 0').get(bowl.id)!;
  const stock = db.prepare('UPDATE store_stock_balances SET quantity = ? WHERE id = ?');
  try {
    stock.run(5, balance.id);
    const [details] = await Promise.all([
      browser.waitForResponse('**/api/customers/products/details'),
      app.open(`/products/${bowl.id}`),
    ]);
    const product = (await details.json()).data.product;
    expect.soft(product).not.toHaveProperty('amount');
    expect.soft(product.in_stock).toBe(true);
    const limit = product.max_quantity;
    const reference = db.prepare("SELECT id FROM products WHERE name = 'Wooden Box'").get()!;
    const detailsResponse = await customerRequest(browser, '/api/customers/products/details', 'POST', { product_id: reference.id });
    expect.soft(limit).toBe(detailsResponse.body.data.product.max_quantity);
    const plus = main.getByRole('button', 'زيادة الكمية');
    await expect(main.getByRole('button', 'أضف للسلة')).toBeEnabled();
    stock.run(2, balance.id);
    for (let i = 1; i < 4; i++) await plus.tap();
    const [refusal] = await Promise.all([browser.waitForResponse(ADD), main.getByRole('button', 'أضف للسلة').tap()]);
    expect(refusal.status).toBe(409);
    expect.soft(await refusal.json()).toEqual({ code: 'insufficient_stock', message: 'The requested quantity exceeds available stock.' });
    const stockNotice = main.getByRole('alert').filter({ hasText: 'الكمية المطلوبة غير متوفرة حالياً. خفّض الكمية أو' });
    await expect(stockNotice).toBeVisible();
    await expect(stockNotice.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', `/contact?product=${bowl.id}`);
    await expect(screen.getByRole('button', 'إغلاق الإشعار')).toHaveCount(0);
    expect.soft(await stockNotice.textContent()).not.toMatch(/\p{Number}/u);
    await expect.soft(plus).toBeEnabled({ timeout: 1000 });
    await expect.soft(main.getByRole('group', 'الكمية')).toContainText('4', { timeout: 1000 });
    await expectNoLimitHint(main);
    for (let i = 4; i < limit; i++) await plus.tap();
    await expect(plus).toBeDisabled();
    await expectLimitHint(main, `تحتاج أكثر من ${limit} قطع؟ تواصل معنا`);
    await main.getByRole('button', 'أضف للسلة').tap();
    await expectNoLimitHint(main);
    expect((await customerRequest(browser, '/api/customers/cart-summary')).body.data.count).toBe(0);
    await addProductToCart(browser, 'Limited Quantity Bowl');
    await app.open('/cart');
    await expect(plus).toBeEnabled();
    await Promise.all([browser.waitForResponse('**/product-carts/plus-one'), plus.tap()]);
    const [increment] = await Promise.all([browser.waitForResponse('**/product-carts/plus-one'), plus.tap()]);
    expect(increment.status).toBe(409);
    await expect(stockNotice).toBeVisible();
    await expect(stockNotice.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', `/contact?product=${bowl.id}`);
    await expect(screen.getByRole('button', 'إغلاق الإشعار')).toHaveCount(0);
    expect.soft(await stockNotice.textContent()).not.toMatch(/\p{Number}/u);
    await expect(plus).toBeEnabled();
    await expectNoLimitHint(main);

    const header = screen.getByRole('banner');
    await header.getByRole('button', /قائمة الحساب/).tap();
    await header.getByRole('radio', 'English').tap();
    const englishNotice = main.getByRole('alert').filter({ hasText: 'The requested quantity is unavailable. Reduce it or' });
    await expect(englishNotice.getByRole('link', 'contact us')).toHaveAttribute('href', `/contact?product=${bowl.id}`);
    expect(await englishNotice.textContent()).not.toMatch(/\p{Number}/u);
    await header.getByRole('radio', 'العربية').tap();
    await browser.keyboard.press('Escape');

    // A saved line can still be reduced after the last unit becomes the new maximum.
    stock.run(1, balance.id);
    await browser.reload();
    await expect(main.getByRole('alert')).toContainText('الحد الأقصى لهذا المنتج في الطلب الواحد هو قطعة واحدة');
    await expect(plus).toHaveCount(0);
    await expect(main.getByRole('button', 'تقليل الكمية')).toHaveCount(0);
    const reduce = main.getByRole('button', 'خفّض الكمية بقطعة');
    const held = Promise.withResolvers<void>();
    await browser.route('**/product-carts/minus-one', async (route) => {
      await held.promise;
      await route.fallback();
    });
    try {
      await reduce.tap();
      // Another decrement at one would delete the saved line.
      await expect(reduce).toBeDisabled({ timeout: 1000 });
    } finally {
      held.resolve();
    }
    await expectLimitHint(main, 'تحتاج أكثر من قطعة؟ تواصل معنا');
    await expect(plus).toHaveCount(0);
    await expect(main.getByRole('button', 'خفّض الكمية بقطعة')).toHaveCount(0);

    // At exactly the available quantity the browser still only knows policy.
    stock.run(5, balance.id);
    await browser.reload();
    await expect(plus).toBeEnabled();
    stock.run(2, balance.id);
    const [accepted] = await Promise.all([browser.waitForResponse('**/product-carts/plus-one'), plus.tap()]);
    expect(accepted.status).toBe(200);
    const body = await accepted.json();
    expect(body.data.product_cart.product.max_quantity).toBe(limit);
    expect(JSON.stringify(body)).not.toMatch(/"(amount|available_quantity)":/);
    await expect(plus).toBeEnabled();
  } finally {
    stock.run(balance.quantity, balance.id);
    db.close();
    await emptyCart(browser);
  }
});

test('a product limit of one also removes the cart stepper when stock is plentiful', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const db = openCartDatabase();
  const limit = db.prepare("UPDATE products SET max_quantity_per_order = ? WHERE name = 'Wall Hanging'");
  await app.open('/');
  try {
    await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
    await addProductToCart(browser, 'Wall Hanging');
    limit.run(1);
    await app.open('/cart');
    await expectLimitHint(main, 'Need more than one piece? Contact us');
    await expect(main.getByRole('button', /زيادة الكمية|تقليل الكمية|Increase quantity|Decrease quantity/)).toHaveCount(0);
    limit.run(3);
    await browser.reload();
    const plus = main.getByRole('button', 'Increase quantity');
    await plus.tap();
    await expect(main).toContainText('×2');
    await plus.tap();
    await expect(plus).toBeDisabled();
    await expectLimitHint(main, 'Need more than 3? Contact us');
  } finally {
    limit.run(3);
    db.close();
    await emptyCart(browser);
  }
});

test('one pending cart request adds the selected maximum once and resets immediately on success', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 390, height: 844 });
  await browser.addInitScript(() => {
    if (location.origin === 'null') return;
    localStorage.setItem('damascene.auth.customer.language.v1', 'en');
    localStorage.setItem('damascene.auth.customer.theme.v1', 'dark');
  });
  await app.open('/shop');
  const [details] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    main.getByRole('link', PRODUCT.name).tap(),
  ]);
  const { id, max_quantity: count } = (await details.json()).data.product;
  const add = main.getByRole('button', 'Add to cart');
  const increase = main.getByRole('button', 'Increase quantity');
  for (let i = 1; i < count; i++) await increase.tap();
  await expect(increase).toBeDisabled();
  await expectLimitHint(main, `Need more than ${count}? Contact us`);
  const posts: unknown[] = [];
  const held = Promise.withResolvers<void>();
  await browser.route(ADD, async (route) => {
    posts.push(JSON.parse(route.request.postData ?? 'null'));
    await held.promise;
    await route.fallback();
  });
  try {
    await expect(add).toBeEnabled();
    await browser.evaluate(() => {
      const button = [...document.querySelectorAll('main button')].find((item) => item.textContent?.trim() === 'Add to cart')!;
      for (let i = 0; i < 2; i++) button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await expect(main.getByRole('button', 'Adding…')).toBeDisabled();
    await expect(main.getByRole('button', 'Adding…')).toHaveAttribute('aria-busy', 'true');
    await expect.poll(() => posts.length).toBe(1);
  } finally {
    held.resolve();
  }
  await expect(main.getByRole('status').filter({ hasText: 'Added to cart.' })).toBeVisible();
  await expectNoLimitHint(main);
  expect(posts).toEqual([{ product_id: id, count }]);
  await expect(main.getByRole('button', 'Decrease quantity')).toBeDisabled({ timeout: 500 });
  await expect(screen.getByRole('banner').getByRole('link', `Cart: ${count} products`)).toHaveText(String(count));
  // Existing cart contents also count toward the cap. A refusal clears the previous success.
  await add.tap();
  await expect(main.getByRole('alert')).toContainText(`Already in your cart: ${count}.`);
  await expectLimitHint(main, `Need more than ${count}? Contact us`);
  await expect(main.getByText('Added to cart.', { exact: false })).toHaveCount(0);
  await increase.tap();
  await expect(main.getByRole('alert')).toHaveCount(0);
  const summary = await customerRequest(browser, '/api/customers/cart-summary');
  expect(summary.body.data).toMatchObject({ items_count: count, products_count: 1, subtotal: 42 * count });
  expect(summary.body.data.product_carts).toHaveLength(1);
  expect(summary.body.data.product_carts[0]).toMatchObject({ product_id: id, count });
  await app.open('/cart');
  await expect.soft(increase).toBeDisabled({ timeout: 1500 });
  await expectLimitHint(main, `Need more than ${count}? Contact us`);
  await main.getByRole('button', 'Proceed to checkout').tap();
  await expect(main.getByRole('heading', 'Checkout')).toBeVisible();
  await expectLimitHint(main, `Need more than ${count}? Contact us`);
  await emptyCart(browser);
});

test('order hints stay readable on product, cart and checkout in both themes', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await emptyCart(browser);
  try {
    await addProductToCart(browser, 'Gift Basket');
    const line = (await customerRequest(browser, '/api/customers/cart-summary')).body.data.product_carts[0];
    for (const theme of ['light', 'dark']) {
      await browser.evaluate((value) => localStorage.setItem('damascene.auth.customer.theme.v1', value), theme);
      for (const path of [`/products/${line.product_id}`, '/cart', '/checkout']) {
        await app.open(path);
        await expectLimitHint(screen.getByRole('main'), 'تحتاج أكثر من قطعة؟ تواصل معنا');
        const samples = await browser.evaluate(() => {
          const hint = document.querySelector('main [role="status"] a[href^="/contact?product="]')!.parentElement!;
          const badge = document.querySelector('main [data-available="true"] > span');
          const canvas = document.createElement('canvas').getContext('2d')!;
          const rgb = (color: string) => {
            canvas.fillStyle = color;
            canvas.fillRect(0, 0, 1, 1);
            return Array.from(canvas.getImageData(0, 0, 1, 1).data).slice(0, 3);
          };
          const luminance = (color: number[]) => {
            const [r, g, b] = color.map((value) => value / 255)
              .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const cart = document.querySelector('main .cart-surface');
          const fields = cart ? [...cart.querySelectorAll('h1, aside h2, input, button, aside bdi')] : [];
          return [hint, ...hint.querySelectorAll('a'), ...(badge ? [badge] : []), ...fields].map((element) => {
            let surface = element;
            while (getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') surface = surface.parentElement!;
            const foreground = rgb(getComputedStyle(element).color);
            const background = rgb(getComputedStyle(surface).backgroundColor);
            const [low, high] = [foreground, background].map(luminance).sort((a, b) => a - b);
            return { foreground, background, ratio: (high + 0.05) / (low + 0.05) };
          });
        });
        console.log(theme, path, samples.map(({ ratio }) => ratio.toFixed(2)).join(', '));
        if (path === '/cart') expect.soft(samples.length).toBeGreaterThan(8);
        else expect.soft(samples.length).toBe(path.startsWith('/products/') ? 3 : 2);
        const darkSurface = theme === 'dark';
        expect.soft(samples[1].foreground).toEqual(darkSurface ? [232, 213, 163] : [127, 90, 26]);
        for (const sample of samples) expect.soft(sample.ratio).toBeGreaterThanOrEqual(4.5);
      }
    }
  } finally {
    await emptyCart(browser);
  }
});

test('the cart follows the header in English and dark mode', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await browser.emulateMedia({ colorScheme: 'light' });
  await app.open('/');
  await emptyCart(browser);
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');
  try {
    await addProductToCart(browser, PRODUCT.name);
    await app.open('/cart');
    await main.getByRole('button', 'تطبيق').tap();
    await expect(main).toContainText('أدخل رمز الكوبون');
    await header.getByRole('button', /قائمة الحساب/).tap();
    await header.getByRole('radio', 'English').tap();
    await header.getByRole('radio', 'Dark').tap();
    await browser.keyboard.press('Escape');
    await expect(main.getByRole('heading', 'Shopping cart')).toBeVisible();
    await expect(main.getByRole('heading', 'Order summary')).toBeVisible();
    await expect(main.getByRole('button', 'Proceed to checkout')).toBeVisible();
    await expect(main).toContainText('Enter a coupon code.');
    await expect(main).toContainText('Total products: 1');
    await expect(main.getByRole('complementary').getByText('Total', { exact: true })).toHaveCount(1);
    await expect(main).toContainText('$42 ×1 = $42');
    await main.getByLabel('Coupon code').fill('NOPE243');
    await main.getByRole('button', 'Apply').tap();
    await expect(main).toContainText('This coupon is invalid or unavailable for your account.');
    const cart = await browser.evaluate(() => {
      const root = document.querySelector('main')!;
      const labels = [...root.querySelectorAll('[title],[aria-label],[alt],[placeholder]')]
        .flatMap(el => ['title', 'aria-label', 'alt', 'placeholder'].map(attr => el.getAttribute(attr)));
      const card = root.querySelector('aside')!;
      const field = card.querySelector('input')!;
      const apply = card.querySelector('div button')!;
      const selector = root.querySelector('button[aria-label="Decrease quantity"]')!.parentElement!;
      const remove = root.querySelector('button[aria-label="Remove product"]')!;
      const lineTotal = [...root.querySelectorAll('span > bdi')]
        .find(el => !el.closest('aside') && el.textContent === '$42')!.parentElement!;
      const centers = [selector, lineTotal, remove].map(el => {
        const { top, height } = el.getBoundingClientRect();
        return top + height / 2;
      });
      return {
        centerSpread: Math.max(...centers) - Math.min(...centers),
        fieldHeight: field.getBoundingClientRect().height,
        applyHeight: apply.getBoundingClientRect().height,
        dir: getComputedStyle(root.querySelector('h1')!).direction,
        copy: [root.textContent, ...labels].join(' '),
        money: [...root.querySelectorAll('bdi')].map(el => el.textContent!).filter(text => text.includes('$')),
        background: getComputedStyle(card).backgroundColor,
        fieldText: getComputedStyle(field).color,
      };
    });
    expect(cart.centerSpread).toBeLessThanOrEqual(1);
    expect(cart.fieldHeight).toBeGreaterThanOrEqual(38);
    expect(cart.applyHeight).toBe(cart.fieldHeight);
    expect(cart.dir).toBe('ltr');
    expect(cart.copy).not.toMatch(/\p{Script=Arabic}|(?![0-9])\p{Decimal_Number}/u);
    expect(cart.money.length).toBeGreaterThanOrEqual(5);
    for (const amount of cart.money) expect(amount).toMatch(/^\$[1-9][0-9]*(?: ×1 = \$42)?$/);
    expect(cart.background).toBe('rgb(37, 43, 74)');
    expect(cart.fieldText).toBe('rgb(231, 224, 211)');
    await main.getByRole('button', 'Remove product').tap();
    const dialog = screen.getByRole('dialog', 'Remove from cart');
    await expect(dialog.getByRole('button', 'Close')).toBeVisible();
    await dialog.getByRole('button', 'Remove').tap();
    await expect(main).toContainText('Your cart is empty');
    await expect(main).toContainText(/Cart total: \$0(?![\d.])/);
  } finally {
    await emptyCart(browser);
  }
});

test('the policy hint opens only the contact page without a reload', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/shop');
  const [details] = await Promise.all([
    browser.waitForResponse('**/api/customers/products/details'),
    main.getByRole('link', PRODUCT.name).tap(),
  ]);
  const { max_quantity: limit, id } = (await details.json()).data.product;
  await expectNoLimitHint(main);
  await expect(main.getByRole('link', 'تواصل معنا')).toHaveCount(0);
  for (let i = 1; i < limit; i++) await main.getByRole('button', 'زيادة الكمية').tap();
  const link = await expectLimitHint(main, `تحتاج أكثر من ${limit} قطع؟ تواصل معنا`);
  const documentStart = await browser.evaluate(() => performance.timeOrigin);
  await link.tap();
  await expect(browser).toHaveURL(`/contact?product=${id}`);
  await expect(main.getByRole('heading', 'تواصل معنا')).toBeVisible();
  expect(await browser.evaluate(() => performance.timeOrigin)).toBe(documentStart);
});

for (const language of ['ar', 'en']) {
  test(`cart rejections in ${language} stay out of the success status`, { session: 'customer' }, async ({ app, browser, screen }) => {
    const english = language === 'en';
    const main = screen.getByRole('main');
    await browser.setViewport(english ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    await browser.addInitScript((lang) => {
      if (location.origin === 'null') return;
      localStorage.setItem('damascene.auth.customer.language.v1', lang);
      localStorage.setItem('damascene.auth.customer.theme.v1', lang === 'ar' ? 'light' : 'dark');
    }, language);
    await app.open('/shop');
    await main.getByRole('link', PRODUCT.name).tap();
    const add = main.getByRole('button', english ? 'Add to cart' : 'أضف للسلة');
    const increase = main.getByRole('button', english ? 'Increase quantity' : 'زيادة الكمية');
    for (const [status, code, field, ar, en] of [
      [422, '', 'count', 'اختر كمية صالحة.', 'Choose a valid quantity.'],
      [422, 'cart_quantity_limit', 'count', 'تتجاوز هذه الكمية الحد المسموح لهذا المنتج في الطلب الواحد.', 'This exceeds the per-order limit for this product.'],
      [422, '', 'product_id', 'لم يعد هذا المنتج متاحاً.', 'This product is no longer available.'],
      [0, '', '', 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.', 'Could not reach the server. Check the connection and try again.'],
      [503, '', '', 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.', 'Something went wrong on the server. Try again shortly.'],
      [409, 'insufficient_stock', '', 'الكمية المطلوبة غير متوفرة حالياً. خفّض الكمية أو', 'The requested quantity is unavailable. Reduce it or'],
      [404, 'product_unavailable', '', 'لم يعد هذا المنتج متاحاً.', 'This product is no longer available.'],
      [409, 'sold_out', '', 'هذا المنتج غير متوفر حالياً، ولكن يمكننا صنعه خصيصاً لك. يستغرق ذلك وقتاً أطول، وقد تصل المدة إلى شهر.', 'This product is currently unavailable, but we can make one especially for you. Crafting it takes longer and can take up to a month.'],
    ] as const) {
      const message = english ? en : ar;
      const held = Promise.withResolvers<void>();
      await browser.route(ADD, async (route) => {
        await held.promise;
        return status === 0 ? route.abort() : route.fulfill({
          status, json: { code, errors: field ? { [field]: ['internal validation'] } : {}, message: 'internal failure' },
        });
      });
      try {
        await add.tap();
        if (field === 'count' && !code) {
          await expect(increase).toBeDisabled();
          await checkPurchaseRow(browser, english ? 'Add to wishlist' : 'أضف للمفضلة', english);
        }
      } finally {
        held.resolve();
      }
      if (field === 'count') {
        await expect(main.getByRole('alert')).toHaveText(message);
        expect.soft(await browser.evaluate(() => {
          const field = document.querySelector('[aria-describedby="quantity-error"] button')!.parentElement!;
          const style = getComputedStyle(field);
          return [style.borderColor === getComputedStyle(document.getElementById('quantity-error')!).color, field.offsetHeight];
        })).toEqual([true, 42]);
        await increase.tap();
        await expect(main.getByRole('alert')).toHaveCount(0);
      } else if (code === 'sold_out') {
        // The page becomes the sold-out product's, and the pressed button's focus moves to the news.
        const offer = main.getByText(message);
        await expect(offer).toBeVisible();
        await expect(offer).toBeFocused();
        await expect(screen.getByRole('button', english ? 'Close' : 'إغلاق الإشعار')).toHaveCount(0);
      } else if (status === 409) {
        const notice = main.getByRole('alert');
        await expect(notice).toContainText(message);
        await expect(notice.getByRole('link', english ? 'contact us' : 'تواصل معنا')).toHaveAttribute('href', /^\/contact\?product=[1-9]\d*$/);
        expect.soft(await notice.textContent()).not.toMatch(/\p{Number}/u);
        await expect(screen.getByRole('button', english ? 'Close' : 'إغلاق الإشعار')).toHaveCount(0);
      } else {
        const notice = toast(screen, message);
        await expect(notice).toBeVisible();
        await expect(main.getByText(message)).toHaveCount(0);
        await notice.getByRole('button', english ? 'Close' : 'إغلاق الإشعار').tap();
        await expect(notice).toHaveCount(0);
      }
      await expect(main.getByText(/أُضيف المنتج|Added to cart|internal/)).toHaveCount(0);
      await browser.unroute(ADD);
    }
    await expect(add).toHaveCount(0);
    await expect(main.getByText(english ? 'Out of stock' : 'غير متوفر', { exact: true })).toBeVisible();
  });
}

test('a product hidden while its page is open gives way to the 404 page after a refused add', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/shop');
  await main.getByRole('link', PRODUCT.name).tap();
  const add = main.getByRole('button', 'أضف للسلة');
  await expect(add).toBeEnabled();
  await browser.route(ADD, (route) => route.fulfill({ status: 404, json: { code: 'product_unavailable', message: 'internal failure' } }));
  await browser.route('**/api/customers/products/details', (route) => route.fulfill({ status: 404, json: { message: 'Product not found.' } }));
  await add.tap();
  await expect(main.getByRole('heading', 'الصفحة غير موجودة')).toBeVisible({ timeout: 10_000 });
  await expect(add).toHaveCount(0);
});

priceChangeTest('a signed-in customer adds a product and opens the cart', { session: 'customer' }, async ({ app, screen, browser, changeProductPrice }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });

  await changeProductPrice(PRODUCT.name, 80);

  // The badge comes from GET /api/customers/cart-summary; the cart starts empty.
  await expect(header.getByRole('link', 'السلة فارغة')).toBeVisible();

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
  await main.getByRole('link', PRODUCT.name).tap();
  await expect(main.getByRole('heading', PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('group', 'سعر المنتج').getByText('$80', { exact: true })).toBeVisible();

  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ أُضيف المنتج إلى السلة')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 60);

  const cartButton = header.getByRole('link', 'السلة: منتج واحد');
  await expect(cartButton).toBeVisible({ timeout: 10_000 });
  await expect(cartButton).toHaveText('1');

  await cartButton.tap();
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('السعر: $60', { exact: true })).toBeVisible();
  await expect(main.getByText('$60', { exact: true }).first()).toBeVisible();
  const desktopLayout = await browser.evaluate(() => ({
    direction: getComputedStyle(document.documentElement).direction,
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(desktopLayout.direction).toBe('rtl');
  expect(desktopLayout.viewportWidth).toBeGreaterThanOrEqual(1024);
  expect(desktopLayout.documentWidth).toBeLessThanOrEqual(desktopLayout.viewportWidth);

  // One cart row, and the summary's checkout button (with its icon) renders without crashing.
  await expect(main.getByRole('button', 'إزالة المنتج')).toHaveCount(1, { timeout: 10_000 });
  await expect(main.getByText(PRODUCT.name).first()).toBeVisible();
  await expect(main.getByRole('button', 'إتمام الطلب')).toBeVisible();
  await expect(cartButton).toHaveText('1');

  await main.getByRole('button', 'إزالة المنتج').tap();
  const removeDialog = screen.getByRole('dialog', 'إزالة من السلة');
  await expect(removeDialog).toBeVisible();
  await expect(removeDialog.getByRole('heading', 'إزالة من السلة')).toBeVisible();
  await expect(removeDialog.getByText('إزالة هذا المنتج من السلة؟')).toBeVisible();
  await removeDialog.getByRole('button', 'إلغاء').tap();
  await expect(removeDialog).toHaveCount(0);
  await main.getByRole('button', 'إزالة المنتج').tap();
  // The window's close X draws no box of its own: the customer app has no global button reset,
  // so the button must clear the browser's native background and border (owner, 2026-12-13).
  await expect(removeDialog.getByRole('button', 'إغلاق')).toBeVisible();
  expect(await browser.evaluate(() => {
    const close = document.querySelector('[role="dialog"] button[aria-label="إغلاق"]');
    if (!close) return 'missing';
    const style = getComputedStyle(close);
    return `${style.backgroundColor} ${style.borderTopWidth}`;
  })).toBe('rgba(0, 0, 0, 0) 0px');
  await removeDialog.getByRole('button', 'إزالة').tap();
  await expect(main.getByText('سلتك فارغة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('إجمالي السلة: $0', { exact: true })).toBeVisible();
  await expect(header.getByRole('link', 'السلة فارغة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'إتمام الطلب')).toHaveCount(0);
});

priceChangeTest('Arabic cart and price review fit on a phone', { session: 'customer' }, async ({ app, screen, browser, changeProductPrice }) => {
  await browser.setViewport({ width: 390, height: 844 });

  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const navigateOnPhone = async (name: string) => {
    await header.getByRole('button', 'فتح القائمة').tap();
    await screen.getByRole('dialog', 'القائمة').getByRole('link', name).tap();
  };

  await app.open('/');
  await header.getByRole('button', 'فتح القائمة').tap();
  const signedInDrawer = screen.getByRole('dialog', 'القائمة');
  await expect(signedInDrawer.getByRole('link', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await signedInDrawer.getByRole('button', 'إغلاق القائمة').tap();

  await changeProductPrice(PRODUCT.name, 80);
  await navigateOnPhone('المتجر');
  await main.getByRole('link', PRODUCT.name).tap();
  await expect(main.getByRole('group', 'سعر المنتج').getByText('$80', { exact: true })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ أُضيف المنتج إلى السلة')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 60);

  await header.getByRole('link', /^السلة: (منتج واحد|منتجان|[1-9]\d* منتجات)$/).tap();
  await expect(main.getByText('السعر: $60', { exact: true })).toBeVisible({ timeout: 10_000 });
  const phoneCartLayout = await browser.evaluate(() => ({
    direction: getComputedStyle(document.documentElement).direction,
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(phoneCartLayout.direction).toBe('rtl');
  expect(phoneCartLayout.viewportWidth).toBe(390);
  expect(phoneCartLayout.documentWidth).toBeLessThanOrEqual(phoneCartLayout.viewportWidth);
  const chatClearance = await browser.evaluate(() => {
    const chat = document.getElementById('chatbot-fab')!.getBoundingClientRect();
    const controls = document.querySelectorAll('main aside input, main aside button');
    return [...controls].map(control => chat.top - control.getBoundingClientRect().bottom);
  });
  expect(Math.min(...chatClearance)).toBeGreaterThan(0);

  await main.getByRole('button', 'إزالة المنتج').tap();
  const removeDialog = screen.getByRole('dialog', 'إزالة من السلة');
  await expect(removeDialog).toBeVisible();
  await removeDialog.getByRole('button', 'إزالة').tap();
  await expect(main.getByText('سلتك فارغة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('إجمالي السلة: $0', { exact: true })).toBeVisible();
  await expect(header.getByRole('link', 'السلة فارغة')).toBeVisible({ timeout: 10_000 });

  await navigateOnPhone('المتجر');
  await main.getByRole('link', PRODUCT.name).tap();
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ أُضيف المنتج إلى السلة')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 55);

  await header.getByRole('link', /^السلة: (منتج واحد|منتجان|[1-9]\d* منتجات)$/).tap();
  await expect(main.getByText('السعر: $55', { exact: true })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إتمام الطلب').tap();
  await expect(main.getByRole('heading', 'إتمام الطلب')).toBeVisible({ timeout: 10_000 });
  const priceReviewCheckbox = main.getByRole('checkbox', 'أوافق على الأسعار المحدثة قبل تأكيد الطلب');
  await expect(priceReviewCheckbox).toBeVisible();
  await expect(priceReviewCheckbox).not.toBeChecked();

  const phoneCheckoutLayout = await browser.evaluate(() => ({
    direction: getComputedStyle(document.documentElement).direction,
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(phoneCheckoutLayout.direction).toBe('rtl');
  expect(phoneCheckoutLayout.viewportWidth).toBe(390);
  expect(phoneCheckoutLayout.documentWidth).toBeLessThanOrEqual(phoneCheckoutLayout.viewportWidth);

  await priceReviewCheckbox.check();
  await expect(main.getByRole('button', 'تأكيد الطلب')).toBeEnabled();
  await main.getByRole('button', 'تأكيد الطلب').tap();
  await expect(main.getByRole('heading', 'شكراً لك! تم تأكيد طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(header.getByRole('link', 'السلة فارغة')).toBeVisible({ timeout: 10_000 });
});

// #243: a synthetic cart for what seeded data cannot show. The line's stored
// product price (80) differs from the current unit price the server quotes (60).
const CART_SUMMARY = '**/api/customers/cart-summary';
type CartLine = Record<string, unknown>;
const cartLine = (overrides: CartLine = {}): CartLine => ({
  id: 9101,
  cart_id: 9100,
  product_id: 1,
  count: 1,
  sum_price: 80,
  current_unit_price: 60,
  current_sum_price: 60,
  price_changed: true,
  in_stock: true,
  quantity_available: true,
  allocations: [],
  product: { id: 1, name: PRODUCT.name, image: '/storage/wooden-box.jpg', price: 80, new_price: 80, old_price: 95 },
  ...overrides,
});
const cartSummary = (lines: CartLine[]) => {
  const subtotal = lines.reduce((sum, line) => sum + Number(line.current_sum_price), 0);
  return {
    data: {
      cart: { id: 9100, coupon_name: null, total_price_before_coupon: subtotal, total_price_after_coupon: subtotal, price_review_required: true },
      count: lines.length,
      items_count: lines.length,
      products_count: lines.length,
      subtotal,
      discount: 0,
      price_review_required: true,
      shipping_cost: 0,
      wrapping_cost: 0,
      total: subtotal,
      product_carts: lines,
    },
  };
};

test('cart increments distinguish product refusals from a missing line', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const plus = main.getByRole('button', 'زيادة الكمية');
  let maximum = 3;
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cartSummary([
    cartLine({ max_quantity: maximum }), cartLine({ id: 9102, max_quantity: maximum }),
  ]) }));
  await app.open('/cart');
  const path = '**/api/customers/product-carts/plus-one';
  for (const [status, code, message] of [
    [422, 'cart_quantity_limit', 'تتجاوز هذه الكمية الحد المسموح لهذا المنتج في الطلب الواحد.'],
    [409, 'sold_out', 'هذا المنتج غير متوفر حالياً.'],
    [404, 'product_unavailable', 'لم يعد هذا المنتج متاحاً.'],
  ] as const) {
    await browser.route(path, (route) => route.fulfill({ status, json: { code, errors: { count: ['internal'] } } }));
    await plus.first().tap();
    const notice = status === 409 ? main.getByRole('alert').filter({ hasText: message }) : toast(screen, message);
    await expect(notice).toBeVisible();
    if (status === 409) await expect(notice.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', '/contact?product=1');
    expect(await notice.textContent()).not.toMatch(/\p{Number}/u);
    await expect.soft(toast(screen, 'هذا المنتج لم يعد في سلتك')).toHaveCount(0);
    await browser.unroute(path);
  }
  // The policy changed while two rows of the same product were already in the cart.
  await browser.route(path, (route) => {
    maximum = 2;
    return route.fulfill({ status: 422, json: { code: 'cart_quantity_limit', max_quantity: maximum, cart_count: 2 } });
  });
  await plus.first().tap();
  await expect(toast(screen, 'الكمية الموجودة في سلتك: 2.')).toBeVisible();
  await expect(plus).toHaveCount(2);
  await expect(plus.first()).toBeDisabled();
  await expect(plus.last()).toBeDisabled();
  await expectLimitHint(main, 'تحتاج أكثر من قطعتين؟ تواصل معنا');
  await browser.reload();
  await expectLimitHint(main, 'تحتاج أكثر من قطعتين؟ تواصل معنا');
});

test('a cart line shows the current unit price, as the order summary does', { session: 'customer' }, async ({ app, browser, screen }) => {
  const line = cartLine();
  const product = { ...(line.product as object), name: 'صندوق خشبي', english_name: PRODUCT.name };
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cartSummary([{ ...line, product }]) }));
  const main = screen.getByRole('main');

  await app.open('/cart');
  await expect(main.getByRole('button', 'إزالة المنتج')).toHaveCount(1, { timeout: 10_000 });
  // The summary already quotes current_unit_price.
  await expect(main.getByText('$60 ×1 = $60', { exact: true })).toBeVisible();
  await expect(main.getByText('السعر: $60', { exact: true })).toBeVisible();
  await expect(main.getByText('السعر: $80')).toHaveCount(0);
  await expect(main.getByText('صندوق خشبي', { exact: true })).toHaveCount(2);
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByText(PRODUCT.name, { exact: true })).toHaveCount(2);
  await expect(main.getByRole('img', PRODUCT.name)).toBeVisible();
  await expect(main).not.toContainText('صندوق خشبي');
});

test('a sold-out line shows no price in the cart or at checkout, and the order waits for its removal', { session: 'customer' }, async ({ app, browser, screen }) => {
  const soldOut = cartLine({
    id: 9103, product_id: 78, current_unit_price: 35, current_sum_price: 35, in_stock: false, quantity_available: false, customer_visible: true,
    product: { id: 78, name: 'إبريق نحاسي', english_name: 'Copper Teapot', image: null, price: 35 },
  });
  // The server leaves the sold-out line out of the totals (CartPriceRecalculationTest).
  const summary = cartSummary([cartLine()]);
  // The same product twice, and one whose product was deleted.
  summary.data.product_carts.push(soldOut, { ...soldOut, id: 9104 }, { ...soldOut, id: 9105, product_id: null, product: null });
  summary.data.price_review_required = false;
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: summary }));
  let orders = 0;
  await browser.route('**/api/customers/checkout', (route) => { orders += 1; return route.fulfill({ status: 500, json: {} }); });
  const main = screen.getByRole('main');

  await app.open('/cart');
  await expect(main.getByText('هذا المنتج غير متوفر حالياً. احذفه من السلة لتأكيد الطلب.')).toHaveCount(3, { timeout: 10_000 });
  const order = main.getByRole('complementary');
  const teapots = order.getByRole('listitem').filter({ hasText: 'إبريق نحاسي' });
  await expect(teapots).toHaveCount(2);
  await expect(teapots.first()).toContainText('غير متوفر حالياً');
  await expect(main).not.toContainText('$35');
  await expect(main.getByText('السعر: $60', { exact: true })).toBeVisible();

  await main.getByRole('button', 'إتمام الطلب').tap();
  await expect(main.getByRole('heading', 'إتمام الطلب')).toBeVisible();
  await expect(teapots.first()).toContainText('غير متوفر حالياً', { timeout: 10_000 });
  await expect(order.getByRole('listitem').filter({ hasText: 'منتج غير متوفر' })).toHaveCount(1);
  await expect(main).not.toContainText('$35');
  await main.getByRole('button', 'تأكيد الطلب').tap();
  // The refusal names each product once and says to remove it, not to lower its quantity. The deleted
  // product cannot be made, so the custom order asks for the teapot alone, in both lines' quantity.
  const refusal = main.getByRole('alert').filter({ has: screen.getByRole('heading', /^(منتجات غير متوفرة حالياً|Products currently unavailable)$/) });
  await expect(refusal.getByRole('listitem')).toHaveText(['إبريق نحاسي', 'منتج غير متوفر']);
  await expect(refusal.getByRole('paragraph')).toHaveText([
    'لإتمام طلبك، أزلها من السلة.',
    'اطلبها على حدة لنصنعها لك، وقد يستغرق ذلك شهراً.',
    'تريد منتجاتك كلها معاً؟ تواصل معنا.',
  ]);
  await expect(refusal.getByRole('link', 'اطلبها على حدة')).toHaveAttribute('href', '/custom-order?product=78&quantity=2');
  await expect(refusal.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', '/contact');
  await expect(refusal).not.toContainText('الكمية');
  expect(orders).toBe(0);
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(refusal.getByRole('paragraph')).toHaveText([
    'Remove them from your cart to complete your order.',
    "Order them separately and we'll make them for you. This can take up to a month.",
    'Want everything together? Contact us.',
  ]);
  await expect(refusal.getByRole('link', 'Order them separately')).toHaveAttribute('href', '/custom-order?product=78&quantity=2');
  await expect(refusal.getByRole('link', 'Contact us')).toHaveAttribute('href', '/contact');
});

test('a cart line whose product is gone still renders', { session: 'customer' }, async ({ app, browser, screen }) => {
  // The server sends product: null for a line whose product was deleted.
  const goneLine = cartLine({ id: 9102, product_id: 77, product: null, sum_price: 50, current_unit_price: 50, current_sum_price: 50, in_stock: false, quantity_available: false, customer_visible: false });
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cartSummary([cartLine(), goneLine]) }));
  const main = screen.getByRole('main');

  await app.open('/cart');
  await expect(main.getByRole('button', 'إزالة المنتج')).toHaveCount(2, { timeout: 10_000 });
  // Its own row and the order summary's.
  await expect(main.getByText('منتج غير متوفر')).toHaveCount(2);
  await expect(main.getByText('السعر: $50')).toHaveCount(0);

  // Nobody can make a deleted product, so checkout only asks to remove it.
  await main.getByRole('button', 'إتمام الطلب').tap();
  await main.getByRole('checkbox', 'أوافق على الأسعار المحدثة قبل تأكيد الطلب').check();
  await main.getByRole('button', 'تأكيد الطلب').tap();
  const refusal = main.getByRole('alert').filter({ hasText: 'منتج غير متوفر' });
  await expect(refusal.getByRole('paragraph')).toHaveText(['لإتمام طلبك، أزله من السلة.', 'تريد منتجاتك كلها معاً؟ تواصل معنا.']);
  await expect(refusal.getByRole('link')).toHaveText(['تواصل معنا']);
});

test('cart images resolve their path as the catalogue does', { session: 'customer' }, async ({ app, browser, screen }) => {
  // A backend URL for the image; resolveImageUrl serves /storage through the app's own origin.
  const line = cartLine({ product: { id: 1, name: PRODUCT.name, image: 'http://backend.invalid/storage/wooden-box.jpg', price: 80, new_price: 80, old_price: 95 } });
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cartSummary([line]) }));
  const main = screen.getByRole('main');

  await app.open('/cart');
  const image = main.getByRole('img', PRODUCT.name);
  await expect(image).toHaveAttribute('src', '/storage/wooden-box.jpg', { timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => document.querySelector<HTMLImageElement>('main img[alt="Wooden Box"]')?.naturalWidth ?? 0), {
    message: 'the cart image never loaded',
  }).toBeGreaterThan(0);
});

test('cart failures show Arabic copy, never the server English', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(screen.getByRole('banner').getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await addProductToCart(browser, PRODUCT.name);
  try {
    await app.open('/cart');
    await expect(main.getByRole('button', 'إزالة المنتج')).toHaveCount(1, { timeout: 10_000 });

    // A code this customer does not have: the server answers 404 «Coupon not found for your account.»
    await main.getByPlaceholder('كوبون الخصم').fill('NOPE243');
    await main.getByRole('button', 'تطبيق').tap();
    await expect.soft(main.getByText('الكوبون غير صالح أو غير متاح لحسابك.')).toBeVisible({ timeout: 10_000 });
    await expect.soft(main).not.toContainText('Coupon not found');

    // Round 2: an unknown code is about the field, so it stays under it; a server failure is a Toast.
    await browser.route('**/api/customers/carts/apply-coupon', (route) => route.fulfill({ status: 500, json: { message: 'Unable to apply coupon right now.' } }));
    await main.getByRole('button', 'تطبيق').tap();
    await expect.soft(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
    await expect.soft(main.getByText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toHaveCount(0);
    await expect.soft(main.getByText('الكوبون غير صالح أو غير متاح لحسابك.')).toHaveCount(0);

    // The line disappeared meanwhile (another tab removed it). Round 2: changing the
    // quantity and removing the line are operations, so their failures are Toasts and the
    // remove dialog closes.
    const gone = 'هذا المنتج لم يعد في سلتك، حدّث الصفحة.';
    const goneLine = { message: 'Product cart row not found for your in progress cart.' };
    await browser.route('**/api/customers/product-carts/plus-one', (route) => route.fulfill({ status: 404, json: goneLine }));
    await browser.route('**/api/customers/product-carts/delete', (route) => route.fulfill({ status: 404, json: goneLine }));
    await main.getByRole('button', 'زيادة الكمية').tap();
    await expect.soft(toast(screen, gone)).toBeVisible({ timeout: 10_000 });
    await expect.soft(main.getByText(gone)).toHaveCount(0);
    await expect.soft(screen.getByText('Product cart row not found')).toHaveCount(0);
    await expect(toast(screen, gone)).toBeHidden({ timeout: 10_000 });

    await main.getByRole('button', 'إزالة المنتج').tap();
    const removeDialog = screen.getByRole('dialog', 'إزالة من السلة');
    await removeDialog.getByRole('button', 'إزالة').tap();
    await expect.soft(toast(screen, gone)).toBeVisible({ timeout: 10_000 });
    await expect.soft(main.getByText(gone)).toHaveCount(0);
    await expect.soft(removeDialog).toBeHidden();
    await expect.soft(main.getByRole('button', 'إزالة المنتج')).toHaveCount(1);
    await expect.soft(screen.getByText('Product cart row not found')).toHaveCount(0);

    // Round 2: a cart that fails to load says so in a card with «إعادة المحاولة».
    await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 500, json: { message: 'Unable to retrieve cart right now.' } }));
    await app.open('/cart');
    const card = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل السلة' });
    await expect(card).toBeVisible({ timeout: 10_000 });
    await expect.soft(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
    await expect.soft(card.getByRole('button', 'إعادة المحاولة')).toBeVisible();
    await expect.soft(main).not.toContainText('Unable to retrieve');
    const header = screen.getByRole('banner');
    await header.getByRole('button', /قائمة الحساب/).tap();
    await header.getByRole('radio', 'English').tap();
    await browser.keyboard.press('Escape');
    const englishCard = main.getByRole('alert').filter({ hasText: 'Could not load your cart' });
    await expect(englishCard).toContainText('Something went wrong on the server. Try again shortly.');
    await browser.unroute(CART_SUMMARY);
    await englishCard.getByRole('button', 'Try again').tap();
    await main.getByRole('button', 'Increase quantity').tap();
    const goneToast = toast(screen, 'This product is no longer in your cart. Refresh the page.');
    await expect(goneToast.getByRole('button', 'Close')).toBeVisible();
  } finally {
    await browser.unrouteAll();
    await emptyCart(browser);
  }
});

test('an applied coupon stays shown and can be removed', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(screen.getByRole('banner').getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await addProductToCart(browser, PRODUCT.name);
  try {
    await app.open('/cart');
    await expect(main.getByRole('button', 'إزالة المنتج')).toHaveCount(1, { timeout: 10_000 });

    // backend/database/seeders/CouponSeeder.php: 10% off for every customer.
    await main.getByPlaceholder('كوبون الخصم').fill('WELCOME10');
    await main.getByRole('button', 'تطبيق').tap();
    await expect(main.getByText('✓ تم تطبيق الكوبون')).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText('الخصم', { exact: true })).toBeVisible();
    const orderSummary = main.getByRole('complementary');
    await expect(orderSummary.getByText('الإجمالي', { exact: true })).toHaveCount(1);
    await expect(orderSummary).toContainText(/المجموع الفرعي[\s\S]+الخصم[\s\S]+الإجمالي/);

    // The success note goes after 2 s; the applied code stays.
    await expect(main.getByText('✓ تم تطبيق الكوبون')).toBeHidden({ timeout: 5_000 });
    await expect(main.getByText('الكوبون المطبّق: WELCOME10')).toBeVisible();

    // It comes from the server's cart, so it is still there when the cart opens again.
    await app.open('/cart');
    await expect(main.getByText('الكوبون المطبّق: WELCOME10')).toBeVisible({ timeout: 10_000 });

    // Round 2: a failed removal is an operation error, a Toast; the code stays applied.
    await browser.route('**/api/customers/carts/remove-coupon', (route) => route.fulfill({ status: 500, json: { message: 'Unable to remove coupon right now.' } }));
    await main.getByRole('button', 'إزالة الكوبون WELCOME10').tap();
    await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toHaveCount(0);
    await expect(main.getByText('الكوبون المطبّق: WELCOME10')).toBeVisible();
    await browser.unroute('**/api/customers/carts/remove-coupon');

    await main.getByRole('button', 'إزالة الكوبون WELCOME10').tap();
    await expect(main.getByText('الكوبون المطبّق: WELCOME10')).toHaveCount(0, { timeout: 10_000 });
    await expect(main.getByText('الخصم', { exact: true })).toHaveCount(0);
    await expect(main.getByPlaceholder('كوبون الخصم')).toBeVisible();
    const summary = await customerRequest(browser, '/api/customers/cart-summary');
    expect(summary.body?.data?.cart?.coupon_name ?? null).toBeNull();
    expect(Number(summary.body?.data?.discount)).toBe(0);
  } finally {
    await emptyCart(browser);
  }
});

// #179: the cart with a stand-in summary, for what a fast server never shows.
const counted = (count: number) => {
  const summary = cartSummary([cartLine({ count, sum_price: 60 * count, current_sum_price: 60 * count, max_quantity: 5 })]);
  return { ...summary, data: { ...summary.data, cart: { ...summary.data.cart, product_carts: summary.data.product_carts } } };
};

test('a quantity press waits for its answer before the next one', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const plus = main.getByRole('button', 'زيادة الكمية');
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: counted(2) }));
  const sent: string[] = [];
  let answer = Promise.withResolvers<{ status: number; json: unknown }>();
  await browser.route(/\/api\/customers\/product-carts\/(plus|minus)-one$/, async (route) => {
    sent.push(route.request.url.split('/').at(-1)!);
    return route.fulfill(await answer.promise);
  });
  const field = () => browser.evaluate(() => {
    const [minus, add] = ['تقليل الكمية', 'زيادة الكمية'].map((label) => document.querySelector<HTMLButtonElement>(`main button[aria-label="${label}"]`)!);
    return {
      busy: add.parentElement!.getAttribute('aria-busy'), waits: [minus, add].map((button) => button.getAttribute('aria-disabled')),
      count: minus.nextElementSibling!.textContent, focused: document.activeElement === add,
    };
  });
  await app.open('/cart');
  await expect(plus).toBeVisible({ timeout: 10_000 });
  await plus.focus();
  // Two presses in the same moment, then one more on each button while the first is being saved.
  await browser.evaluate(() => {
    const add = document.querySelector<HTMLButtonElement>('main button[aria-label="زيادة الكمية"]')!;
    add.click();
    add.click();
  });
  await expect.poll(field).toEqual({ busy: 'true', waits: ['true', 'true'], count: '2', focused: true });
  await browser.keyboard.press('Enter');
  await browser.evaluate(() => document.querySelector<HTMLButtonElement>('main button[aria-label="تقليل الكمية"]')!.click());
  answer.resolve({ status: 200, json: { data: counted(3).data } });
  await expect.poll(field).toEqual({ busy: null, waits: [null, null], count: '3', focused: true });
  expect(sent).toEqual(['plus-one']);

  // A failure ends the wait too, and says so once.
  answer = Promise.withResolvers();
  await browser.keyboard.press('Enter');
  await browser.keyboard.press('Enter');
  answer.resolve({ status: 500, json: {} });
  await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toHaveCount(1);
  await expect.poll(field).toEqual({ busy: null, waits: [null, null], count: '3', focused: true });
  expect(sent).toEqual(['plus-one', 'plus-one']);
});

test('Enter in the coupon field applies the coupon once', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: counted(1) }));
  const codes: string[] = [];
  const held = Promise.withResolvers<void>();
  await browser.route('**/api/customers/carts/apply-coupon', async (route) => {
    codes.push(JSON.parse(route.request.postData!).code);
    await held.promise;
    return route.fulfill({ status: 404, json: { message: 'Coupon not found for your account.' } });
  });
  await app.open('/cart');
  const coupon = main.getByPlaceholder('كوبون الخصم');
  await expect(coupon).toBeVisible({ timeout: 10_000 });
  await coupon.fill('NOPE179');
  await browser.keyboard.press('Enter');
  await expect.poll(() => codes.length).toBe(1);
  await browser.keyboard.press('Enter');
  held.resolve();
  await expect(main.getByText('الكوبون غير صالح أو غير متاح لحسابك.')).toBeVisible({ timeout: 10_000 });
  await expect(coupon).toBeFocused();
  await expect(browser).toHaveURL('/cart');
  expect(codes).toEqual(['NOPE179']);

  // «تطبيق» keeps the focus too.
  const apply = main.getByRole('button', 'تطبيق');
  await apply.focus();
  await browser.keyboard.press('Enter');
  await expect.poll(() => codes.length).toBe(2);
  await expect(main.getByText('الكوبون غير صالح أو غير متاح لحسابك.')).toBeVisible();
  await expect(apply).toBeFocused();
});

test('the checkout arrow points forward in both languages, and an applied coupon has the red bin of a cart line', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const cart = counted(1);
  Object.assign(cart.data, { discount: 6, total: 54 });
  Object.assign(cart.data.cart, { coupon_name: 'WELCOME10', total_price_after_coupon: 54 });
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cart }));
  const read = (checkout: string, coupon: string, line: string) => browser.evaluate((names: string[]) => {
    const [next, bin, remove] = names.map((name) => [...document.querySelectorAll<HTMLElement>('main button')].find((button) => (button.ariaLabel ?? button.textContent) === name)!);
    const look = (button: HTMLElement) => { const { width, height } = button.getBoundingClientRect(); return [width, height, getComputedStyle(button).color, button.textContent, button.querySelector('svg')!.getBoundingClientRect().width]; };
    return { arrow: next.querySelector('svg')!.classList.toString().match(/arrow-(left|right)/)?.[1], bin: look(bin), line: look(remove) };
  }, [checkout, coupon, line]);
  await app.open('/cart');
  await expect(main.getByText('الكوبون المطبّق: WELCOME10')).toBeVisible({ timeout: 10_000 });
  const arabic = await read('إتمام الطلب', 'إزالة الكوبون WELCOME10', 'إزالة المنتج');
  expect(arabic.arrow).toBe('left');
  expect(arabic.bin).toEqual(arabic.line);
  expect(arabic.line.slice(0, 2)).toEqual([34, 34]);
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByText('Applied coupon: WELCOME10')).toBeVisible();
  const english = await read('Proceed to checkout', 'Remove coupon WELCOME10', 'Remove product');
  expect(english.arrow).toBe('right');
  expect(english.bin).toEqual(english.line);
});

test('the header shows an empty cart after its last product goes, also when the server cannot count again', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  await app.open('/');
  await emptyCart(browser);
  try {
    await addProductToCart(browser, PRODUCT.name);
    await app.open('/cart');
    await expect(header.getByRole('link', 'السلة: منتج واحد')).toBeVisible({ timeout: 10_000 });
    const remove = screen.getByRole('main').getByRole('button', 'إزالة المنتج');
    await expect(remove).toBeEnabled();
    await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 500, json: {} }));
    await remove.tap();
    await screen.getByRole('dialog', 'إزالة من السلة').getByRole('button', 'إزالة').tap();
    await expect(header.getByRole('link', 'السلة فارغة')).toBeVisible();
  } finally {
    await emptyCart(browser);
  }
});

test('the cart stays on the screen, and the focus on its button, while it is read again', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const plus = main.getByRole('button', 'زيادة الكمية');
  let next = Promise.resolve();
  let reads = 0;
  await browser.route(CART_SUMMARY, async (route) => {
    reads += 1;
    await next;
    return route.fulfill({ status: 200, json: counted(2) });
  });
  await browser.route('**/api/customers/product-carts/plus-one', (route) => route.fulfill({ status: 409, json: { code: 'insufficient_stock' } }));
  await app.open('/cart');
  await expect(plus).toBeVisible({ timeout: 10_000 });
  await plus.focus();
  const held = Promise.withResolvers<void>();
  next = held.promise;
  const before = reads;
  await browser.keyboard.press('Enter');
  await expect.poll(() => reads).toBeGreaterThan(before);
  try {
    await expect(main.getByText(PRODUCT.name, { exact: true }).first()).toBeVisible();
    await expect(plus).toBeFocused();
  } finally {
    held.resolve();
  }
  await expect(main.getByRole('alert')).toContainText('الكمية المطلوبة غير متوفرة حالياً');
  await expect(plus).toBeFocused();
  await expect(plus).toBeEnabled();
});
