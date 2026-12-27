import { test } from '@e2e-dev/web';
import { expectLimitHint, expectNoLimitHint } from './support/order-limit-hint.ts';
import { openCartDatabase } from './support/cart-database.ts';
import { addProductToCart, customerRequest, emptyCart } from './support/customer-api.ts';
import { credentials, expect } from 'e2e';
import { priceChangeTest } from './support/price-change-fixture.ts';
import { toast } from './support/toast.ts';
import { saveLook } from './support/looks.ts';
import { lines, noteBox } from './support/note-box.ts';

// Seeded by backend/database/seeders/CatalogSeeder.php (new_price 42) and
// CustomerActivitySeeder.php (the demo customer's only address).
const PRODUCT = { name: 'Wooden Box' };
const SEEDED_ADDRESS = /^Bab Touma Street, Damascus, (Syria|سوريا)$/;
const ORDER_NUMBER = /^ORD-\d{8}-\d{4}$/;
const SHIPPING_NOTICE = 'تدفع تكلفة الشحن للمندوب عند الاستلام، منفصلة عن ثمن المنتجات.';
const PRICE_REVIEW_LABEL = 'أوافق على الأسعار المحدثة قبل تأكيد الطلب';
const PRICE_REVIEW_ERROR = 'تغيّرت أسعار السلة. راجع الأسعار الحالية ووافق عليها قبل إتمام الطلب.';

