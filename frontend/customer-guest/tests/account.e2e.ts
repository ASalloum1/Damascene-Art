import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { toast } from './support/toast.ts';

// Seeded by backend/database/seeders/UserRoleSeeder.php and
// CustomerActivitySeeder.php: the demo customer is "Rama Ali", with one
// completed order that carries a rating.
const SEEDED_FIRST_NAME = 'Rama';
const NEW_FIRST_NAME = 'Layla';

test('a signed-in customer changes their first name and it survives a reload', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const profile = main.getByRole('region', 'المعلومات الشخصية');
  const edit = profile.getByRole('button', 'تعديل');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/account');
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible();
  await expect(main.getByRole('button', /^تقييماتي\s*2$/)).toBeVisible({ timeout: 10_000 });
  await expect(
    main.getByRole('region', 'آخر الطلبات').getByRole('listitem').filter({ hasText: 'تم التسليم' }),
  ).toHaveCount(1, { timeout: 10_000 });

  const firstName = profile.getByLabel('الاسم الأول');
  await expect(firstName).toHaveCount(0);
  await edit.tap();
  await expect(firstName).toHaveValue(SEEDED_FIRST_NAME);
  await firstName.fill(NEW_FIRST_NAME);
  await profile.getByRole('button', 'حفظ التعديل').tap();
  await expect(profile.getByText('تم حفظ معلوماتك الشخصية.')).toBeVisible({ timeout: 10_000 });
  await expect(firstName).toHaveCount(0);
  await expect(screen.getByRole('banner').getByRole('button', /Layla.*قائمة الحساب/)).toBeVisible();

  await browser.reload();
  await expect(main.getByRole('complementary', 'المعلومات الشخصية').getByText('Layla Ali')).toBeVisible({ timeout: 10_000 });
  await edit.tap();
  await expect(firstName).toHaveValue(NEW_FIRST_NAME);
  await firstName.fill(SEEDED_FIRST_NAME);
  await profile.getByRole('button', 'حفظ التعديل').tap();
  await expect(profile.getByText('تم حفظ معلوماتك الشخصية.')).toBeVisible({ timeout: 10_000 });
  await expect(profile.getByText(SEEDED_FIRST_NAME)).toBeVisible();
  await expect(screen.getByRole('banner').getByRole('button', /Rama.*قائمة الحساب/)).toBeVisible();
});

