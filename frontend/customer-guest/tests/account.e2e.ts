import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Locator, Screen } from 'e2e';
import { chooseCountry, countryField, fillAddress } from './support/address.ts';
import { customerRequest } from './support/customer-api.ts';
import { accountButton, readIn } from './support/header.ts';
import { toast, toasts, trouble } from './support/toast.ts';

// «حسابي» (src/home/Account.tsx) and «عناويني» (src/home/Addresses.tsx).
// Seeded by backend/database/seeders/UserRoleSeeder.php and
// CustomerActivitySeeder.php: the demo customer is "Rama Ali", with one
// completed order that carries a rating.
const SEEDED_FIRST_NAME = 'Rama';
const NEW_FIRST_NAME = 'Layla';
const SERVER_FAILED = 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.';

const mainOf = (screen: Screen) => screen.getByRole('main');
/** «بياناتك»: what the store knows about the customer, each with its own button. */
const details = (screen: Screen) => mainOf(screen).getByRole('region', 'بياناتك');
/** The ways from the account to the customer's own pages, each with how many there are. */
const way = (screen: Screen, name: string) => mainOf(screen).getByRole('navigation', 'أقسام حسابك').getByRole('link', new RegExp(`^${name}`));
const street = (main: Locator) => main.getByLabel('الشارع والبناء');
const zip = (main: Locator) => main.getByLabel(/^الرمز البريدي/);
const addButton = (main: Locator) => main.getByRole('button', 'إضافة عنوان', { exact: true });
const editButton = (main: Locator, city: string) => main.getByRole('button', `تعديل العنوان: ${city}`);
const deleteButton = (main: Locator, city: string) => main.getByRole('button', `حذف العنوان: ${city}`);

test('a signed-in customer changes their first name and it survives a reload', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen), about = details(screen);
  const edit = about.getByRole('button', 'تعديل الاسم');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/account');
  await expect(main.getByRole('heading', /^أهلاً، .?Rama.?$/, { level: 1 })).toBeVisible();
  await expect(way(screen, 'تقييماتي')).toContainText('2', { timeout: 10_000 });
  await expect(main.getByRole('region', /^(طلبك الآن|آخر طلب)$/).getByRole('link', /^افتح (الطلب|آخر طلب)/)).toBeVisible({ timeout: 10_000 });

  const firstName = about.getByLabel('الاسم الأول');
  await expect(firstName).toHaveCount(0);
  await edit.tap();
  await expect(firstName).toBeFocused();
  await expect(firstName).toHaveValue(SEEDED_FIRST_NAME);
  await firstName.fill(NEW_FIRST_NAME);
  await about.getByRole('button', 'حفظ التعديل').tap();
  await expect(about.getByRole('status').filter({ hasText: 'تم حفظ معلوماتك الشخصية.' })).toBeVisible({ timeout: 10_000 });
  await expect(firstName).toHaveCount(0);
  await expect(edit).toBeFocused();
  await expect(accountButton(screen, NEW_FIRST_NAME)).toBeVisible();

  await browser.reload();
  await expect(main.getByRole('heading', /^أهلاً، .?Layla.?$/, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(about.getByText('Layla Ali')).toBeVisible({ timeout: 10_000 });
  await edit.tap();
  await expect(firstName).toHaveValue(NEW_FIRST_NAME);
  await firstName.fill(SEEDED_FIRST_NAME);
  await about.getByRole('button', 'حفظ التعديل').tap();
  await expect(about.getByRole('status').filter({ hasText: 'تم حفظ معلوماتك الشخصية.' })).toBeVisible({ timeout: 10_000 });
  await expect(about.getByText('Rama Ali')).toBeVisible();
  await expect(accountButton(screen, SEEDED_FIRST_NAME)).toBeVisible();
});