priceChangeTest('a signed-in customer buys a product and finds the order in My orders', { session: 'customer' }, async ({ app, screen, browser, changeProductPrice }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/)).toBeVisible({ timeout: 10_000 });

  await changeProductPrice(PRODUCT.name, 60);

  // Add the product from the shop.
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'المتجر').tap();
  await main.getByRole('link', PRODUCT.name).tap();
  await expect(main.getByRole('heading', PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('group', 'سعر المنتج').getByText('$60', { exact: true })).toBeVisible();
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ أُضيف المنتج إلى السلة')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 55);

  // The current cart quote must show the product's live price.
  await header.getByRole('link', /^السلة: (منتج واحد|منتجان|[1-9]\d* منتجات)$/).tap();
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('السعر: $55', { exact: true })).toBeVisible();
  const desktopCartLayout = await browser.evaluate(() => ({
    direction: getComputedStyle(document.documentElement).direction,
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(desktopCartLayout.direction).toBe('rtl');
  expect(desktopCartLayout.viewportWidth).toBeGreaterThanOrEqual(1024);
  expect(desktopCartLayout.documentWidth).toBeLessThanOrEqual(desktopCartLayout.viewportWidth);

  await main.getByRole('button', 'إتمام الطلب').tap();
  await expect(main.getByRole('heading', 'إتمام الطلب')).toBeVisible({ timeout: 10_000 });

  // The summary comes from GET /api/customers/cart-summary, not mock products.
  await expect(main.getByText(PRODUCT.name, { exact: true })).toBeVisible({ timeout: 10_000 });
  // The recipient is pre-filled from GET /api/customers/profile; the seeded address is selected.
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('Rama', { timeout: 10_000 });
  await expect(browser.locator('select[name="address_choice"] option:checked')).toHaveText(SEEDED_ADDRESS, { timeout: 10_000 });
  await expect(main.getByText('الدفع عند الاستلام')).toBeVisible();
  await expect.soft(main.getByLabel('ملاحظات على الطلب (اختياري)')).toHaveAttribute('placeholder', /^مثلاً: اتصل/);
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByText('Cash on delivery')).toBeVisible();
  await header.getByRole('radio', 'العربية').tap();
  await browser.keyboard.press('Escape');
  await expect(main.getByText(SHIPPING_NOTICE)).toBeVisible();
  // Owner (#298): the summary lists the products like the order invoice and shows one total, with
  // no subtotal or shipping line; the courier is paid on delivery, as the shipping card says.
  await expect(main.getByRole('complementary')).not.toContainText(/الشحن|المجموع الفرعي/);
  await expect(main.getByRole('complementary').getByText('الإجمالي', { exact: true })).toHaveCount(1);
  await expect(main).not.toContainText(/سريع|تغليف|7-12|3-5|أيام|\$35(?!\d)/);
  await expect(main.getByRole('radio', 'شحن عادي')).toBeChecked();
  await expect(main.getByRole('button', 'متابعة إلى الدفع')).toHaveCount(0);
  const priceReviewCheckbox = main.getByRole('checkbox', PRICE_REVIEW_LABEL);
  await expect(priceReviewCheckbox).toBeVisible();
  await expect(priceReviewCheckbox).not.toBeChecked();
  const desktopCheckoutLayout = await browser.evaluate(() => ({
    direction: getComputedStyle(document.documentElement).direction,
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(desktopCheckoutLayout.direction).toBe('rtl');
  expect(desktopCheckoutLayout.viewportWidth).toBeGreaterThanOrEqual(1024);
  expect(desktopCheckoutLayout.documentWidth).toBeLessThanOrEqual(desktopCheckoutLayout.viewportWidth);
  const placeOrderButton = main.getByRole('button', 'تأكيد الطلب');
  await expect(placeOrderButton).toBeDisabled();
  await priceReviewCheckbox.check();
  await expect(main.getByText('الكمية: 1 · $55 للمنتج')).toBeVisible();

  // A second change after review must invalidate that acknowledgement. The page
  // refreshes the quote and asks the customer to review it again.
  await changeProductPrice(PRODUCT.name, 60);
  await placeOrderButton.tap();
  const priceError = toast(screen, PRICE_REVIEW_ERROR);
  await expect(priceError).toBeVisible({ timeout: 10_000 });
  await expect(priceError.getByRole('button')).toHaveCount(1);
  await expect(priceError.getByRole('button', 'إغلاق الإشعار')).toBeVisible();
  await expect(main.getByText(PRICE_REVIEW_ERROR)).toHaveCount(0);
  await expect(priceReviewCheckbox).not.toBeChecked();
  await expect(main.getByText('الكمية: 1 · $60 للمنتج')).toBeVisible();
  await priceReviewCheckbox.check();

  await expect(main.getByRole('complementary')).toContainText(/الإجمالي\s*\$60(?![\d.])/);
  const total = '$60';

  // Send an unsupported method to the real checkout. There is no editable payment field.
  const checkout = '**/api/customers/checkout';
  await browser.route(checkout, (route) => route.continue({
    postData: JSON.stringify({ ...JSON.parse(route.request.postData!), payment_method: 'credit_card' }),
  }));
  const refused = browser.waitForResponse(checkout);
  await placeOrderButton.tap();
  expect((await refused).status).toBe(422);
  const paymentError = toast(screen, 'طريقة الدفع غير متاحة، حدّث الصفحة ثم أعد المحاولة.');
  await expect(paymentError).toBeVisible();
  await expect(paymentError.getByRole('button')).toHaveCount(1);
  await paymentError.getByRole('button', 'إغلاق الإشعار').tap();
  await browser.unroute(checkout);

  // POST /api/customers/checkout.
  await placeOrderButton.tap();

  // The confirmation shows the order the backend returned.
  await expect(main.getByRole('heading', 'شكراً لك! تم تأكيد طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const orderNumberText = main.getByText(ORDER_NUMBER);
  await expect(orderNumberText).toBeVisible();
  const orderNumber = (await orderNumberText.textContent())!.trim();
  await expect(main.getByRole('list', 'منتجات الطلب').getByText(`${PRODUCT.name} × 1`)).toBeVisible();
  await expect(main.getByRole('region', 'تفاصيل الطلب').getByText(total, { exact: true })).toHaveCount(2);
  await expect(main.getByText('تُدفع للمندوب عند الاستلام')).toBeVisible();
  await expect(main.getByText('الدفع عند الاستلام', { exact: true })).toBeVisible();

  // The cart is now empty, and the header badge says so.
  await expect(header.getByRole('link', 'السلة فارغة')).toBeVisible({ timeout: 10_000 });

  // The new order is in My orders.
  await app.open('/orders');
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });
  const viewOrder = main.getByRole('button', `عرض الطلب ${orderNumber}`);
  await expect(viewOrder).toBeVisible({ timeout: 10_000 });
  await viewOrder.tap();
  await expect(main.getByRole('heading', `الطلب ${orderNumber}`)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'المنتجات').getByText(PRODUCT.name)).toBeVisible();
  await expect(main.getByText('الدفع عند الاستلام')).toBeVisible();
  await expect(main.getByRole('list', 'مراحل الطلب: جديد').getByRole('listitem').first()).toHaveAttribute('aria-current', 'step');

  // «طلباتي» shows the same total as the cart, the checkout and the confirmation.
  const receipt = main.getByRole('region', 'الملخص');
  await expect(receipt.getByText(total, { exact: true })).toHaveCount(2);
  await expect(receipt.getByText(/^(الشحن|التغليف)$/)).toHaveCount(0);
  await expect(main.getByText('ل.س', { exact: false })).toHaveCount(0);

  // The account page's latest orders keep the same merchandise total.
  await header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/).tap();
  await header.getByRole('link', 'حسابي').tap();
  const latest = main.getByRole('region', 'آخر الطلبات').getByRole('listitem').filter({ hasText: orderNumber });
  await expect(latest).toHaveCount(1, { timeout: 10_000 });
  await expect(latest.getByText(total, { exact: true })).toBeVisible();
});

test('a customer reviews an inventory shortage, adjusts the quantity, and confirms the order', async ({ app, screen, browser }) => {
  const customer = credentials.user('stockCheckout');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'الدخول قائمة الحساب').tap();
  await header.getByRole('link', 'تسجيل الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', /^(?!الدخول ).+ قائمة الحساب$/)).toBeVisible({ timeout: 10_000 });

  await header.getByRole('link', /^السلة/).tap();
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible();
  const productLine = main.getByRole('listitem').filter({ hasText: 'Limited Quantity Bowl' });
  await expect(productLine).toContainText('Limited Quantity Bowl');
  const cartShortage = main.getByRole('status').filter({ hasText: 'الكمية المطلوبة غير متوفرة حالياً' });
  const digits = /\p{Number}/u;
  await expect(cartShortage).toBeVisible();
  await expect(cartShortage).toContainText('الكمية المطلوبة غير متوفرة حالياً');
  expect.soft(await cartShortage.textContent()).not.toMatch(digits);
  const contact = cartShortage.getByRole('link', 'تواصل معنا');
  await expect(contact).toHaveAttribute('href', /^\/contact\?product=[1-9]\d*$/);
  const contactUrl = (await contact.getAttribute('href'))!;
  await expectNoLimitHint(main);

  await main.getByRole('button', 'إتمام الطلب').tap();
  await expect(main.getByRole('heading', 'إتمام الطلب')).toBeVisible();
  await expect(main.getByText(SHIPPING_NOTICE)).toBeVisible();
  await expect(main.getByRole('complementary').getByText('$475').first()).toBeVisible();
  const [refusal] = await Promise.all([browser.waitForResponse('**/api/customers/checkout'), main.getByRole('button', 'تأكيد الطلب').tap()]);
  expect(refusal.status).toBe(409);
  expect.soft(JSON.stringify(await refusal.json())).not.toMatch(/"(available_quantity|requested_quantity|amount)":/);
  const conflict = main.getByRole('alert').filter({ hasText: 'Limited Quantity Bowl' });
  await expect(conflict).toBeVisible({ timeout: 10_000 });
  await expect(conflict).toContainText('الكمية المطلوبة غير متوفرة حالياً');
  expect.soft(await conflict.textContent()).not.toMatch(digits);
  const shortage = toast(screen, 'تعذّر تأكيد الطلب لأن بعض الكميات لم تعد متاحة.');
  await expect.soft(shortage).toHaveCount(0, { timeout: 500 });
  await expect.soft(conflict.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', contactUrl, { timeout: 1000 });
  await expectNoLimitHint(main);
  await header.getByRole('button', / قائمة الحساب$/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(conflict).toContainText('Back to cart and choose a quantity');
  await expect(conflict).toContainText('The requested quantity is unavailable.');
  await expect.soft(conflict.getByRole('link', 'contact us')).toHaveAttribute('href', contactUrl, { timeout: 1000 });
  expect.soft(await conflict.textContent()).not.toMatch(digits);
  await header.getByRole('radio', 'العربية').tap();
  await browser.keyboard.press('Escape');

  await main.getByRole('button', 'العودة للسلة واختيار الكمية').tap();
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible();

  const decreaseQuantity = main.getByRole('button', 'تقليل الكمية');
  await decreaseQuantity.tap();
  await expect(browser.locator('main button[aria-label="تقليل الكمية"] + bdi')).toHaveText('4');
  await expect(cartShortage).toBeVisible();
  expect.soft(await cartShortage.textContent()).not.toMatch(digits);
  await decreaseQuantity.tap();
  await expect(cartShortage).toHaveCount(0);
  await decreaseQuantity.tap();

  await main.getByRole('button', 'إتمام الطلب').tap();
  await expect(main.getByRole('heading', 'إتمام الطلب')).toBeVisible();
  await header.getByRole('button', / قائمة الحساب$/).tap();
  await header.getByRole('radio', 'English').tap();
  await browser.keyboard.press('Escape');
  await expect(browser.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(main.getByRole('radio', 'Standard shipping')).toBeChecked();
  await expect(main.getByText('Pay the courier for shipping on delivery, separately from the price of the products.')).toBeVisible();
  await expect(main.getByRole('complementary')).not.toContainText(/Shipping|Subtotal/);
  await expect(main).not.toContainText(/express|wrapping|packaging|days|تغليف|سريع|\$35(?!\d)/i);
  await expect(main.getByText('Quantity: 2 · $95 each')).toBeVisible();

  await expect(main.getByRole('complementary')).toContainText(/Total\s*\$190(?![\d.])/);
  const total = '$190';
  await main.getByRole('button', 'Confirm order').tap();

  await expect(main.getByRole('heading', 'Thank you! Your order is confirmed', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('list', 'Order products').getByText('Limited Quantity Bowl × 2')).toBeVisible();
  await expect(main.getByText('Pay the courier on delivery')).toBeVisible();
  await expect(main.getByText(total, { exact: true })).toHaveCount(2);
});

// Pressed before the profile was in, the button called the empty name and phone wrong, and the messages stayed
// under the fields when the profile filled them (first GitHub run of #398).
test('the order waits for the saved name and phone, and still goes on when they cannot load', { session: 'customer' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');
  const confirm = main.getByRole('button', 'تأكيد الطلب');
  await app.open('/');
  await emptyCart(browser);
  await addProductToCart(browser, PRODUCT.name);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await browser.route('**/api/customers/profile', async (route) => { await held; await route.continue(); });
  await app.open('/checkout');
  await expect(main.getByRole('complementary')).toContainText(PRODUCT.name);
  await expect(main.getByRole('combobox', 'عنوان التوصيل')).not.toHaveValue('');
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('');
  await expect(confirm).toBeDisabled();
  release();
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('Rama');
  await expect(confirm).toBeEnabled();
  await browser.unroute('**/api/customers/profile');

  // Without the profile the customer types the three fields.
  await browser.route('**/api/customers/profile', (route) => route.fulfill({ status: 500, json: { message: 'Server error.' } }));
  await app.open('/checkout');
  await expect(confirm).toBeEnabled({ timeout: 10_000 });
  await confirm.tap();
  await expect(main.getByText('يرجى إدخال الاسم الأول')).toBeVisible();
  await browser.unroute('**/api/customers/profile');
  await emptyCart(browser);
});

test('checkout reports every product over its limit and offers help once per product', { session: 'customer' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await emptyCart(browser);
  const db = openCartDatabase();
  try {
    for (const name of ['Wall Hanging', 'Copper Tray']) await addProductToCart(browser, name);
    const cart = async () => (await customerRequest(browser, '/api/customers/cart-summary')).body.data.product_carts;
    // A cart from before one product had one line (#419) can still hold two.
    db.prepare(`INSERT INTO product_carts (cart_id, product_id, count, sum_price, created_at, updated_at)
      SELECT cart_id, product_id, count, sum_price, created_at, updated_at FROM product_carts WHERE id = ?`)
      .run((await cart()).find((line: { product: { name: string } }) => line.product.name === 'Wall Hanging').id);
    const lines = await cart();
    const products = new Map<string, typeof lines[number]>();
    for (const line of lines) products.set(line.product.name, line);
    expect(products.size).toBe(2);
    for (const [name, line] of products) {
      const count = line.max_quantity + (name === 'Wall Hanging' ? 0 : 1);
      db.prepare('UPDATE product_carts SET count = ?, sum_price = ? * sum_price WHERE id = ?').run(count, count, line.id);
    }
    await app.open('/checkout');
    const [response] = await Promise.all([browser.waitForResponse('**/api/customers/checkout'), main.getByRole('button', 'تأكيد الطلب').tap()]);
    expect(response.status).toBe(422);
    const alert = main.getByRole('alert');
    for (const [name, line] of products) {
      const warning = `الحد الأقصى لهذا المنتج في الطلب الواحد هو ${line.max_quantity} قطع.`;
      await expect(alert.getByRole('listitem').filter({ hasText: name })).toContainText(warning);
      const affected = main.getByRole('listitem').filter({ hasText: name }).filter({ hasText: warning });
      // One entry in the refusal, plus each separate cart line in the receipt.
      await expect(affected).toHaveCount(name === 'Wall Hanging' ? 3 : 2);
      const link = await expectLimitHint(affected, `تحتاج أكثر من ${line.max_quantity} قطع؟ تواصل معنا`);
      await expect(link).toHaveAttribute('href', `/contact?product=${line.product_id}`);
    }
    await expect(main.getByRole('link', 'تواصل معنا')).toHaveCount(2);
  } finally {
    db.close();
    await emptyCart(browser);
  }
});

test('a saved cart above the new order limit survives checkout refusal and can be lowered', { session: 'customer' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');
  await app.open('/');
  await emptyCart(browser);
  await addProductToCart(browser, PRODUCT.name);
  const summary = async () => (await customerRequest(browser, '/api/customers/cart-summary')).body.data;
  const line = (await summary()).product_carts[0];
  // Simulate a line saved before the global limit was lowered.
  const limit = line.max_quantity;
  const excess = limit + 1;
  const db = openCartDatabase();
  try {
    db.prepare('UPDATE product_carts SET count = ?, sum_price = ? * sum_price WHERE id = ?').run(excess, excess, line.id);
    await app.open('/cart');
    const count = browser.locator('main button[aria-label="تقليل الكمية"] + bdi');
    await expect(count).toHaveText(String(excess));
    const warning = main.getByText(`الحد الأقصى لهذا المنتج في الطلب الواحد هو ${limit} قطع.`);
    await expect.soft(warning).toBeVisible({ timeout: 1000 });
    await expect.soft(main.getByRole('button', 'زيادة الكمية')).toBeDisabled({ timeout: 1000 });
    await expectLimitHint(main, `تحتاج أكثر من ${limit} قطع؟ تواصل معنا`);
    await main.getByRole('button', 'إتمام الطلب').tap();
    const [response] = await Promise.all([browser.waitForResponse('**/api/customers/checkout'), main.getByRole('button', 'تأكيد الطلب').tap()]);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: 'cart_quantity_limit', max_quantity: limit });
    expect((await summary()).count).toBe(excess);
    const alert = main.getByRole('alert');
    await expect(alert).toContainText(`الحد الأقصى لهذا المنتج في الطلب الواحد هو ${limit} قطع.`);
    await expectLimitHint(main, `تحتاج أكثر من ${limit} قطع؟ تواصل معنا`);
    await header.getByRole('button', / قائمة الحساب$/).tap();
    await header.getByRole('radio', 'English').tap();
    await expect(alert).toContainText(`The per-order limit for this product is ${limit} pieces.`);
    await expectLimitHint(main, `Need more than ${limit}? Contact us`);
    await header.getByRole('radio', 'العربية').tap();
    await browser.keyboard.press('Escape');
    await main.getByRole('button', 'العودة للسلة واختيار الكمية').tap();
    await main.getByRole('button', 'تقليل الكمية').tap();
    await expect(count).toHaveText(String(limit));
    await expect(warning).toHaveCount(0);
    await expect(main.getByRole('button', 'زيادة الكمية')).toBeDisabled();
    await expectLimitHint(main, `تحتاج أكثر من ${limit} قطع؟ تواصل معنا`);
  } finally {
    db.close();
    await emptyCart(browser);
  }
});

// Owner, 23 Dec 2026: the payment method alone on its line, then the sentence whole on the next.
for (const [language, title, sentence] of [
  ['ar', 'الدفع عند الاستلام', 'تدفع ثمن طلبك نقداً عند وصوله إليك.'],
  ['en', 'Cash on delivery', 'Pay in cash when your order arrives.'],
] as const) {
  test(`the payment box takes two lines at every width (${language})`, { session: 'customer' }, async ({ app, browser, screen }) => {
    await app.open('/');
    await emptyCart(browser);
    await addProductToCart(browser, PRODUCT.name);
    await saveLook(browser, language, 'light');
    try {
      for (const width of [1280, 390, 360]) {
        await browser.setViewport({ width, height: 844 });
        await app.open('/checkout');
        await expect(screen.getByRole('main').getByText(title, { exact: true })).toBeVisible({ timeout: 10_000 });
        const box = await browser.evaluate(async (label: string) => {
          await document.fonts.ready;
          const name = [...document.querySelectorAll('main section strong')].find((item) => item.textContent === label)!;
          const lines = new Map<number, string>();
          const texts = document.createTreeWalker(name.parentElement!, NodeFilter.SHOW_TEXT);
          for (let text = texts.nextNode(); text; text = texts.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(text);
            for (const line of range.getClientRects()) lines.set(Math.round(line.top), text.textContent!);
          }
          return { lines: [...lines.values()], wider: document.documentElement.scrollWidth > window.innerWidth };
        }, title);
        expect(box, `at ${width}px`).toEqual({ lines: [title, sentence], wider: false });
      }
    } finally {
      await emptyCart(browser);
    }
  });
}

// Owner, 23 Dec 2026: the box takes one line until the customer writes, as «ملاحظتك» does on a wholesale request.
const NOTE_BOX = [
  { language: 'ar', word: 'سطر', label: 'ملاحظات على الطلب (اختياري)', confirm: 'تأكيد الطلب', error: 'الملاحظات غير صالحة', long: 'اتصل بي قبل التوصيل بساعة من فضلك. ' },
  { language: 'en', word: 'Line', label: 'Order notes (optional)', confirm: 'Confirm order', error: 'Check the order notes.', long: 'Please call me one hour before delivery. ' },
] as const;

for (const { language, word, label, confirm, error, long } of NOTE_BOX) {
  test(`the order notes box grows with its text and keeps it when the order is refused (${language})`, { session: 'customer' }, async ({ app, browser, screen }) => {
    const main = screen.getByRole('main');
    const note = main.getByLabel(label);
    const checkout = '**/api/customers/checkout';
    const expectLines = async (count: number, scrolls = false) => {
      const box = await noteBox(browser, 'note', word);
      expect(Math.abs(box.lines - count), `${count} lines: ${JSON.stringify(box)}`).toBeLessThanOrEqual(0.1);
      expect(box.scrolls).toBe(scrolls);
    };
    await app.open('/');
    await emptyCart(browser);
    await addProductToCart(browser, PRODUCT.name);
    await saveLook(browser, language, 'light');
    try {
      for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
        await browser.setViewport(viewport);
        await app.open('/checkout');
        await expect(note).toBeVisible({ timeout: 10_000 });
        await expectLines(1);
        await note.fill(lines(3, word));
        await expectLines(3);
        await note.fill(lines(12, word));
        await expectLines(8, true);
        await note.fill('');
        await expectLines(1);
      }

      // The same text needs more lines on a phone than on a computer, and none may be hidden.
      await note.fill(long.repeat(4).trim());
      const phone = await noteBox(browser, 'note', word);
      expect(phone.lines).toBeGreaterThan(1.9);
      expect(phone.scrolls).toBe(false);
      await browser.setViewport({ width: 1280, height: 900 });
      await expect.poll(async () => (await noteBox(browser, 'note', word)).lines).toBeLessThan(phone.lines - 0.9);
      await browser.setViewport({ width: 390, height: 844 });
      await expect.poll(async () => (await noteBox(browser, 'note', word)).height).toBe(phone.height);
      expect((await noteBox(browser, 'note', word)).scrolls).toBe(false);

      // The server refuses a note that is not text, and the page names the field.
      await note.fill(lines(3, word));
      await browser.route(checkout, (route) => route.continue({
        postData: JSON.stringify({ ...JSON.parse(route.request.postData!), note: [lines(3, word)] }),
      }));
      const refused = browser.waitForResponse(checkout);
      await main.getByRole('button', confirm).tap();
      expect((await refused).status).toBe(422);
      await expect(main.getByRole('alert').filter({ hasText: error })).toBeVisible();
      await expect(note).toHaveValue(lines(3, word));
      await expectLines(3);
    } finally {
      await browser.unroute(checkout);
      await emptyCart(browser);
    }
  });
}

