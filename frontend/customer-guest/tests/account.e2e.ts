import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { toast } from './support/toast.ts';

// Seeded by backend/database/seeders/UserRoleSeeder.php and
// CustomerActivitySeeder.php: the demo customer is "Rama Ali", with one
// completed order that carries a rating.
const SEEDED_FIRST_NAME = 'Rama';
const NEW_FIRST_NAME = 'Layla';

test('a signed-in customer changes their first name and it survives a reload', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'حسابي').tap();

  // Login lands on the account page. The reviews count is what «تقييماتي»
  // lists (GET reviews/mine): one product review and one store rating. The
  // recent orders come from GET orders/latest.
  await expect(main.getByRole('button', /^تقييماتي\s*٢$/)).toBeVisible({ timeout: 10_000 });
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

test('a signed-in customer confirms a saved-address deletion', { session: 'customer' }, async ({ app, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'حسابي').tap();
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

test('a newly created address survives an older in-flight list response', { session: 'customer' }, async ({ app, browser, screen }) => {
  let markInitialReadSeen = () => {};
  const initialReadSeen = new Promise<void>((resolve) => { markInitialReadSeen = resolve; });
  let releaseInitialRead = () => {};
  const initialReadReleased = new Promise<void>((resolve) => { releaseInitialRead = resolve; });
  let markInitialReadHandled = () => {};
  const initialReadHandled = new Promise<void>((resolve) => { markInitialReadHandled = resolve; });
  type AddressCreation = { status: number; id: number | string | null };
  let createdAddress: AddressCreation | null = null;
  let markAddressCreated = (_created: AddressCreation) => {};
  const addressCreated = new Promise<AddressCreation>((resolve) => { markAddressCreated = resolve; });
  let holdInitialRead = true;

  await browser.route('**/api/customers/addresses', async (route) => {
    if (route.request.method === 'POST') {
      const response = await route.fetch();
      const payload = await response.json();
      createdAddress = {
        status: response.status,
        id: payload?.data?.address?.id ?? null,
      };
      markAddressCreated(createdAddress);
      await route.fulfill({ status: response.status, json: payload });
      return;
    }
    if (route.request.method !== 'GET' || !holdInitialRead) {
      await route.continue();
      return;
    }

    holdInitialRead = false;
    const response = await route.fetch();
    const stalePayload = await response.json();
    markInitialReadSeen();
    await initialReadReleased;
    try {
      await route.fulfill({ status: response.status, json: stalePayload });
    } catch {
      // The page may abort this response after it starts a post-create refresh.
    } finally {
      markInitialReadHandled();
    }
  });

  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/');
  await header.getByRole('button', 'حسابي').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^عناويني/).tap();
  await expect(main.getByRole('heading', 'عناويني')).toBeVisible({ timeout: 10_000 });
  await initialReadSeen;

  const street = `E2E Address ${Date.now()}`;
  let primaryError: unknown;
  let hasPrimaryError = false;
  let cleanupError: unknown;
  try {
    await main.getByLabel('البلد').fill('Syria');
    await main.getByLabel('المدينة').fill('Damascus');
    await main.getByLabel('الشارع').fill(street);
    await main.getByLabel('الرمز البريدي').fill('10012');
    await main.getByRole('button', 'إضافة العنوان').tap();
    const created = await addressCreated;
    expect(created.status).toBe(201);
    expect(created.id).not.toBeNull();
    await expect(main.getByText(street)).toBeVisible({ timeout: 10_000 });

    releaseInitialRead();
    await initialReadHandled;
    await expect(main.getByText(street)).toBeVisible({ timeout: 10_000 });
  } catch (error) {
    primaryError = error;
    hasPrimaryError = true;
  } finally {
    releaseInitialRead();
    await initialReadHandled;
    if (createdAddress?.status === 201 && createdAddress.id !== null) {
      try {
        const deleteStatus = await browser.evaluate(async (addressId: number | string) => {
          const cookie = document.cookie.split('; ').find((part) => part.startsWith('XSRF-CUSTOMER='));
          const token = cookie ? decodeURIComponent(cookie.slice('XSRF-CUSTOMER='.length)) : null;
          if (!token) return 0;
          const response = await fetch('/api/customers/addresses/delete', {
            method: 'POST',
            credentials: 'include',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              'X-XSRF-TOKEN': token,
            },
            body: JSON.stringify({ address_id: addressId }),
          });
          return response.status;
        }, createdAddress.id);
        if (deleteStatus !== 200) {
          throw new Error(`Account E2E address fixture cleanup failed with status ${deleteStatus}.`);
        }
      } catch (error) {
        cleanupError = error;
      }
    }
  }

  if (hasPrimaryError) {
    if (cleanupError) {
      // eslint-disable-next-line no-console
      console.error('[account.e2e] cleanup failed after primary assertion error:', cleanupError);
    }
    throw primaryError;
  }
  if (cleanupError) throw cleanupError;
});