test('failed account sections retry independently and a failed save keeps the draft', { session: 'customer' }, async ({ app, browser, screen }) => {
  let unavailable = true;
  for (const path of ['profile', 'orders/latest']) {
    await browser.route(`**/api/customers/${path}`, (route) => unavailable || route.request.method === 'PUT'
      ? route.fulfill({ status: 500, json: { message: 'Unexpected server detail' } })
      : route.fallback());
  }
  await app.open('/account');
  const profile = screen.getByRole('region', 'المعلومات الشخصية');
  const orders = screen.getByRole('region', 'آخر الطلبات');
  await expect(profile.getByRole('alert').getByRole('heading', 'تعذّر تحميل معلوماتك الشخصية')).toBeVisible();
  await expect(orders.getByRole('alert').getByRole('heading', 'تعذّر تحميل آخر الطلبات')).toBeVisible();
  unavailable = false;
  await profile.getByRole('button', 'إعادة المحاولة').tap();
  await profile.getByRole('button', 'تعديل').tap();
  await profile.getByLabel('الاسم الأول').fill('Draft');
  await orders.getByRole('button', 'إعادة المحاولة').tap();
  await expect(orders.getByRole('list')).toBeVisible();
  await profile.getByRole('button', 'حفظ التعديل').tap();
  await expect(toast(screen, 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.')).toBeVisible();
  await expect(profile.getByLabel('الاسم الأول')).toHaveValue('Draft');
  await expect(screen.getByText('Unexpected server detail')).toHaveCount(0);
});

test('the password form checks confirmation and clears the draft on close', { session: 'customer' }, async ({ app, screen }) => {
  await app.open('/account');
  const security = screen.getByRole('region', 'كلمة المرور');
  await security.getByRole('button', 'تغيير').tap();
  const password = security.getByLabel('كلمة المرور الجديدة');
  await password.fill(crypto.randomUUID());
  await security.getByRole('button', 'تغيير كلمة المرور').tap();
  // e2e withholds a password field's value: reading it threw POLICY_DENIED "reading values from a
  // secure field is denied" (e2e 0.22.0 docs, reference/screen.mdx and reference/expect.mdx
  // "Secure fields"). So each check reads the alert the field announces.
  const alerts = security.getByRole('alert');
  await expect(alerts.filter({ hasText: 'التأكيد لا يطابق كلمة المرور الجديدة' })).toBeVisible();
  await expect(alerts.filter({ hasText: 'أدخل كلمة المرور الحالية' })).toBeVisible();
  await security.getByRole('button', 'إلغاء').tap();
  await security.getByRole('button', 'تغيير').tap();
  await expect(alerts).toHaveCount(0);
  // The draft is gone: an empty new password is too short and matches its empty confirmation.
  await security.getByRole('button', 'تغيير كلمة المرور').tap();
  await expect(alerts.filter({ hasText: /^كلمة المرور الجديدة يجب ألا تقل عن [0-9]+ أحرف$/ })).toBeVisible();
  await expect(alerts.filter({ hasText: 'التأكيد لا يطابق كلمة المرور الجديدة' })).toHaveCount(0);
});

test('a customer edits in place, keeps or confirms deletion, and adds a saved address', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/account');
  await main.getByRole('button', /^عناويني\s*1$/).tap();
  await expect(main.getByRole('heading', 'عناويني')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });

  const edit = main.getByRole('button', 'تعديل عنوان Damascus');
  const street = main.getByLabel('الشارع والبناء');
  await edit.tap();
  await expect(main.getByLabel('البلد')).toBeFocused();
  await expect(main.getByRole('combobox', 'البلد')).toHaveValue('SY');
  await expect(edit).toHaveCount(0);
  await expect(main.getByRole('button', 'إلغاء')).toHaveCount(0);
  await street.fill('Unsaved street');
  await street.press('Escape');
  await expect(edit).toBeFocused();
  await edit.tap();
  await expect(street).toHaveValue('Bab Touma Street');
  await street.fill('Straight Street');
  await main.getByRole('button', 'حفظ التعديل').tap();
  await expect(edit).toBeFocused();
  await expect(main.getByText('Straight Street')).toBeVisible();
  await browser.reload();
  await expect(main.getByText('Straight Street')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('سوريا', { exact: true })).toBeVisible();
  await edit.tap();
  const trash = main.getByRole('button', 'حذف العنوان');
  await trash.tap();
  const deleteDialog = screen.getByRole('dialog', 'حذف العنوان');
  const keep = deleteDialog.getByRole('button', 'إبقاء العنوان');
  const confirm = deleteDialog.getByRole('button', 'نعم، احذفه');
  await expect(keep).toBeFocused();
  await expect(deleteDialog).toContainText('حذف عنوان Damascus؟ لن يظهر بعدها عند إتمام الطلب.');
  await expect(confirm).toBeVisible();
  await expect(deleteDialog.getByRole('heading', 'حذف العنوان')).toBeVisible();
  expect(await browser.evaluate(() => {
    const dialog = document.querySelector('[data-customer-private-modal] [role="dialog"]');
    const message = document.getElementById(dialog?.getAttribute('aria-describedby') ?? '');
    return {
      centered: !!message && getComputedStyle(message).textAlign === 'center',
      warning: !!message?.parentElement?.querySelector('svg[aria-hidden="true"]'),
    };
  })).toEqual({ centered: true, warning: true });
  await keep.press('Escape');
  await expect(trash).toBeFocused();
  await trash.tap();
  await deleteDialog.getByRole('button', 'إغلاق').tap();
  await expect(trash).toBeFocused();
  await trash.tap();
  await keep.tap();
  await expect(trash).toBeFocused();
  await expect(street).toHaveValue('Straight Street');
  await trash.tap();
  await confirm.tap();
  await expect(main.getByText('لا توجد عناوين محفوظة بعد')).toBeVisible({ timeout: 10_000 });

  const add = main.getByRole('button', /^إضافة عنوان/);
  await expect(add).toBeFocused();
  await add.tap();
  await expect(main.getByRole('button', 'إلغاء')).toHaveCount(0);
  await street.fill('Discarded');
  await main.getByRole('button', 'إغلاق').tap();
  await expect(add).toBeFocused();
  await add.tap();
  await expect(street).toHaveValue('');
  await main.getByRole('combobox', 'البلد').selectOption('سوريا');
  await main.getByLabel('المدينة').fill('Damascus');
  await street.fill('Bab Touma Street');
  await main.getByLabel('الرمز البريدي').fill('10011');
  await main.getByRole('button', 'حفظ العنوان').tap();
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
      // Leaving the account page can abort its pending shortcut request.
    } finally {
      markInitialReadHandled();
    }
  });

  const main = screen.getByRole('main');
  // Hold the account shortcut's older GET. Addresses B shows only skeletons until its own GET completes.
  await app.open('/account');
  await initialReadSeen;
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^عناويني/).tap();
  await expect(main.getByRole('heading', 'عناويني')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^إضافة عنوان/).tap();

  const street = `E2E Address ${Date.now()}`;
  let primaryError: unknown;
  let hasPrimaryError = false;
  let cleanupError: unknown;
  try {
    await main.getByRole('combobox', 'البلد').selectOption('سوريا');
    await main.getByLabel('المدينة').fill('Damascus');
    await main.getByLabel('الشارع والبناء').fill(street);
    await main.getByLabel('الرمز البريدي').fill('10012');
    await main.getByRole('button', 'حفظ العنوان').tap();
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
  await main.getByRole('button', 'تعديل عنوان Damascus').tap();
  await main.getByRole('button', 'حذف العنوان').tap();
  const deleteDialog = screen.getByRole('dialog', 'حذف العنوان');
  await deleteDialog.getByRole('button', 'نعم، احذفه').tap();

  await expect(toast(screen, gone)).toBeVisible({ timeout: 10_000 });
  await expect(deleteDialog).toBeHidden();
  await expect(main.getByText(gone)).toHaveCount(0);
  await expect(main.getByLabel('الشارع والبناء')).toHaveValue('Bab Touma Street');
  await main.getByRole('button', 'إغلاق').tap();
  await expect(main.getByText('Bab Touma Street')).toBeVisible();
  await expect(screen.getByText('Address not found')).toHaveCount(0);
});