// #243: the add-address form inside the checkout shows Arabic copy for the server's 422.
test('the checkout address form shows Arabic copy when the server refuses the address', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // One line in the cart, so the checkout shows its form; the address request stays real.
  await browser.route('**/api/customers/cart-summary', (route) => route.fulfill({ status: 200, json: { data: {
    cart: { id: 9200, coupon_name: null, total_price_before_coupon: 42, total_price_after_coupon: 42 },
    items_count: 1, products_count: 1, subtotal: 42, discount: 0, price_review_required: false, shipping_cost: 0, wrapping_cost: 0, total: 42,
    product_carts: [{ id: 9201, product_id: 1, count: 1, sum_price: 42, current_unit_price: 42, current_sum_price: 42, in_stock: true, quantity_available: true,
      product: { id: 1, name: PRODUCT.name, image: '/storage/wooden-box.jpg', new_price: 42 } }],
  } } }));

  await app.open('/checkout');
  await expect(browser.locator('select[name="address_choice"] option:checked')).toHaveText(SEEDED_ADDRESS, { timeout: 10_000 });
  await main.getByLabel('عنوان التوصيل').selectOption('+ إضافة عنوان جديد');
  await main.getByLabel('الشارع').fill('Straight Street');
  await main.getByLabel('المدينة').fill('Damascus');
  await main.getByLabel('الرمز البريدي').fill('1'.repeat(256));
  await main.getByRole('combobox', 'البلد').selectOption('سوريا');
  await main.getByRole('button', 'حفظ العنوان').tap();

  await expect(main.getByText('الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByLabel('الرمز البريدي')).toHaveAttribute('aria-invalid', 'true');
  await expect(main).not.toContainText('Validation failed');

  const header = screen.getByRole('banner');
  await header.getByRole('button', / قائمة الحساب$/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByText('Shorten the postal code and try again.')).toBeVisible();
  await expect(main.getByRole('combobox', 'Country')).toHaveValue('SY');
  await expect(main.getByLabel('Postal code')).toHaveAttribute('aria-invalid', 'true');
  await header.getByRole('radio', 'العربية').tap();
  await browser.keyboard.press('Escape');

  // Round 2: a save failure that names no field is an operation error, a Toast.
  await browser.route('**/api/customers/addresses', (route) => (route.request.method === 'POST'
    ? route.fulfill({ status: 500, json: { message: 'Unable to store address right now.' } })
    : route.fallback()));
  await main.getByLabel('الرمز البريدي').fill('12345');
  await main.getByRole('button', 'حفظ العنوان').tap();
  await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toHaveCount(0);
  await expect(main.getByText('الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.')).toHaveCount(0);
  await expect(screen.getByText('Unable to store')).toHaveCount(0);

  await header.getByRole('button', / قائمة الحساب$/).tap();
  await header.getByRole('radio', 'English').tap();
  await browser.keyboard.press('Escape');
  await main.getByRole('button', 'Save address').tap();
  const failure = toast(screen, 'Something went wrong on the server. Try again shortly.');
  await expect(failure.getByRole('button', 'Close')).toBeVisible();
  await expect(failure.getByRole('button')).toHaveCount(1);
});

// #179: the checkout with a stand-in cart and addresses, for what the seeded customer cannot show.
const SUMMARY = '**/api/customers/cart-summary';
const ADDRESSES = '**/api/customers/addresses';
const cartOf42 = (charges: { discount: number; total: number } = { discount: 0, total: 42 }) => ({ data: {
  cart: { id: 9200, coupon_name: charges.discount ? 'WELCOME10' : null, total_price_before_coupon: 42, total_price_after_coupon: charges.total },
  items_count: 1, products_count: 1, subtotal: 42, ...charges, price_review_required: false, shipping_cost: 0, wrapping_cost: 0,
  payment_method: 'cash_on_delivery', payment_method_label: 'الدفع عند الاستلام', payment_method_label_en: 'Cash on delivery',
  product_carts: [{ id: 9201, product_id: 1, count: 1, sum_price: 42, current_unit_price: 42, current_sum_price: 42, in_stock: true, quantity_available: true, max_quantity: 10,
    product: { id: 1, name: PRODUCT.name, image: '/storage/wooden-box.jpg', new_price: 42 } }],
} });
const savedAddress = (street: string) => ({ id: 9301, street, city: 'Damascus', zip_code: '12345', country: 'SY', is_domestic: true });

test('on a phone the customer meets the total, then the payment, then the confirm button', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  const read = () => browser.evaluate(() => {
    const all = (selector: string, text: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((item) => item.textContent?.trim() === text)!;
    const parts = {
      details: all('main :is(h2, h3)', 'معلومات الشحن'), method: all('main :is(h2, h3)', 'طريقة الشحن'), summary: all('main :is(h2, h3)', 'ملخص الطلب'),
      total: all('main aside span', 'الإجمالي'), payment: all('main :is(h2, h3)', 'طريقة الدفع'), confirm: all('main button', 'تأكيد الطلب'),
    };
    const names = Object.keys(parts) as (keyof typeof parts)[];
    const inPage = [...names].sort((a, b) => (parts[a].compareDocumentPosition(parts[b]) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const box = (name: keyof typeof parts) => parts[name].getBoundingClientRect();
    return {
      inPage,
      downTheScreen: [...names].sort((a, b) => box(a).top - box(b).top),
      columns: { payment: box('payment').right === box('details').right, summaryBeside: box('summary').right < box('details').left, summaryTop: Math.round(box('summary').top - box('details').top) },
      wider: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  const order = ['details', 'method', 'summary', 'total', 'payment', 'confirm'];
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/checkout');
  await expect(main.getByRole('button', 'تأكيد الطلب')).toBeEnabled({ timeout: 10_000 });
  const phone = await read();
  expect(phone.downTheScreen).toEqual(order);
  expect(phone.inPage).toEqual(order);
  expect(phone.wider).toBe(false);
  // Further down the summary scrolls away with the page. Held at the top, it would cover the payment.
  await browser.evaluate(() => [...document.querySelectorAll('main button')].find((item) => item.textContent?.trim() === 'تأكيد الطلب')!.scrollIntoView({ block: 'end', behavior: 'instant' }));
  expect((await read()).downTheScreen).toEqual(order);
  expect(await browser.evaluate(() => {
    const payment = [...document.querySelectorAll('main :is(h2, h3)')].find((item) => item.textContent?.trim() === 'طريقة الدفع')!;
    return document.querySelector('main aside')!.getBoundingClientRect().bottom <= payment.getBoundingClientRect().top;
  })).toBe(true);

  // On a computer the summary stays beside the form, level with its first card.
  await browser.setViewport({ width: 1440, height: 900 });
  await browser.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const wide = await read();
  expect(wide.inPage).toEqual(order);
  expect(wide.columns).toEqual({ payment: true, summaryBeside: true, summaryTop: 0 });
});

test('a coupon shows the price before it and the discount at checkout', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42({ discount: 4.2, total: 37.8 }) }));
  await app.open('/checkout');
  const summary = screen.getByRole('main').getByRole('complementary');
  await expect(summary).toContainText(/المجموع الفرعي\s*\$42(?![\d.])\s*الخصم\s*−\$4\.20\s*الإجمالي\s*\$37\.80/, { timeout: 10_000 });
});

test('the checkout loads its addresses and summary again when one of them fails', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const confirm = main.getByRole('button', 'تأكيد الطلب');
  let down = true;
  await browser.route(SUMMARY, (route) => route.fulfill(down ? { status: 500, json: {} } : { status: 200, json: cartOf42() }));
  await browser.route(ADDRESSES, (route) => (down ? route.fulfill({ status: 500, json: {} }) : route.fallback()));
  await app.open('/checkout');
  const addresses = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل العناوين' });
  const summary = main.getByRole('complementary').getByRole('alert').filter({ hasText: 'تعذّر تحميل ملخص الطلب' });
  await expect(addresses.getByRole('button', 'إعادة المحاولة')).toBeVisible({ timeout: 10_000 });
  await expect(summary.getByRole('button', 'إعادة المحاولة')).toBeVisible();
  await expect(confirm).toBeDisabled();
  down = false;
  await addresses.getByRole('button', 'إعادة المحاولة').tap();
  await expect(browser.locator('select[name="address_choice"] option:checked')).toHaveText(SEEDED_ADDRESS, { timeout: 10_000 });
  await summary.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('complementary')).toContainText(/الإجمالي\s*\$42(?![\d.])/, { timeout: 10_000 });
  await expect(main.getByRole('alert')).toHaveCount(0);
  await expect(confirm).toBeEnabled();
});