// Owner, 28 Dec 2026: a soft field behind the whole row with its number, and no line that comes with the pointer.
test('the ways of the account have a soft field under the pointer', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/account');
  const row = way(screen, 'تقييماتي');
  await expect(row).toContainText('2', { timeout: 10_000 });
  const read = () => browser.evaluate(() => {
    const link = document.querySelector('.hm-ways a[href="/reviews"]')!, field = getComputedStyle(link, '::before'), inside = getComputedStyle(link);
    const number = link.querySelector('b')!.getBoundingClientRect(), all = link.getBoundingClientRect(), side = (name: 'left' | 'right') => parseFloat(field[name]);
    return {
      shown: Number(field.opacity), painted: field.backgroundColor !== 'rgba(0, 0, 0, 0)' && parseFloat(field.borderTopLeftRadius) >= 8, overNumber: all.left + side('left') <= number.left && all.right - side('right') >= number.right,
      line: [link, ...link.querySelectorAll('*')].some((part) => getComputedStyle(part).textDecorationLine.includes('underline')) || inside.borderBottomStyle === 'dashed',
    };
  });
  await browser.mouse.move(2, 2);
  await expect.poll(read).toEqual({ shown: 0, painted: true, overNumber: true, line: false });
  await row.hover();
  await expect.poll(read).toEqual({ shown: 1, painted: true, overNumber: true, line: false });

  // On the field the soft words of a row are as dark as its name: they would be too pale otherwise.
  await app.open('/search');
  const kind = mainOf(screen).getByRole('navigation', 'أو اختر نوعاً').getByRole('link').first();
  await expect(kind).toContainText(/منتج/, { timeout: 10_000 });
  const sameInk = () => browser.evaluate(() => { const one = document.querySelector('.sk-kinds a')!; return getComputedStyle(one.querySelector('span')!).color === getComputedStyle(one.querySelector('strong')!).color; });
  expect(await sameInk()).toBe(false);
  await kind.hover();
  await expect.poll(sameInk).toBe(true);
});

test('failed account sections retry independently and a failed save keeps the draft', { session: 'customer' }, async ({ app, browser, screen }) => {
  let unavailable = true;
  for (const path of ['profile', 'orders']) {
    await browser.route(`**/api/customers/${path}`, (route) => unavailable || route.request.method === 'PUT'
      ? route.fulfill({ status: 500, json: { message: 'Unexpected server detail' } })
      : route.fallback());
  }
  await app.open('/account');
  const main = mainOf(screen), about = details(screen);
  const latest = main.getByRole('region', /^(طلبك الآن|آخر طلب)$/);
  const noDetails = trouble(screen, 'تعذّر تحميل معلوماتك الشخصية'), noOrders = trouble(screen, 'تعذّر تحميل آخر الطلبات');
  await expect(noDetails).toContainText(SERVER_FAILED, { timeout: 10_000 });
  await expect(noOrders).toContainText(SERVER_FAILED);
  unavailable = false;
  await noDetails.getByRole('button', 'إعادة المحاولة').tap();
  await about.getByRole('button', 'تعديل الاسم').tap();
  await about.getByLabel('الاسم الأول').fill('Draft');
  await expect(noOrders).toBeVisible();
  await noOrders.getByRole('button', 'إعادة المحاولة').tap();
  await expect(latest).toBeVisible();
  await expect(noOrders).toHaveCount(0);
  await about.getByRole('button', 'حفظ التعديل').tap();
  await expect(about.getByRole('alert')).toHaveText(SERVER_FAILED);
  await expect(about.getByLabel('الاسم الأول')).toHaveValue('Draft');
  await expect(screen.getByText('Unexpected server detail')).toHaveCount(0);
});

test('the password form checks confirmation and clears the draft on close', { session: 'customer' }, async ({ app, screen }) => {
  await app.open('/account');
  const about = details(screen);
  const open = about.getByRole('button', 'تغيير كلمة المرور'), save = about.getByRole('button', 'حفظ كلمة المرور الجديدة');
  const mismatch = about.getByText('التأكيد لا يطابق كلمة المرور الجديدة'), noCurrent = about.getByText('أدخل كلمة المرور الحالية');
  await open.tap();
  await about.getByLabel('كلمة المرور الجديدة', { exact: true }).fill(crypto.randomUUID());
  await save.tap();
  // e2e withholds a password field's value: reading it threw POLICY_DENIED "reading values from a
  // secure field is denied" (e2e 0.22.0 docs, reference/screen.mdx and reference/expect.mdx
  // "Secure fields"). So each check reads what the form says about the field.
  await expect(mismatch).toBeVisible();
  await expect(noCurrent).toBeVisible();
  await expect(about.getByRole('alert')).toHaveText('راجع الحقول المظللة ثم أعد المحاولة.');
  await expect(about.getByLabel('كلمة المرور الحالية')).toBeFocused();
  await about.getByRole('button', 'إلغاء').tap();
  await expect(open).toBeFocused();
  await open.tap();
  await expect(mismatch).toHaveCount(0);
  await expect(noCurrent).toHaveCount(0);
  // The draft is gone: an empty new password is too short and matches its empty confirmation.
  await save.tap();
  await expect(about.getByText(/كلمة المرور الجديدة يجب ألا تقل عن [0-9]+ أحرف$/)).toBeVisible();
  await expect(mismatch).toHaveCount(0);
});

