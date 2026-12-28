import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { chooseCouponCustomer, couponAction, couponRow } from '../../tests/support/couponsPage.mjs';

// Seeded by backend/database/seeders/CouponSeeder.php: WELCOME10 is a public
// coupon and VIP25 belongs to customer1 (Rama Ali). customer2 is Omar Khaled.
test('an admin issues a VIP coupon to one customer, pauses it and deletes it', { session: 'admin' }, async ({ app, browser, screen }) => {
  const code = `GOLD${String(Date.now()).slice(-8)}`;
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');

  await app.open('/coupons');
  await expect(main.getByRole('heading', 'الكوبونات', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(couponRow(main, 'WELCOME10')).toContainText('كل العملاء');
  await expect(couponRow(main, 'VIP25')).toContainText('Rama Ali');

  await main.getByRole('button', 'إضافة كوبون جديد').tap();
  await dialog.getByRole('radio', /^VIP/).tap();
  await expect(dialog.getByRole('radio', /^VIP/)).toBeChecked();
  await chooseCouponCustomer(screen, dialog, 'Omar Khaled');
  await expect(dialog.getByRole('combobox', /^العميل/)).toContainText('Omar Khaled');
  await dialog.getByLabel('اسم الكوبون').fill('Gold customer');
  await dialog.getByLabel('رمز الكوبون').fill('welcome10');
  await dialog.getByRole('radio', 'قيمة ثابتة ($)').tap();
  await expect(dialog.getByRole('radio', 'قيمة ثابتة ($)')).toBeChecked();
  await dialog.getByLabel('قيمة الخصم').fill('30');
  await dialog.getByRole('button', 'إضافة الكوبون').tap();
  await expect(dialog.getByText('هذا الرمز مستخدم لكوبون آخر')).toBeVisible();

  await dialog.getByLabel('رمز الكوبون').fill(code);
  await dialog.getByRole('button', 'إضافة الكوبون').tap();
  await expect(dialog).toHaveCount(0);
  const row = couponRow(main, code);
  await expect(row).toContainText('Omar Khaled');
  await expect(row).toContainText('VIP');
  await expect(row).toContainText('$30');
  const status = row.getByRole('switch', `الكوبون ${code} نشط`);
  await expect(status).toHaveAttribute('aria-checked', 'true');

  // The switch saves at once and stays disabled until its save and reload
  // finish, so a double click sends one request.
  let statusSaves = 0;
  await browser.route('**/api/admin/coupons/vip/*', async (route) => {
    if (route.request.method === 'PUT') statusSaves += 1;
    await route.continue();
  });
  await status.doubleTap();
  await expect(status).toHaveAttribute('aria-checked', 'false');
  await expect(status).toBeEnabled();
  expect(statusSaves).toBe(1);
  await expect(status).toHaveAttribute('aria-checked', 'false');
  await browser.reload();
  await expect(status).toHaveAttribute('aria-checked', 'false', { timeout: 15_000 });

  await couponAction(screen, row, 'حذف');
  const question = screen.getByRole('dialog', 'حذف الكوبون');
  await expect(question).toContainText(`سيُحذف الكوبون ${code} نهائياً`);
  await question.getByRole('button', 'حذف', { exact: true }).tap();
  await expect(row).toHaveCount(0);
  await browser.reload();
  await expect(couponRow(main, 'WELCOME10')).toBeVisible({ timeout: 15_000 });
  await expect(row).toHaveCount(0);
});

test('an audience filter with no coupons says so and leads back to all coupons', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/admin/coupons', async (route) => {
    const response = await route.fetch();
    const body = JSON.parse(await response.text());
    body.data.coupons = body.data.coupons.filter((coupon: { audience: string }) => coupon.audience === 'public');
    await route.fulfill({ status: response.status, json: body });
  });

  await app.open('/coupons');
  await expect(couponRow(main, 'WELCOME10')).toBeVisible({ timeout: 15_000 });
  const filters = main.getByRole('group', 'عرض الكوبونات');
  await filters.getByRole('button', /^VIP/).tap();
  await expect(filters.getByRole('button', /^VIP/)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('لا توجد كوبونات VIP بعد.')).toBeVisible();
  await expect(couponRow(main, 'WELCOME10')).toHaveCount(0);

  await main.getByRole('button', 'مسح البحث والتصفية').tap();
  await expect(filters.getByRole('button', /^الكل/)).toHaveAttribute('aria-pressed', 'true');
  await expect(couponRow(main, 'WELCOME10')).toBeVisible();
});

