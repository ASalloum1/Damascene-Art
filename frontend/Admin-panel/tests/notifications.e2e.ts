import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const endpoint = '**/api/admin/notifications';

test('Admin can retry a failed notification load', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.route(endpoint, route => route.abort());
  await app.open('/notifications');
  const main = screen.getByRole('main');
  const error = main.getByRole('alert');
  await expect(error).toContainText('تعذّر تحميل الإشعارات.');
  await browser.unroute(endpoint);
  await error.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByText(/BS-0002/)).toBeVisible();
  await expect(error).toHaveCount(0);
});

test('Admin sees an empty inbox before any notifications arrive', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.route(endpoint, route => route.fulfill({ json: { data: { notifications: [] } } }));
  await app.open('/notifications');
  const main = screen.getByRole('main');
  await expect(main.getByRole('status')).toHaveText('لا توجد إشعارات بعد. ستظهر التحديثات هنا.');
  await expect(main.getByRole('list')).toHaveCount(0);
  await expect(main.getByRole('button', 'تحديد الكل كمقروء')).toBeDisabled();
});

test('Admin sees separate days for settlement notifications across midnight', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.route(endpoint, async route => {
    const { data } = await (await route.fetch()).json();
    const settlement = (code: string) => data.notifications.find(item => item.title.includes(code));
    const notifications = [
      { ...settlement('BS-0002'), timestamp: '2026-03-20T00:01:00' },
      { ...settlement('BS-0001'), timestamp: '2026-03-19T23:59:00' },
    ];
    await route.fulfill({ json: { data: { notifications } } });
  });
  await app.open('/notifications');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(['20 آذار 2026', '19 آذار 2026']);
  await expect(main.getByRole('list')).toContainText(['BS-0002', 'BS-0001']);
});

test('the Admin bell opens a daily timeline with persistent filters and read actions', { session: 'admin' }, async ({ app, browser, screen }) => {
  await app.open('/');
  const banner = screen.getByRole('banner');
  await banner.getByRole('button', /^الإشعارات/).tap();
  const panel = banner.getByRole('dialog', 'لوحة الإشعارات');
  await expect(panel.getByRole('heading', 'الإشعارات')).toBeVisible();
  await expect(panel.getByText(/نقص في دفعة تسوية BS-0002/)).toBeVisible();
  await expect(panel.getByRole('button', 'تحديد كمقروء')).toHaveCount(0);
  await panel.getByRole('link', 'جميع الإشعارات').tap();
  await expect(browser).toHaveURL(/\/notifications$/);
  await expect(banner.getByText('الإشعارات')).toBeVisible();
  await expect(screen.getByRole('heading', { level: 1 })).toHaveCount(1);
  const main = screen.getByRole('main');
  const status = main.getByRole('group', 'حالة القراءة');
  const unread = status.getByRole('button', /^غير مقروءة \d+$/);
  const type = main.getByRole('combobox', 'نوع الإشعار');
  const allRead = main.getByRole('button', 'تحديد الكل كمقروء');
  await expect(main.getByRole('heading', 'الإشعارات', { level: 1 })).toBeVisible();
  for (const control of [status, type, allRead]) expect((await control.boundingBox())?.height).toBe(42);

  await unread.tap();
  await type.selectOption({ label: 'المالية' });
  await expect(browser).toHaveURL(/\/notifications\?(?=.*unread=1)(?=.*category=financial)/);
  await browser.reload();
  await expect(unread).toHaveAttribute('aria-pressed', 'true');
  await expect(type).toHaveValue('financial');

  // Both shortfalls from the settlement seed belong to the same calendar day.
  const day = main.getByRole('list').filter({ hasText: 'BS-0002' });
  await expect(day).toContainText('BS-0001');
  await expect(main.getByRole('heading', /[0-9]+ .+ [0-9]{4}/, { level: 2 }).first()).toBeVisible();
  const first = day.getByRole('listitem').filter({ hasText: 'BS-0002' });
  await first.getByRole('button', 'تحديد كمقروء').tap();
  await expect(main.getByText(/BS-0002/)).toHaveCount(0);
  await expect(main.getByText(/BS-0001/)).toBeVisible();
  await browser.reload();
  await expect(main.getByText(/BS-0001/)).toBeVisible();
  await expect(main.getByText(/BS-0002/)).toHaveCount(0);

  await allRead.tap();
  await expect(main.getByRole('status')).toContainText('لا توجد إشعارات تطابق التصفية.');
  await expect(allRead).toBeDisabled();
  await expect(banner.getByRole('button', 'الإشعارات (0)')).toBeVisible();
  await browser.reload();
  await expect(main.getByRole('status')).toContainText('لا توجد إشعارات تطابق التصفية.');
  await status.getByRole('button', 'الكل').tap();
  await expect(day).toContainText('BS-0001');
  await type.selectOption({ label: 'كل الأنواع' });
  await expect(browser).toHaveURL(/\/notifications$/);
});
