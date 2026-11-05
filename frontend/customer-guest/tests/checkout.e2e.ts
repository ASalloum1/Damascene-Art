import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders/CatalogSeeder.php (new_price 42) and
// CustomerActivitySeeder.php (the demo customer's only address). Another test
// may leave a Mosaic Mirror in the cart, so this test checks its own product
// and reads the total from the checkout summary instead of hard-coding it.
const PRODUCT = { name: 'Wooden Box' };
const SEEDED_ADDRESS = 'Bab Touma Street, Damascus, Syria';
const ORDER_NUMBER = /^ORD-\d{8}-\d{4}$/;

test('a signed-in customer buys a product and finds the order in My orders', async ({ app, screen }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  // Add the product from the shop.
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await main.getByRole('button', PRODUCT.name).tap();
  await expect(main.getByRole('heading', PRODUCT.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByText('✓ تم إضافة المنتج للسلة بنجاح')).toBeVisible({ timeout: 10_000 });

  // Open the cart, then checkout.
  await header.getByRole('button', /^السلة — [1-9]\d* منتج$/).tap();
  await expect(main.getByRole('heading', 'سلة المشتريات')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'متابعة الشراء').tap();
  await expect(main.getByRole('heading', 'إتمام الطلب')).toBeVisible({ timeout: 10_000 });

  // The summary comes from GET /api/customers/cart-summary, not mock products.
  await expect(main.getByText(PRODUCT.name, { exact: true })).toBeVisible({ timeout: 10_000 });
  // The recipient is pre-filled from GET /api/customers/profile; the seeded address is selected.
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('Rama', { timeout: 10_000 });
  await expect(main.getByLabel('عنوان التوصيل')).toHaveValue(SEEDED_ADDRESS, { timeout: 10_000 });
  // The Stripe step is hidden until a payments backend exists.
  await expect(main.getByRole('button', 'متابعة إلى الدفع')).toHaveCount(0);

  // Standard shipping is the default; the summary's large total reads "$ <amount>".
  const summaryTotal = main.getByText(/^\$ \d+\.\d{2}$/);
  await expect(summaryTotal).toBeVisible();
  const amount = (await summaryTotal.textContent())!.replace('$', '').trim();

  // POST /api/customers/checkout.
  await main.getByRole('button', 'تأكيد الطلب').tap();

  // The confirmation shows the order the backend returned.
  await expect(main.getByRole('heading', 'شكراً لك! تم تأكيد طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const orderNumberText = main.getByText(ORDER_NUMBER);
  await expect(orderNumberText).toBeVisible();
  const orderNumber = (await orderNumberText.textContent())!.trim();
  await expect(main.getByRole('list', 'منتجات الطلب').getByText(`${PRODUCT.name} × 1`)).toBeVisible();
  await expect(main.getByText(`${amount} $`, { exact: true })).toBeVisible();
  await expect(main.getByText('دفع عند التسليم', { exact: true })).toBeVisible();

  // The cart is now empty, and the navbar badge says so.
  await expect(header.getByRole('button', 'السلة — 0 منتج')).toBeVisible({ timeout: 10_000 });

  // The new order is in My orders.
  await main.getByRole('button', 'طلباتي').tap();
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });
  const viewOrder = main.getByRole('button', `عرض تفاصيل الطلب ${orderNumber}`);
  await expect(viewOrder).toBeVisible({ timeout: 10_000 });
  await viewOrder.tap();
  await expect(main.getByRole('heading', `تفاصيل الطلب ${orderNumber}`)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('list', 'منتجات الطلب').getByText(PRODUCT.name)).toBeVisible();
  await expect(main.getByText('جديد').first()).toBeVisible();
});