test('the confirm button says why it waits while a new address is not saved', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const reason = 'احفظ العنوان أولاً لتأكيد الطلب';
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  await browser.route(ADDRESSES, (route) => route.fulfill(route.request.method === 'POST'
    ? { status: 201, json: { data: { address: savedAddress('Straight Street') } } }
    : { status: 200, json: { data: { addresses: [] } } }));
  await app.open('/checkout');
  await expect(main.getByText(reason, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'تأكيد الطلب')).toBeDisabled();
  await expect(main.getByRole('button', 'تأكيد الطلب')).toHaveAttribute('aria-describedby', /.+/);
  expect(await browser.evaluate(() => {
    const confirm = [...document.querySelectorAll('main button')].find((button) => button.textContent === 'تأكيد الطلب')!;
    return document.getElementById(confirm.getAttribute('aria-describedby') ?? '')?.textContent;
  })).toBe(reason);
  await main.getByLabel('الشارع').fill('Straight Street');
  await main.getByLabel('المدينة').fill('Damascus');
  await main.getByLabel('الرمز البريدي').fill('12345');
  await main.getByRole('button', 'حفظ العنوان').tap();
  await expect(main.getByText(reason)).toHaveCount(0, { timeout: 10_000 });
  await expect(main.getByRole('button', 'تأكيد الطلب')).toBeEnabled();
});