test('the list finds a coupon by its code or its customer, says what it did, and copies its code', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // Stand-in: how often a coupon was used depends on what other tests bought.
  await browser.route('**/api/admin/coupons', async (route) => {
    const response = await route.fetch();
    const body = JSON.parse(await response.text());
    body.data.coupons = body.data.coupons.map((coupon: { code: string }) => (coupon.code === 'WELCOME10'
      ? { ...coupon, uses: 45, discount_given: 1889.5 } : { ...coupon, uses: 0, discount_given: 0 }));
    await route.fulfill({ status: response.status, json: body });
  });
  await app.open('/coupons');
  const used = couponRow(main, 'WELCOME10');
  await expect(used).toContainText('45', { timeout: 15_000 });
  await expect(used).toContainText('$1,889.50');

  const search = main.getByRole('searchbox', 'ابحث بالرمز أو الاسم أو العميل');
  await search.fill('rama');
  await expect(couponRow(main, 'VIP25')).toBeVisible();
  await expect(used).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => new URLSearchParams(location.search).get('q'))).toBe('rama');
  await search.fill('welcome');
  await expect(used).toBeVisible();
  await expect(couponRow(main, 'VIP25')).toHaveCount(0);

  await browser.evaluate(() => {
    (window as unknown as { copied: string[] }).copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { (window as unknown as { copied: string[] }).copied.push(text); } } });
  });
  await used.getByRole('button', 'نسخ الرمز WELCOME10').tap();
  await expect(screen.getByText('نُسخ الرمز WELCOME10')).toBeVisible();
  expect(await browser.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual(['WELCOME10']);
});

test('two coupons switched one after the other both stay as they were set, and the keyboard stays on the switch', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/coupons');
  const one = couponRow(main, 'SPRING15').getByRole('switch');
  const two = couponRow(main, 'WELCOME10').getByRole('switch');
  await expect(one).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
  // The list asked for after the first switch is taken now and comes last, with the second coupon as it was before.
  let lists = 0;
  await browser.route('**/api/admin/coupons', async (route) => {
    lists += 1;
    const late = lists === 1;
    const response = await route.fetch();
    const body = await response.text();
    if (late) await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.fulfill({ status: response.status, json: JSON.parse(body) });
  });
  try {
    await one.focus();
    await browser.keyboard.press('Space');
    await expect.poll(() => lists).toBe(1);
    await expect(one).toBeFocused();
    await two.tap();
    await expect(two).toHaveAttribute('aria-checked', 'false');
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await expect(one).toHaveAttribute('aria-checked', 'false');
    await expect(two).toHaveAttribute('aria-checked', 'false');
    await expect(two).toBeFocused();
  } finally {
    for (const status of [one, two]) {
      if (await status.getAttribute('aria-checked') === 'false') await status.tap();
      await expect(status).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 });
    }
  }
});

test('the discount takes the digits of an Arabic keyboard, and a percentage under one is refused', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/coupons');
  await screen.getByRole('main').getByRole('button', 'إضافة كوبون جديد').tap({ timeout: 15_000 });
  const dialog = screen.getByRole('dialog');
  const value = dialog.getByLabel('قيمة الخصم');
  await value.fill('');
  await value.focus();
  await browser.keyboard.type('١٢٫٥');
  await expect(value).toHaveValue('12.5');
  await value.fill('0.5');
  await dialog.getByLabel('اسم الكوبون').fill('Half a percent');
  await dialog.getByLabel('رمز الكوبون').fill('HALFPERCENT');
  await dialog.getByRole('button', 'إضافة الكوبون').tap();
  await expect(dialog.getByText('أدخل نسبة من 1 إلى 100')).toBeVisible();
  await expect(value).toBeFocused();
});
