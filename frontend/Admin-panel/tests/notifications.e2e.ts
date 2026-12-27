import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { notificationsAnswer } from '../../tests/support/notificationsAnswer.mjs';

const endpoint = '**/api/admin/notifications?*';

async function switchToEnglish(browser) {
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await browser.reload();
}

test('Admin can retry a failed notification load', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.route(endpoint, route => route.abort());
  await app.open('/notifications');
  const main = screen.getByRole('main');
  const error = main.getByRole('alert');
  await expect(error).toContainText('تعذّر تحميل الإشعارات');
  await browser.unroute(endpoint);
  await error.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByText(/BS-0002/)).toBeVisible();
  await expect(error).toHaveCount(0);
});

test('Admin sees an empty inbox before any notifications arrive', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.route(endpoint, route => route.fulfill({ json: notificationsAnswer(route.request.url, []) }));
  await app.open('/notifications');
  const main = screen.getByRole('main');
  await expect(main.getByRole('status')).toHaveText('لا توجد إشعارات بعد. ستظهر التحديثات هنا.');
  await expect(main.getByRole('list')).toHaveCount(0);
  await expect(main.getByRole('button', 'تحديد الكل كمقروء')).toBeDisabled();
});

/** Lists the two seeded settlement shortages alone, read, on either side of midnight. */
async function listSettlements(app, browser) {
  await app.open('/');
  const { data } = await browser.evaluate(() => fetch('/api/admin/notifications', { headers: { Accept: 'application/json' } }).then((response) => response.json()));
  const settlement = (code: string) => data.notifications.find(item => item.title.includes(code));
  const notifications = [
    { ...settlement('BS-0002'), read: true, timestamp: '2026-03-20T00:01:00+03:00' },
    { ...settlement('BS-0001'), read: true, timestamp: '2026-03-19T23:59:00+03:00' },
  ];
  await browser.route(endpoint, (route) => route.fulfill({ json: notificationsAnswer(route.request.url, notifications) }));
}

test('Admin sees separate days for settlement notifications across midnight', { session: 'admin' }, async ({ app, browser, screen }) => {
  await listSettlements(app, browser);
  await app.open('/notifications');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(['الجمعة، 20 آذار', 'الخميس، 19 آذار']);
  await expect(main.getByRole('list')).toContainText(['BS-0002', 'BS-0001']);
  await expect(main.getByRole('list')).toContainText(['12:01 ص', '11:59 م']);
  await switchToEnglish(browser);
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(['Fri 20 Mar', 'Thu 19 Mar']);
  await expect(main.getByRole('list')).toContainText([/12:01\sAM/, /11:59\sPM/]);
});

test('Admin reads a settlement shortage in either language, each amount with its dollar sign first', { session: 'admin' }, async ({ app, browser, screen }) => {
  await listSettlements(app, browser);
  await app.open('/notifications');
  const entry = screen.getByRole('main').getByRole('listitem').filter({ hasText: 'BS-0001' });
  await expect(entry).toContainText(/أرسل الأونلاين \$200 إلى \u2068[^\u2069]+\u2069، ووصل \$180 فقط\. الفرق البالغ \$20 قيد التحقق\./);
  // Inside a right-to-left sentence the sign must still stand before the digits.
  const amounts = await browser.evaluate(() => {
    const row = Array.from(document.querySelectorAll('main li')).find((item) => item.textContent?.includes('BS-0001'))!;
    return Array.from(row.querySelectorAll('bdi[dir="ltr"]'), ({ firstChild, textContent }) => {
      const left = (index: number) => {
        const range = document.createRange();
        range.setStart(firstChild!, index);
        range.setEnd(firstChild!, index + 1);
        return range.getBoundingClientRect().left;
      };
      return { textContent, signFirst: left(0) < left(1) };
    });
  });
  expect(amounts).toEqual(['$200', '$180', '$20'].map((textContent) => ({ textContent, signFirst: true })));

  await switchToEnglish(browser);
  await expect(entry).toContainText('Settlement payment shortage \u2066BS-0001\u2069');
  await expect(entry).toContainText(/The Online Store sent \$200 to \u2068[^\u2069]+\u2069 and only \$180 arrived\. The difference of \$20 is under review\./);
});