test('a phone moves to the first field that needs a correction', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const checkout = '**/api/customers/checkout';
  // Where the customer is after a press: the field in focus, once the page has scrolled to it.
  const expectFocus = (name: string) => expect.poll(() => browser.evaluate(() => {
    const field = document.activeElement as HTMLInputElement;
    const { top, bottom } = field.getBoundingClientRect();
    const header = document.querySelector('header')!.getBoundingClientRect().bottom;
    return { name: field.name ?? field.tagName, seen: top >= header && bottom <= window.innerHeight, invalid: field.getAttribute?.('aria-invalid') };
  }), { timeout: 5_000 }).toEqual({ name, seen: true, invalid: 'true' });
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/checkout');
  const confirm = main.getByRole('button', 'تأكيد الطلب');
  await expect(confirm).toBeEnabled({ timeout: 10_000 });
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('Rama', { timeout: 10_000 });

  await main.getByLabel('اسم العائلة').fill('');
  await main.getByLabel('رقم الهاتف').fill('');
  await confirm.tap();
  await expectFocus('last_name');

  // The server refuses the phone number.
  await main.getByLabel('اسم العائلة').fill('Haddad');
  await main.getByLabel('رقم الهاتف').fill('12');
  await browser.route(checkout, (route) => route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: { phone: ['invalid'] } } }));
  await confirm.tap();
  await expectFocus('phone');

  // The address form: an empty field, then one that the server refuses.
  await main.getByLabel('عنوان التوصيل').selectOption('+ إضافة عنوان جديد');
  await main.getByLabel('الشارع').fill('Straight Street');
  await main.getByRole('button', 'حفظ العنوان').tap();
  await expectFocus('city');
  await main.getByLabel('المدينة').fill('Damascus');
  await main.getByLabel('الرمز البريدي').fill('1'.repeat(256));
  await main.getByRole('button', 'حفظ العنوان').tap();
  await expectFocus('zip_code');
});