// Round 2: a field the server refuses is named under that field; any other save failure is a Toast.
test('an address the server refuses shows Arabic copy, never «Validation failed.»', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/addresses');
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });

  await main.getByRole('button', /^إضافة عنوان/).tap();
  // The server allows 255 characters: it answers 422 «Validation failed.» with errors.zip_code.
  await main.getByRole('combobox', 'البلد').selectOption('سوريا');
  await main.getByLabel('المدينة').fill('Damascus');
  await main.getByLabel('الشارع والبناء').fill('Straight Street');
  await main.getByLabel('الرمز البريدي').fill('1'.repeat(256));
  await main.getByRole('button', 'حفظ العنوان').tap();

  await expect(main.getByText('الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByLabel('الرمز البريدي')).toHaveAttribute('aria-invalid', 'true');
  await expect(main.getByLabel('الرمز البريدي')).toBeFocused();
  await expect(main.getByLabel('الشارع والبناء')).toHaveAttribute('aria-invalid', 'false');
  await expect(main).not.toContainText('Validation failed');
  await expect(main.getByText('Straight Street')).toHaveCount(0);
  // The message follows the language chosen after it.
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByText('Shorten the postal code and try again.')).toBeVisible();
  await header.getByRole('radio', 'العربية').tap();
  await browser.keyboard.press('Escape');

  await browser.route('**/api/customers/addresses', (route) => (route.request.method === 'POST'
    ? route.fulfill({ status: 500, json: { message: 'Unable to store address right now.' } })
    : route.fallback()));
  await main.getByLabel('الرمز البريدي').fill('12345');
  await main.getByRole('button', 'حفظ العنوان').tap();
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
  const card = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل عناوينك' });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.');
  await expect(main).not.toContainText('Unable to retrieve');

  failLoads = false;
  await card.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  await expect(card).toHaveCount(0);
});