test('the arrow to all notifications points the way the page reads', { session: 'admin' }, async ({ app, browser, screen }) => {
  const arrow = () => browser.evaluate(() => document.querySelector('[popover]:popover-open a[href$="/notifications"] svg')?.getAttribute('class') ?? '');
  await app.open('/');
  await screen.getByRole('button', /^الإشعارات/).tap();
  await expect(screen.getByRole('link', 'جميع الإشعارات')).toBeVisible();
  expect(await arrow()).toContain('lucide-arrow-up-left');
  await switchToEnglish(browser);
  await screen.getByRole('button', /^Notifications/).tap();
  await expect(screen.getByRole('link', 'All notifications')).toBeVisible();
  expect(await arrow()).toContain('lucide-arrow-up-right');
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
  await expect(screen.getByRole('heading', { level: 1 })).toHaveCount(1);
  const main = screen.getByRole('main');
  const status = main.getByRole('group', 'حالة القراءة');
  const unread = status.getByRole('button', /^غير مقروءة \d+$/);
  const type = main.getByRole('combobox', 'نوع الإشعار');
  const allRead = main.getByRole('button', 'تحديد الكل كمقروء');
  await expect(main.getByRole('heading', 'الإشعارات', { level: 1 })).toBeVisible();
  for (const control of [status, type, allRead]) expect((await control.boundingBox())?.height).toBe(40);

  await unread.tap();
  await type.selectOption({ label: 'المالية' });
  await expect(browser).toHaveURL(/\/notifications\?(?=.*unread=1)(?=.*category=financial)/);
  await browser.reload();
  await expect(unread).toHaveAttribute('aria-pressed', 'true');
  await expect(type).toHaveValue('financial');

  // Both shortfalls from the settlement seed belong to the same calendar day.
  const day = main.getByRole('list').filter({ hasText: 'BS-0002' });
  await expect(day).toContainText('BS-0001');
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

// #404: a year of work holds more than a thousand of them, so the page asks for what it shows.
test('the unread ones stand first, a row that is read keeps its place, and the rest comes a page at a time', { session: 'admin' }, async ({ app, browser, screen }) => {
  const day = 24 * 60 * 60 * 1000;
  const row = (id: number, read: boolean, days: number) => ({
    id, read, type: 'order', type_label: '', title: `طلب رقم ${id}`, description: 'تم استلام طلب جديد.', link: '/admin/orders', timestamp: new Date(Date.now() - days * day).toISOString(),
  });
  // Two unread ones are older than everything that was read.
  const notifications = [row(900, false, 0), ...Array.from({ length: 30 }, (_, i) => row(800 - i, true, 1)), row(20, false, 3), row(10, false, 4)];
  const asked: string[] = [];
  await browser.route(endpoint, async (route) => {
    asked.push(new URL(route.request.url).search);
    await route.fulfill({ json: notificationsAnswer(route.request.url, notifications) });
  });
  await browser.route('**/api/admin/notifications/*/read', (route) => route.fulfill({ json: { data: { notification: {} } } }));
  await app.open('/notifications');
  const main = screen.getByRole('main');
  const lists = main.getByRole('list');
  const titles = () => browser.evaluate(() => Array.from(document.querySelectorAll('main li strong')).slice(0, 4).map((title) => title.textContent));
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(['غير مقروءة 3', 'أمس']);
  expect(await titles()).toEqual(['طلب رقم 900', 'طلب رقم 20', 'طلب رقم 10', 'طلب رقم 800']);
  await expect(lists.nth(1).getByRole('listitem')).toHaveCount(25);

  await lists.first().getByRole('listitem').filter({ hasText: 'طلب رقم 20' }).getByRole('button', 'تحديد كمقروء').tap();
  await expect(main.getByRole('heading', { level: 2 })).toHaveText(['غير مقروءة 2', 'أمس']);
  await expect(screen.getByRole('button', 'الإشعارات (2)')).toBeVisible();
  expect(await titles()).toEqual(['طلب رقم 900', 'طلب رقم 20', 'طلب رقم 10', 'طلب رقم 800']);
  // The pressed button goes; the keyboard stays on its row.
  await expect.poll(() => browser.evaluate(() => document.activeElement?.closest('li')?.textContent ?? '')).toContain('طلب رقم 20');

  await main.getByRole('button', 'عرض المزيد (بقي 5)').tap();
  await expect(lists.nth(1).getByRole('listitem')).toHaveCount(30);
  await expect(main.getByRole('button', /^عرض المزيد/)).toHaveCount(0);
  expect(asked.every((query) => Number(new URLSearchParams(query).get('per_page')) <= 25)).toBe(true);
});