test('one long word stays inside the checkout and its confirmation, which empties the cart in the header', { session: 'customer' }, async ({ app, browser, screen }) => {
  const word = 'شارعطويلجدابدونفراغات'.repeat(3);
  const cart = cartOf42();
  cart.data.product_carts[0].product.name = word;
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cart }));
  await browser.route(ADDRESSES, (route) => route.fulfill({ status: 200, json: { data: { addresses: [savedAddress(word)] } } }));
  await browser.setViewport({ width: 390, height: 844 });
  await browser.route('**/api/customers/checkout', (route) => route.fulfill({
    status: 201,
    json: { data: { order: {
      id: 9401, order_number: 'ORD-9401', is_domestic: true, total_price: 42, discount: 0, payment_method: 'cash_on_delivery',
      product_carts: cart.data.product_carts, shipping: savedAddress(word), customer: { email: `${'longaddress'.repeat(5)}@example.com` },
    } } },
  }));
  await app.open('/checkout');
  const confirm = screen.getByRole('main').getByRole('button', 'تأكيد الطلب');
  await expect(confirm).toBeEnabled({ timeout: 10_000 });
  const width = () => browser.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBe(390);
  // The order took the whole cart: the confirmation and the header say so without waiting for the server's new count.
  let answer = () => {};
  const counted = new Promise<void>((resolve) => { answer = resolve; });
  await browser.unroute(SUMMARY);
  await browser.route(SUMMARY, async (route) => { await counted; await route.fulfill({ status: 500, json: {} }); });
  await confirm.tap();
  await expect(screen.getByRole('heading', 'شكراً لك! تم تأكيد طلبك')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('banner').getByRole('link', 'السلة فارغة')).toBeVisible();
  answer();
  expect(await width()).toBe(390);
});