// #243: the address server answers in English; the page shows Arabic and keeps the list.
// Round 2: a failed delete is an operation error, so the dialog closes and a Toast explains it.
test('a failed address deletion keeps the list and explains the failure in a Toast', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const gone = 'لم نجد هذا العنوان في حسابك، ربما حُذف من قبل. حدّث الصفحة.';
  await browser.route('**/api/customers/addresses/delete', (route) => route.fulfill({
    status: 404,
    json: { message: 'Address not found for your account.' },
  }));

  await app.open('/addresses');
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'حذف العنوان').tap();
  const deleteDialog = screen.getByRole('dialog', 'حذف العنوان');
  await deleteDialog.getByRole('button', 'حذف').tap();

  await expect(toast(screen, gone)).toBeVisible({ timeout: 10_000 });
  await expect(deleteDialog).toBeHidden();
  await expect(main.getByText(gone)).toHaveCount(0);
  await expect(main.getByText('Bab Touma Street')).toBeVisible();
  await expect(screen.getByText('Address not found')).toHaveCount(0);
});

// Round 2: a field the server refuses is named under that field; any other save failure is a Toast.
test('an address the server refuses shows Arabic copy, never «Validation failed.»', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/addresses');
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });

  // The server allows 255 characters: it answers 422 «Validation failed.» with errors.zip_code.
  await main.getByLabel('البلد').fill('Syria');
  await main.getByLabel('المدينة').fill('Damascus');
  await main.getByLabel('الشارع').fill('Straight Street');
  await main.getByLabel('الرمز البريدي').fill('1'.repeat(256));
  await main.getByRole('button', 'إضافة العنوان').tap();

  await expect(main.getByText('الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByLabel('الرمز البريدي')).toHaveAttribute('aria-invalid', 'true');
  await expect(main.getByLabel('الشارع')).toHaveAttribute('aria-invalid', 'false');
  await expect(main).not.toContainText('Validation failed');
  await expect(main.getByText('Straight Street')).toHaveCount(0);

  await browser.route('**/api/customers/addresses', (route) => (route.request.method === 'POST'
    ? route.fulfill({ status: 500, json: { message: 'Unable to store address right now.' } })
    : route.fallback()));
  await main.getByLabel('الرمز البريدي').fill('12345');
  await main.getByRole('button', 'إضافة العنوان').tap();
  await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toHaveCount(0);
  await expect(main.getByText('الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.')).toHaveCount(0);
  await expect(screen.getByText('Unable to store')).toHaveCount(0);
});

// Round 2: a list that fails to load says so in a card with «إعادة المحاولة», which loads it again.
test('an address list that fails to load offers a retry that loads it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let failLoads = true;
  await browser.route('**/api/customers/addresses', (route) => (route.request.method === 'GET' && failLoads
    ? route.fulfill({ status: 500, json: { message: 'Unable to retrieve addresses right now.' } })
    : route.fallback()));

  await app.open('/addresses');
  const card = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل العناوين' });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(main).not.toContainText('Unable to retrieve');

  failLoads = false;
  await card.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  await expect(card).toHaveCount(0);
});