test('a customer changes an address on its own sheet, keeps or confirms deletion, and adds a saved address', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  await app.open('/account');
  await expect(way(screen, 'عناويني')).toContainText('1', { timeout: 10_000 });
  await way(screen, 'عناويني').tap();
  await expect(main.getByRole('heading', 'عناويني', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });

  const edit = editButton(main, 'Damascus'), cancel = main.getByRole('button', 'إلغاء');
  await edit.tap();
  await expect(main.getByRole('form', 'تعديل عنوان Damascus')).toBeVisible();
  await expect(countryField(screen)).toBeFocused();
  await expect(countryField(screen)).toContainText('سوريا');
  await expect(edit).toHaveCount(0);
  // Escape closes the sheet while nothing was typed on it, and never throws away what was.
  await street(main).press('Escape');
  await expect(edit).toBeFocused();
  await edit.tap();
  await street(main).fill('Unsaved street');
  await street(main).press('Escape');
  await expect(street(main)).toHaveValue('Unsaved street');
  await cancel.tap();
  await expect(edit).toBeFocused();
  await edit.tap();
  await expect(street(main)).toHaveValue('Bab Touma Street');
  await street(main).fill('Straight Street');
  await main.getByRole('button', 'حفظ التعديل').tap();
  await expect(edit).toBeFocused();
  await expect(toast(screen, 'حُفظ التعديل.')).toBeVisible();
  await expect(main.getByText('Straight Street')).toBeVisible();
  await browser.reload();
  await expect(main.getByText('Straight Street')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('سوريا', { exact: true })).toBeVisible();

  const trash = deleteButton(main, 'Damascus');
  await trash.tap();
  const question = screen.getByRole('dialog', 'حذف العنوان');
  const keep = question.getByRole('button', 'إبقاء العنوان');
  const confirm = question.getByRole('button', 'نعم، احذفه');
  await expect(keep).toBeFocused();
  await expect(question).toContainText(/حذف عنوان \u2068?Damascus\u2069?؟ لن يظهر بعدها عند إتمام الطلب\./);
  await expect(confirm).toBeVisible();
  await expect(question.getByRole('heading', 'حذف العنوان')).toBeVisible();
  await keep.press('Escape');
  await expect(trash).toBeFocused();
  await trash.tap();
  await question.getByRole('button', 'إغلاق').tap();
  await expect(trash).toBeFocused();
  await trash.tap();
  await keep.tap();
  await expect(trash).toBeFocused();
  await expect(main.getByText('Straight Street')).toBeVisible();
  await trash.tap();
  await confirm.tap();
  await expect(main.getByRole('heading', 'لا توجد عناوين محفوظة بعد')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Straight Street')).toHaveCount(0);

  const add = addButton(main);
  await expect(add).toBeFocused();
  await add.tap();
  await expect(main.getByRole('form', 'عنوان جديد')).toBeVisible();
  await street(main).fill('Discarded');
  await cancel.tap();
  await expect(add).toBeFocused();
  await add.tap();
  await expect(street(main)).toHaveValue('');
  await fillAddress(screen, { country: 'سوريا', city: 'Damascus', street: 'Bab Touma Street' });
  // Syria has no postal codes, so nobody is asked for one (ADR 0050).
  await expect(zip(main)).toHaveCount(0);
  await main.getByRole('button', 'حفظ العنوان').tap();
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  await expect(toast(screen, 'أُضيف العنوان.')).toBeVisible();
});

test('a newly created address survives an older in-flight list response', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const asked = Promise.withResolvers<void>(), released = Promise.withResolvers<void>(), answered = Promise.withResolvers<void>();
  let reads = 0;
  // The first list opens the page. The account asks for it again, and that older answer stays on its way.
  await browser.route('**/api/customers/addresses', async (route) => {
    if (route.request.method !== 'GET') return route.continue();
    reads += 1;
    if (reads !== 2) return route.continue();
    const response = await route.fetch(), before = await response.json();
    asked.resolve();
    await released.promise;
    await route.fulfill({ status: response.status, json: before });
    answered.resolve();
  });

  await app.open('/addresses');
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  await main.getByRole('link', 'إلى حسابي').tap();
  await asked.promise;
  await way(screen, 'عناويني').tap();
  await expect(main.getByRole('heading', 'عناويني', { level: 1 })).toBeVisible();
  await addButton(main).tap();
  const written = `E2E Address ${Date.now()}`;
  let created: number | null = null;
  try {
    await fillAddress(screen, { country: 'سوريا', city: 'Damascus', street: written });
    const [response] = await Promise.all([
      browser.waitForResponse('**/api/customers/addresses'),
      main.getByRole('button', 'حفظ العنوان').tap(),
    ]);
    expect(response.status).toBe(201);
    created = (await response.json()).data.address.id;
    await expect(main.getByText(written)).toBeVisible({ timeout: 10_000 });

    released.resolve();
    await answered.promise;
    await browser.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
    await expect(main.getByText(written)).toBeVisible();
    expect(reads).toBe(2);
  } finally {
    released.resolve();
    if (created !== null) expect((await customerRequest(browser, '/api/customers/addresses/delete', 'POST', { address_id: created })).status).toBe(200);
  }
});