test('the cart and the checkout are headed by their own title, with their parts one level under it', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  const headings = () => browser.evaluate(() => [...document.querySelectorAll('main :is(h1, h2, h3, h4)')].map((item) => `${item.tagName} ${item.textContent?.trim()}`));
  await app.open('/cart');
  await expect(screen.getByRole('main').getByRole('heading', 'ملخص الطلب')).toBeVisible({ timeout: 10_000 });
  expect(await headings()).toEqual(['H1 سلة المشتريات', 'H2 ملخص الطلب']);
  await app.open('/checkout');
  await expect(screen.getByRole('main').getByRole('heading', 'ملخص الطلب')).toBeVisible({ timeout: 10_000 });
  expect(await headings()).toEqual(['H1 إتمام الطلب', 'H2 معلومات الشحن', 'H2 طريقة الشحن', 'H2 ملخص الطلب', 'H2 طريقة الدفع']);
});

test('the keyboard keeps its place while the address and the order are sent', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const save = main.getByRole('button', 'حفظ العنوان');
  const confirm = main.getByRole('button', 'تأكيد الطلب');
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  await browser.route(ADDRESSES, (route) => route.fulfill(route.request.method === 'POST'
    ? { status: 201, json: { data: { address: savedAddress('Straight Street') } } }
    : { status: 200, json: { data: { addresses: [] } } }));
  await app.open('/checkout');
  await expect(save).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('الشارع').fill('Straight Street');
  await main.getByLabel('المدينة').fill('Damascus');
  await main.getByLabel('الرمز البريدي').fill('12345');
  await save.focus();
  await browser.keyboard.press('Enter');
  // The form is gone, so the focus moves to the list that now holds the new address.
  await expect(main.getByLabel('عنوان التوصيل')).toBeFocused({ timeout: 10_000 });

  const held = Promise.withResolvers<void>();
  let orders = 0;
  await browser.route('**/api/customers/checkout', async (route) => {
    orders += 1;
    await held.promise;
    return route.fulfill({ status: 500, json: {} });
  });
  await confirm.focus();
  await browser.keyboard.press('Enter');
  await browser.keyboard.press('Enter');
  await expect.poll(() => orders).toBe(1);
  held.resolve();
  await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
  await expect(confirm).toBeFocused();
  await expect(confirm).toBeEnabled();
  expect(orders).toBe(1);
});
