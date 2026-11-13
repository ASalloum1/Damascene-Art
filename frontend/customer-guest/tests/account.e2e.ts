import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders/UserRoleSeeder.php and
// CustomerActivitySeeder.php: the demo customer is "Rama Ali", with one
// completed order that carries a rating.
const SEEDED_FIRST_NAME = 'Rama';
const NEW_FIRST_NAME = 'Layla';

test('a signed-in customer changes their first name and it survives a reload', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  // Login lands on the account page. The reviews count comes from
  // GET carts/rate-feedbacks, the recent orders from GET orders/latest.
  await expect(main.getByRole('button', /^تقييماتي\s*١$/)).toBeVisible({ timeout: 10_000 });
  // tests/checkout.e2e.ts may have added a "new" order; the seeded one is delivered.
  await expect(
    main.getByRole('list', 'آخر الطلبات').getByRole('listitem').filter({ hasText: 'تم التسليم' }),
  ).toHaveCount(1, { timeout: 10_000 });

  // The profile form loads from GET /api/customers/profile.
  const firstName = main.getByLabel('الاسم الأول');
  await expect(firstName).toHaveValue(SEEDED_FIRST_NAME, { timeout: 10_000 });

  // Save with PUT /api/customers/profile.
  await firstName.fill(NEW_FIRST_NAME);
  await main.getByRole('button', 'حفظ التغييرات').tap();
  await expect(main.getByText('تم حفظ معلوماتك الشخصية')).toBeVisible({ timeout: 10_000 });

  // After a reload the app opens on the home page; the session is kept.
  await browser.reload();
  await header.getByRole('button', 'حسابي').tap();
  await expect(firstName).toHaveValue(NEW_FIRST_NAME, { timeout: 10_000 });
  await expect(main.getByText(`مرحباً، ${NEW_FIRST_NAME}`)).toBeVisible();

  // Put the seeded name back, so the rest of the suite sees the same customer.
  await firstName.fill(SEEDED_FIRST_NAME);
  await main.getByRole('button', 'حفظ التغييرات').tap();
  await expect(main.getByText('تم حفظ معلوماتك الشخصية')).toBeVisible({ timeout: 10_000 });
  await expect(firstName).toHaveValue(SEEDED_FIRST_NAME);
});

test('a signed-in customer confirms a saved-address deletion', async ({ app, screen }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await main.getByRole('button', /^عناويني\s*١$/).tap();
  await expect(main.getByRole('heading', 'عناويني')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });

  await main.getByRole('button', 'حذف العنوان').tap();
  const deleteDialog = screen.getByRole('dialog', 'حذف العنوان');
  await expect(deleteDialog).toBeVisible();
  await expect(deleteDialog.getByText('حذف هذا العنوان؟')).toBeVisible();
  await expect(deleteDialog.getByRole('button', 'إلغاء')).toBeVisible();
  await expect(deleteDialog.getByRole('button', 'حذف')).toBeVisible();
  await deleteDialog.getByRole('button', 'إلغاء').tap();
  await expect(main.getByText('Bab Touma Street')).toBeVisible();

  await main.getByRole('button', 'حذف العنوان').tap();
  await expect(screen.getByRole('dialog', 'حذف العنوان')).toBeVisible();
  await screen.getByRole('dialog', 'حذف العنوان').getByRole('button', 'حذف').tap();
  await expect(main.getByText('لا توجد عناوين محفوظة')).toBeVisible({ timeout: 10_000 });

  // Restore the seeded address so the later checkout E2E sees its expected fixture.
  await main.getByLabel('البلد').fill('Syria');
  await main.getByLabel('المدينة').fill('Damascus');
  await main.getByLabel('الشارع').fill('Bab Touma Street');
  await main.getByLabel('الرمز البريدي').fill('10011');
  await main.getByRole('button', 'إضافة العنوان').tap();
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
});
