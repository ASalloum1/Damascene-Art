import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Seeded by backend/database/seeders/CouponSeeder.php: WELCOME10 is a public
// coupon and VIP25 belongs to customer1 (Rama Ali). customer2 is Omar Khaled.
test('an admin issues a VIP coupon to one customer, pauses it and deletes it', { session: 'admin' }, async ({ app, browser, screen }) => {
  const code = `GOLD${String(Date.now()).slice(-8)}`;
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');

  await app.open('/coupons');
  await expect(main.getByRole('heading', 'الكوبونات', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('listitem').filter({ hasText: 'WELCOME10' })).toContainText('كل العملاء');
  await expect(main.getByRole('listitem').filter({ hasText: 'VIP25' })).toContainText('Rama Ali');

  await main.getByRole('button', 'إضافة كوبون جديد').tap();
  // Each choice is a card whose label takes the click, as a user clicks it.
  await dialog.getByText('خاص بعميل واحد تختاره.').tap();
  await expect(dialog.getByRole('radio', /^VIP/)).toBeChecked();
  await dialog.getByText('Omar Khaled', { exact: true }).tap();
  await expect(dialog.getByRole('radio', /^Omar Khaled/)).toBeChecked();
  await dialog.getByLabel('اسم الكوبون').fill('Gold customer');
  await dialog.getByLabel('رمز الكوبون').fill('welcome10');
  await dialog.getByText('قيمة ثابتة ($)', { exact: true }).tap();
  await expect(dialog.getByRole('radio', 'قيمة ثابتة ($)')).toBeChecked();
  await dialog.getByLabel('قيمة الخصم').fill('30');
  await dialog.getByRole('button', 'إنشاء الكوبون').tap();
  await expect(dialog.getByText('هذا الرمز مستخدم لكوبون آخر')).toBeVisible();

  await dialog.getByLabel('رمز الكوبون').fill(code);
  await dialog.getByRole('button', 'إنشاء الكوبون').tap();
  await expect(dialog).toHaveCount(0);
  const ticket = main.getByRole('listitem').filter({ hasText: code });
  await expect(ticket).toContainText('VIP: Omar Khaled');
  await expect(ticket).toContainText('$30');
  const status = ticket.getByRole('switch', `الكوبون ${code} فعّال`);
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
  await expect(ticket).toContainText('متوقف');
  await browser.reload();
  await expect(ticket).toContainText('متوقف', { timeout: 15_000 });

  await ticket.getByRole('button', `حذف ${code}`).tap();
  const deletion = screen.getByRole('dialog', 'حذف الكوبون');
  await expect(deletion).toContainText(`حذف الكوبون ${code} نهائياً؟`);
  await deletion.getByRole('button', 'حذف', { exact: true }).tap();
  await expect(ticket).toHaveCount(0);
  await browser.reload();
  await expect(main.getByRole('listitem').filter({ hasText: 'WELCOME10' })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('listitem').filter({ hasText: code })).toHaveCount(0);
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
  await expect(main.getByRole('listitem').filter({ hasText: 'WELCOME10' })).toBeVisible({ timeout: 15_000 });
  const filters = main.getByRole('group', 'عرض الكوبونات');
  await filters.getByRole('button', /^VIP/).tap();
  await expect(filters.getByRole('button', /^VIP/)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('لا توجد كوبونات VIP بعد.')).toBeVisible();
  await expect(main.getByRole('listitem').filter({ hasText: 'WELCOME10' })).toHaveCount(0);

  await main.getByRole('button', 'عرض كل الكوبونات').tap();
  await expect(filters.getByRole('button', /^الكل/)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('listitem').filter({ hasText: 'WELCOME10' })).toBeVisible();
});
