import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { toast } from './support/toast.ts';

// An 8x8 PNG kept with the tests; POST /api/customers/special-orders stores it
// on the public disk. Paths resolve from the project root.
const REFERENCE_IMAGE = 'tests/fixtures/reference.png';

test('a signed-in customer sends a custom order with a reference image', { session: 'customer' }, async ({ app, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'طلب مخصص').tap();
  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible({ timeout: 10_000 });

  // Only the required fields; "colors and details" (variants) stays empty.
  await main.getByLabel('نوع المنتج').selectOption('خشب مطعّم بالصدف');
  await main.getByLabel('الميزانية التقريبية ($)').fill('500');
  await main.getByLabel('وصف المنتج المطلوب').fill('صندوق مجوهرات صغير مطعّم بالصدف');

  // The upload zone opens the hidden file input's chooser.
  await main.getByRole('button', 'ارفع صورة مرجعية (اختياري)').setInputFiles(REFERENCE_IMAGE);
  await expect(main.getByRole('button', 'تم اختيار: reference.png')).toBeVisible();

  await main.getByRole('button', 'إرسال الطلب').tap();
  await expect(main.getByText(/^تم إنشاء طلبك بنجاح! رقم الطلب: \d+$/)).toBeVisible({ timeout: 10_000 });
  // The form resets after a successful request.
  await expect(main.getByRole('button', 'ارفع صورة مرجعية (اختياري)')).toBeVisible();
});

// #243: a request that never reaches the server shows the page's copy, not the browser's «Failed to fetch».
test('a custom order that cannot reach the server says so in Arabic', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/special-orders', (route) => route.abort());

  await app.open('/custom-order');
  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('نوع المنتج').selectOption('خشب مطعّم بالصدف');
  await main.getByLabel('الميزانية التقريبية ($)').fill('500');
  await main.getByLabel('وصف المنتج المطلوب').fill('صندوق مجوهرات صغير مطعّم بالصدف');
  await main.getByRole('button', 'إرسال الطلب').tap();

  // Round 2: sending the order is an operation, so its failure is a Toast.
  const offline = 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.';
  await expect(toast(screen, offline)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(offline)).toHaveCount(0);
  await expect(screen.getByText('Failed to fetch')).toHaveCount(0);
});
