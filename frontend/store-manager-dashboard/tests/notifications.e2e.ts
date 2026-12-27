import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { notificationsAnswer } from '../../tests/support/notificationsAnswer.mjs';
import { choosePreference } from './support/staffShell';
import { browserApi, signInStaff, switchStaff } from './support/staffSignIn';

for (const recipient of ['manager', 'online']) {
  const session = recipient === 'manager' ? 'store-manager' : 'online-manager';
  const endpoint = `**/api/${session}/notifications?*`;

  test(`the ${recipient} can retry a failed notification load`, { session }, async ({ app, browser, screen }) => {
    await browser.route(endpoint, route => route.abort());
    await app.open('/store/notifications');
    const main = screen.getByRole('main');
    const error = main.getByRole('alert');
    await expect(error).toContainText('تعذّر تحميل الإشعارات');
    await browser.unroute(endpoint);
    const [response] = await Promise.all([
      browser.waitForResponse(endpoint),
      error.getByRole('button', 'إعادة المحاولة').tap(),
    ]);
    expect(response.status).toBe(200);
    await expect(error).toHaveCount(0);
    await expect(main.getByRole('list').first().or(main.getByText('لا توجد إشعارات بعد. ستظهر التحديثات هنا.'))).toBeVisible();
  });

  test(`the ${recipient} sees an empty inbox before any notifications arrive`, { session }, async ({ app, browser, screen }) => {
    await browser.route(endpoint, route => route.fulfill({ json: notificationsAnswer(route.request.url, []) }));
    await app.open('/store/notifications');
    const main = screen.getByRole('main');
    await expect(main.getByRole('status')).toHaveText('لا توجد إشعارات بعد. ستظهر التحديثات هنا.');
    await expect(main.getByRole('list')).toHaveCount(0);
    await expect(main.getByRole('button', 'تحديد الكل كمقروء')).toBeDisabled();
  });

  test(`the ${recipient} bell opens a daily timeline with persistent filters and read actions`, async ({ app, browser, screen }) => {
    // Deliver two real notifications to the same manager, including the initially empty online inbox.
    await signInStaff({ app, browser, screen }, credentials.user('manager2'));
    const target = credentials.user(recipient);
    const path = '/api/staff/internal-conversations';
    const contacts = await browserApi(browser, path + '/contacts');
    const contact = contacts.payload.data.contacts.find(person => person.email === target.username);
    const conversation = await browserApi(browser, path, 'POST', { recipient_user_id: contact.id });
    const id = conversation.payload.data.conversation.id;
    const first = 'يرجى مراجعة أصناف الدفعة الأولى';
    const second = 'تم تسليم الدفعة الثانية';
    for (const body of [first, second]) {
      const sent = await browserApi(browser, path + '/' + id + '/messages', 'POST', { body });
      expect(sent.status).toBe(201);
    }
    await switchStaff({ app, browser, screen }, target);
    const banner = screen.getByRole('banner');
    await banner.getByRole('button', /^الإشعارات/).tap();
    const panel = banner.getByRole('dialog', 'لوحة الإشعارات');
    await expect(panel.getByRole('heading', 'الإشعارات')).toBeVisible();
    await expect(panel.getByText(second)).toBeVisible();
    await expect(panel.getByRole('button', 'تحديد كمقروء')).toHaveCount(0);
    await panel.getByRole('link', 'جميع الإشعارات').tap();
    await expect(browser).toHaveURL('/store/notifications');
    await expect(screen.getByRole('heading', { level: 1 })).toHaveCount(1);
    const main = screen.getByRole('main');
    const status = main.getByRole('group', 'حالة القراءة');
    const unread = status.getByRole('button', /^غير مقروءة \d+$/);
    const type = main.getByRole('combobox', 'نوع الإشعار');
    const allRead = main.getByRole('button', 'تحديد الكل كمقروء');
    for (const control of [status, type, allRead]) expect((await control.boundingBox())?.height).toBe(40);
    await unread.tap();
    await type.selectOption({ label: 'الرسائل' });
    await expect(browser).toHaveURL(/\/store\/notifications\?(?=.*unread=1)(?=.*category=message)/);
    await browser.reload();
    await expect(unread).toHaveAttribute('aria-pressed', 'true');
    await expect(type).toHaveValue('message');
    const day = main.getByRole('list').filter({ hasText: second });
    await expect(day).toContainText(first);
    await expect(main.getByRole('heading', { level: 2 })).toHaveText('غير مقروءة 2');
    await day.getByRole('listitem').filter({ hasText: first }).getByRole('button', 'تحديد كمقروء').tap();
    await expect(main.getByText(first)).toHaveCount(0);
    await expect(main.getByText(second)).toBeVisible();
    await browser.reload();
    await expect(main.getByText(second)).toBeVisible();
    await expect(main.getByText(first)).toHaveCount(0);
    await allRead.tap();
    await expect(main.getByRole('status')).toContainText('لا توجد إشعارات تطابق التصفية.');
    await expect(allRead).toBeDisabled();
    await expect(banner.getByRole('button', 'الإشعارات (0)')).toBeVisible();
    await browser.reload();
    await expect(main.getByRole('status')).toContainText('لا توجد إشعارات تطابق التصفية.');
    await status.getByRole('button', 'الكل').tap();
    await expect(day).toContainText(first);
    await type.selectOption({ label: 'كل الأنواع' });
    await expect(browser).toHaveURL('/store/notifications');
    // Keep the delivered messages, but move their timestamps across local midnight.
    const { data } = (await browserApi(browser, `/api/${session}/notifications`)).payload;
    const message = (body: string) => data.notifications.find(item => item.description === body);
    const notifications = [
      { ...message(second), timestamp: '2026-03-20T00:01:00+03:00' },
      { ...message(first), timestamp: '2026-03-19T23:59:00+03:00' },
    ];
    await browser.route(endpoint, route => route.fulfill({ json: notificationsAnswer(route.request.url, notifications) }));
    await browser.reload();
    await expect(main.getByRole('heading', { level: 2 })).toHaveText(['الجمعة، 20 آذار', 'الخميس، 19 آذار']);
    await expect(main.getByRole('list')).toContainText([second, first]);
    await expect(main.getByRole('list')).toContainText(['12:01 ص', '11:59 م']);
    await expect(main.getByRole('list').first()).toContainText(/رسالة داخلية من \u2068[^\u2069]+\u2069/);
    // The sentence is in the reader's language; the message inside it stays as it was written.
    await choosePreference(screen, 'اللغة', 'English');
    await expect(main.getByRole('list')).toContainText([/Internal message from \u2068[^\u2069]+\u2069/, /Internal message from/]);
    await expect(main.getByRole('list')).toContainText([/12:01\sAM/, /11:59\sPM/]);
    await expect(main.getByRole('heading', { level: 2 })).toHaveText(['Fri 20 Mar', 'Thu 19 Mar']);
    await main.getByText(second).tap();
    await expect(browser).toHaveURL(new RegExp('/store/messages\\?.*conversation=' + id + '(?:&|$)'));
    await expect(main.getByText(first).first()).toBeVisible();
  });
}
