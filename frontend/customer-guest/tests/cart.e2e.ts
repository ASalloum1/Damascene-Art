import { credentials, expect } from 'e2e';
import { priceChangeTest } from './support/price-change-fixture.ts';

// Seeded by backend/database/seeders/CatalogSeeder.php. The seeded customer
// starts with no in-progress cart, so after one add the cart holds one item.
const PRODUCT = { name: 'Wooden Box' };

priceChangeTest('a signed-in customer adds a product and opens the cart', async ({ app, screen, browser, changeProductPrice }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await changeProductPrice(PRODUCT.name, 80);

  // The badge comes from GET /api/customers/cart-summary; the cart starts empty.
  await expect(header.getByRole('button', 'السلة — 0 منتج')).toBeVisible();

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await main.getByRole('button', PRODUCT.name).tap();
  await expect(main.getByRole('heading', PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('80 $', { exact: true })).toBeVisible();

  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ تم إضافة المنتج للسلة بنجاح')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 60);

  const cartButton = header.getByRole('button', 'السلة — 1 منتج');
  await expect(cartButton).toBeVisible({ timeout: 10_000 });
  await expect(cartButton).toHaveText('1');

  await cartButton.tap();
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('السعر: 60 $')).toBeVisible();
  await expect(main.getByText('60.00 $', { exact: true }).first()).toBeVisible();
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
  await removeDialog.getByRole('button', 'إزالة').tap();
  await expect(main.getByText('سلة المشتريات فارغة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('إجمالي السلة: 0.00 $')).toBeVisible();
  await expect(header.getByRole('button', 'السلة — 0 منتج')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'متابعة الشراء')).toHaveCount(0);
});

priceChangeTest('Arabic cart and price review fit on a phone', async ({ app, screen, browser, changeProductPrice }) => {
  await browser.setViewport({ width: 390, height: 844 });

  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const navigateOnPhone = async (name: string) => {
    await header.getByRole('button', 'فتح القائمة').tap();
    await screen.getByRole('dialog', 'قائمة التنقل').getByRole('button', name).tap();
  };

  await app.open('/');
  await navigateOnPhone('الدخول');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await changeProductPrice(PRODUCT.name, 80);
  await navigateOnPhone('المتجر');
  await main.getByRole('button', PRODUCT.name).tap();
  await expect(main.getByText('80 $', { exact: true })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ تم إضافة المنتج للسلة بنجاح')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 60);

  await header.getByRole('button', /^السلة — [1-9]\d* منتج$/).tap();
  await expect(main.getByText('السعر: 60 $')).toBeVisible({ timeout: 10_000 });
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
  await expect(main.getByText('إجمالي السلة: 0.00 $')).toBeVisible();
  await expect(header.getByRole('button', 'السلة — 0 منتج')).toBeVisible({ timeout: 10_000 });

  await navigateOnPhone('المتجر');
  await main.getByRole('button', PRODUCT.name).tap();
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ تم إضافة المنتج للسلة بنجاح')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT.name, 55);

  await header.getByRole('button', /^السلة — [1-9]\d* منتج$/).tap();
  await expect(main.getByText('السعر: 55 $')).toBeVisible({ timeout: 10_000 });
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
  await expect(header.getByRole('button', 'السلة — 0 منتج')).toBeVisible({ timeout: 10_000 });
});
