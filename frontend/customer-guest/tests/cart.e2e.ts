import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { addProductToCart, customerRequest, emptyCart } from './support/customer-api.ts';
import { priceChangeTest } from './support/price-change-fixture.ts';
import { toast } from './support/toast.ts';

// Seeded by backend/database/seeders/CatalogSeeder.php. The seeded customer
// starts with no in-progress cart, so after one add the cart holds one item.
const PRODUCT = { name: 'Wooden Box' };

priceChangeTest('a signed-in customer adds a product and opens the cart', { session: 'customer' }, async ({ app, screen, browser, changeProductPrice }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });

  await changeProductPrice(PRODUCT.name, 80);

  // The badge comes from GET /api/customers/cart-summary; the cart starts empty.
  await expect(header.getByRole('button', 'السلة فارغة')).toBeVisible();

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await main.getByRole('button', PRODUCT.name).tap();
  await expect(main.getByRole('heading', PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('$80', { exact: true })).toBeVisible();

  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ تم إضافة المنتج للسلة بنجاح')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 60);

  const cartButton = header.getByRole('button', 'السلة: منتج واحد');
  await expect(cartButton).toBeVisible({ timeout: 10_000 });
  await expect(cartButton).toHaveText('1');

  await cartButton.tap();
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('السعر: $60')).toBeVisible();
  await expect(main.getByText('$60.00', { exact: true }).first()).toBeVisible();
  const desktopLayout = await browser.evaluate(() => ({
    direction: getComputedStyle(document.documentElement).direction,
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(desktopLayout.direction).toBe('rtl');
  expect(desktopLayout.viewportWidth).toBeGreaterThanOrEqual(1024);
  expect(desktopLayout.documentWidth).toBeLessThanOrEqual(desktopLayout.viewportWidth);

  // One cart row, and the summary's checkout button (with its icon) renders without crashing.
  await expect(main.getByRole('button', 'حذف المنتج')).toHaveCount(1, { timeout: 10_000 });
  await expect(main.getByText(PRODUCT.name).first()).toBeVisible();
  await expect(main.getByRole('button', 'متابعة الشراء')).toBeVisible();
  await expect(cartButton).toHaveText('1');

  await main.getByRole('button', 'حذف المنتج').tap();
  const removeDialog = screen.getByRole('dialog', 'إزالة من السلة');
  await expect(removeDialog).toBeVisible();
  await expect(removeDialog.getByRole('heading', 'إزالة من السلة')).toBeVisible();
  await expect(removeDialog.getByText('إزالة هذا المنتج من السلة؟')).toBeVisible();
  await removeDialog.getByRole('button', 'إلغاء').tap();
  await expect(removeDialog).toHaveCount(0);
  await main.getByRole('button', 'حذف المنتج').tap();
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
  await expect(main.getByText('سلة المشتريات فارغة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('إجمالي السلة: $0.00')).toBeVisible();
  await expect(header.getByRole('button', 'السلة فارغة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'متابعة الشراء')).toHaveCount(0);
});

priceChangeTest('Arabic cart and price review fit on a phone', { session: 'customer' }, async ({ app, screen, browser, changeProductPrice }) => {
  await browser.setViewport({ width: 390, height: 844 });

  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const navigateOnPhone = async (name: string) => {
    await header.getByRole('button', 'فتح القائمة').tap();
    await screen.getByRole('dialog', 'القائمة').getByRole('button', name).tap();
  };

  await app.open('/');
  await header.getByRole('button', 'فتح القائمة').tap();
  const signedInDrawer = screen.getByRole('dialog', 'القائمة');
  await expect(signedInDrawer.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await signedInDrawer.getByRole('button', 'إغلاق القائمة').tap();

  await changeProductPrice(PRODUCT.name, 80);
  await navigateOnPhone('المتجر');
  await main.getByRole('button', PRODUCT.name).tap();
  await expect(main.getByText('$80', { exact: true })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ تم إضافة المنتج للسلة بنجاح')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 60);

  await header.getByRole('button', /^السلة: (منتج واحد|منتجان|[1-9]\d* منتجات)$/).tap();
  await expect(main.getByText('السعر: $60')).toBeVisible({ timeout: 10_000 });
  const phoneCartLayout = await browser.evaluate(() => ({
    direction: getComputedStyle(document.documentElement).direction,
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(phoneCartLayout.direction).toBe('rtl');
  expect(phoneCartLayout.viewportWidth).toBe(390);
  expect(phoneCartLayout.documentWidth).toBeLessThanOrEqual(phoneCartLayout.viewportWidth);

  await main.getByRole('button', 'حذف المنتج').tap();
  const removeDialog = screen.getByRole('dialog', 'إزالة من السلة');
  await expect(removeDialog).toBeVisible();
  await removeDialog.getByRole('button', 'إزالة').tap();
  await expect(main.getByText('سلة المشتريات فارغة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('إجمالي السلة: $0.00')).toBeVisible();
  await expect(header.getByRole('button', 'السلة فارغة')).toBeVisible({ timeout: 10_000 });

  await navigateOnPhone('المتجر');
  await main.getByRole('button', PRODUCT.name).tap();
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ تم إضافة المنتج للسلة بنجاح')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 55);

  await header.getByRole('button', /^السلة: (منتج واحد|منتجان|[1-9]\d* منتجات)$/).tap();
  await expect(main.getByText('السعر: $55')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'متابعة الشراء').tap();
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
  await expect(header.getByRole('button', 'السلة فارغة')).toBeVisible({ timeout: 10_000 });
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
  available_quantity: 5,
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

test('a cart line shows the current unit price, as the order summary does', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cartSummary([cartLine()]) }));
  const main = screen.getByRole('main');

  await app.open('/cart');
  await expect(main.getByRole('button', 'حذف المنتج')).toHaveCount(1, { timeout: 10_000 });
  // The summary already quotes current_unit_price.
  await expect(main.getByText('$60.00 ×1 = $60.00')).toBeVisible();
  await expect(main.getByText('السعر: $60')).toBeVisible();
  await expect(main.getByText('السعر: $80')).toHaveCount(0);
});

test('a cart line whose product is gone still renders', { session: 'customer' }, async ({ app, browser, screen }) => {
  // The server sends product: null for a line whose product was deleted.
  const goneLine = cartLine({ id: 9102, product_id: 77, product: null, sum_price: 50, current_unit_price: 50, current_sum_price: 50 });
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cartSummary([cartLine(), goneLine]) }));
  const main = screen.getByRole('main');

  await app.open('/cart');
  await expect(main.getByRole('button', 'حذف المنتج')).toHaveCount(2, { timeout: 10_000 });
  await expect(main.getByText('منتج غير متوفر')).toBeVisible();
  await expect(main.getByText('السعر: $50')).toBeVisible();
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
    await expect(main.getByRole('button', 'حذف المنتج')).toHaveCount(1, { timeout: 10_000 });

    // A code this customer does not have: the server answers 404 «Coupon not found for your account.»
    await main.getByPlaceholder('كوبون الخصم').fill('NOPE243');
    await main.getByRole('button', 'تطبيق').tap();
    await expect.soft(main.getByText('كود الخصم غير صالح أو غير متاح لحسابك.')).toBeVisible({ timeout: 10_000 });
    await expect.soft(main).not.toContainText('Coupon not found');

    // Round 2: an unknown code is about the field, so it stays under it; a server failure is a Toast.
    await browser.route('**/api/customers/carts/apply-coupon', (route) => route.fulfill({ status: 500, json: { message: 'Unable to apply coupon right now.' } }));
    await main.getByRole('button', 'تطبيق').tap();
    await expect.soft(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
    await expect.soft(main.getByText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toHaveCount(0);
    await expect.soft(main.getByText('كود الخصم غير صالح أو غير متاح لحسابك.')).toHaveCount(0);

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

    await main.getByRole('button', 'حذف المنتج').tap();
    const removeDialog = screen.getByRole('dialog', 'إزالة من السلة');
    await removeDialog.getByRole('button', 'إزالة').tap();
    await expect.soft(toast(screen, gone)).toBeVisible({ timeout: 10_000 });
    await expect.soft(main.getByText(gone)).toHaveCount(0);
    await expect.soft(removeDialog).toBeHidden();
    await expect.soft(main.getByRole('button', 'حذف المنتج')).toHaveCount(1);
    await expect.soft(screen.getByText('Product cart row not found')).toHaveCount(0);

    // Round 2: a cart that fails to load says so in a card with «إعادة المحاولة».
    await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 500, json: { message: 'Unable to retrieve cart right now.' } }));
    await app.open('/cart');
    const card = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل السلة' });
    await expect(card).toBeVisible({ timeout: 10_000 });
    await expect.soft(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
    await expect.soft(card.getByRole('button', 'إعادة المحاولة')).toBeVisible();
    await expect.soft(main).not.toContainText('Unable to retrieve');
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
    await expect(main.getByRole('button', 'حذف المنتج')).toHaveCount(1, { timeout: 10_000 });

    // backend/database/seeders/CouponSeeder.php: 10% off for every customer.
    await main.getByPlaceholder('كوبون الخصم').fill('WELCOME10');
    await main.getByRole('button', 'تطبيق').tap();
    await expect(main.getByText('✓ تم تطبيق الكود بنجاح')).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText('الخصم', { exact: true })).toBeVisible();

    // The success note goes after 2 s; the applied code stays.
    await expect(main.getByText('✓ تم تطبيق الكود بنجاح')).toBeHidden({ timeout: 5_000 });
    await expect(main.getByText('كود الخصم المطبّق: WELCOME10')).toBeVisible();

    // It comes from the server's cart, so it is still there when the cart opens again.
    await app.open('/cart');
    await expect(main.getByText('كود الخصم المطبّق: WELCOME10')).toBeVisible({ timeout: 10_000 });

    // Round 2: a failed removal is an operation error, a Toast; the code stays applied.
    await browser.route('**/api/customers/carts/remove-coupon', (route) => route.fulfill({ status: 500, json: { message: 'Unable to remove coupon right now.' } }));
    await main.getByRole('button', 'إزالة كود الخصم WELCOME10').tap();
    await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
    await expect(main.getByText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toHaveCount(0);
    await expect(main.getByText('كود الخصم المطبّق: WELCOME10')).toBeVisible();
    await browser.unroute('**/api/customers/carts/remove-coupon');

    await main.getByRole('button', 'إزالة كود الخصم WELCOME10').tap();
    await expect(main.getByText('كود الخصم المطبّق: WELCOME10')).toHaveCount(0, { timeout: 10_000 });
    await expect(main.getByText('الخصم', { exact: true })).toHaveCount(0);
    await expect(main.getByPlaceholder('كوبون الخصم')).toBeVisible();
    const summary = await customerRequest(browser, '/api/customers/cart-summary');
    expect(summary.body?.data?.cart?.coupon_name ?? null).toBeNull();
    expect(Number(summary.body?.data?.discount)).toBe(0);
  } finally {
    await emptyCart(browser);
  }
});
