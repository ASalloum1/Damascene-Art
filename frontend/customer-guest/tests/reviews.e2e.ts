import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Screen } from 'e2e';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php: Rama Ali
// received the Mosaic Mirror; her published review of it and her published
// store rating are the only public reviews. The catalog's sample reviews have
// no customer, so they never show (ADR 0031). The tests run in this order and
// the last one sends Rama's review back to moderation.
const PRODUCT = 'Mosaic Mirror';
const RAMA_REVIEW = 'المرآة أجمل من الصور، والتغليف محكم ووصلت سليمة.';
const RAMA_STORE_RATING = 'Excellent quality and packaging.';

async function openProduct(screen: Screen) {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await main.getByRole('button', 'الصفحة ٢').tap();
  await main.getByRole('list', 'المنتجات').getByRole('button', PRODUCT).tap();
  await expect(main.getByRole('heading', PRODUCT, { level: 1 })).toBeVisible({ timeout: 10_000 });
}

async function sendReview(screen: Screen, stars: string, text: string) {
  const main = screen.getByRole('main');
  await main.getByRole('radio', stars).tap();
  await main.getByLabel('ملاحظاتك').fill(text);
  await main.getByRole('button', 'إرسال التقييم').tap();
}

test('the home page shows store ratings from customers instead of invented testimonials', async ({ app, screen }) => {
  const testimonials = screen.getByRole('main').getByRole('region', 'أصداء الرضا من مقتني أعمالنا');

  await app.open('/');
  await expect(testimonials.getByText(RAMA_STORE_RATING, { exact: false })).toBeVisible({ timeout: 10_000 });
  await expect(testimonials.getByText('Rama A.')).toBeVisible();
  await expect(testimonials.getByRole('article')).toHaveCount(1);
  await expect(screen.getByText('Sarah Mueller')).toHaveCount(0);
});

test('a product page lists its published reviews and its header shows their count', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const reviews = main.getByRole('region', 'تقييمات العملاء');

  await app.open('/');
  await openProduct(screen);

  const ramaReview = reviews.getByRole('article').filter({ hasText: RAMA_REVIEW });
  await expect(ramaReview).toBeVisible({ timeout: 10_000 });
  await expect(ramaReview.getByText('Rama A.')).toBeVisible();
  await expect(reviews.getByRole('article')).toHaveCount(1);
  await expect(reviews.getByText('Beautiful craftsmanship and premium finish.')).toHaveCount(0);
  await expect(main.getByText('أحمد الشامي')).toHaveCount(0);
  // The header counts the same visible reviews; it used to say (48).
  await expect(main.getByText('(1)', { exact: true })).toBeVisible();
  await expect(main.getByText('(48)', { exact: true })).toHaveCount(0);
});

test('a customer who has not received the product is told why their review was not sent', async ({ app, screen }) => {
  const customer = credentials.user('stockCheckout');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await openProduct(screen);
  await sendReview(screen, '٥ من ٥ نجوم', 'أعجبتني المرآة كثيراً في المعرض.');
  await expect(main.getByRole('status').filter({ hasText: 'يمكنك تقييم المنتج بعد استلام طلب يحتويه' })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'تقييمات العملاء').getByRole('article')).toHaveCount(1);
});

test('a customer who received the product edits her review and it goes back to moderation', { session: 'customer' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const reviews = main.getByRole('region', 'تقييمات العملاء');

  await app.open('/');
  await openProduct(screen);
  await expect(reviews.getByRole('article').filter({ hasText: RAMA_REVIEW })).toBeVisible({ timeout: 10_000 });

  await sendReview(screen, '٤ من ٥ نجوم', 'بعد أسبوع ظهر خدش صغير في الإطار.');
  await expect(main.getByRole('status').filter({ hasText: 'تم تحديث تقييمك، وسيظهر بعد المراجعة' })).toBeVisible({ timeout: 10_000 });

  // An edit is reviewed again, so neither the old text nor the new one is public.
  await expect(reviews.getByText('لا توجد تقييمات لهذا المنتج بعد')).toBeVisible({ timeout: 10_000 });
  await expect(reviews.getByRole('article')).toHaveCount(0);
  await expect(main.getByText('(0)', { exact: true })).toBeVisible();
});