// #243: the address server answers in English; the page shows Arabic and keeps the list. The question stays open and
// says why the address is still there.
test('a failed address deletion keeps the list and explains the failure in the question', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const gone = 'لم نجد هذا العنوان في حسابك، ربما حُذف من قبل. حدّث الصفحة.';
  await browser.route('**/api/customers/addresses/delete', (route) => route.fulfill({
    status: 404,
    json: { message: 'Address not found for your account.' },
  }));

  await app.open('/addresses');
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  await deleteButton(main, 'Damascus').tap();
  const question = screen.getByRole('dialog', 'حذف العنوان');
  await question.getByRole('button', 'نعم، احذفه').tap();

  await expect(question.getByRole('alert')).toHaveText(gone, { timeout: 10_000 });
  await expect(toasts(screen)).toHaveCount(0);
  await question.getByRole('button', 'إبقاء العنوان').tap();
  await expect(question).toHaveCount(0);
  await expect(main.getByText('Bab Touma Street')).toBeVisible();
  await expect(screen.getByText('Address not found')).toHaveCount(0);
});

// A field the server refuses is named under that field; any other save failure stands beside the button.
test('an address the server refuses shows Arabic copy, never «Validation failed.»', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const tooLong = main.getByText('الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.');
  await app.open('/addresses');
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });

  await addButton(main).tap();
  // The server allows 255 characters: it answers 422 «Validation failed.» with errors.zip_code.
  await chooseCountry(screen, 'ألمانيا');
  await main.getByLabel('المدينة').fill('Berlin');
  await street(main).fill('Straight Street');
  await zip(main).fill('1'.repeat(256));
  await main.getByRole('button', 'حفظ العنوان').tap();

  await expect(tooLong).toBeVisible({ timeout: 10_000 });
  await expect(zip(main)).toHaveAttribute('aria-invalid', 'true');
  await expect(zip(main)).toBeFocused();
  await expect(street(main)).not.toHaveAttribute('aria-invalid', 'true');
  await expect(main).not.toContainText('Validation failed');
  await expect(main.getByRole('button', /^تعديل العنوان: Berlin/)).toHaveCount(0);
  // The message follows the language chosen after it.
  await readIn(screen, 'en');
  await expect(main.getByText('Shorten the postal code and try again.')).toBeVisible();
  await readIn(screen, 'ar');

  await browser.route('**/api/customers/addresses', (route) => (route.request.method === 'POST'
    ? route.fulfill({ status: 500, json: { message: 'Unable to store address right now.' } })
    : route.fallback()));
  await zip(main).fill('10115');
  await main.getByRole('button', 'حفظ العنوان').tap();
  await expect(trouble(screen, SERVER_FAILED)).toBeVisible({ timeout: 10_000 });
  await expect(tooLong).toHaveCount(0);
  await expect(zip(main)).toHaveValue('10115');
  await expect(screen.getByText('Unable to store')).toHaveCount(0);
});

test('an address list that fails to load offers a retry that loads it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  let failLoads = true;
  await browser.route('**/api/customers/addresses', (route) => (route.request.method === 'GET' && failLoads
    ? route.fulfill({ status: 500, json: { message: 'Unable to retrieve addresses right now.' } })
    : route.fallback()));

  await app.open('/addresses');
  const failure = trouble(screen, 'تعذّر تحميل عناوينك');
  await expect(failure).toBeVisible({ timeout: 10_000 });
  await expect(failure).toContainText(SERVER_FAILED);
  await expect(main).not.toContainText('Unable to retrieve');

  failLoads = false;
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByText('Bab Touma Street')).toBeVisible({ timeout: 10_000 });
  await expect(failure).toHaveCount(0);
});
