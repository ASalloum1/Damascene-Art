import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInCustomer } from './support/customerApi.ts';

// The messages page by keyboard and on a phone (#404): the focus is where the next step is, the search forgives spelling,
// and an address that names nothing is no dead end.

const supportList = /\/api\/staff\/support-conversations$/;

test('in customer support the focus follows the work, and the search forgives spelling and finds a phone number', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const mark = String(Date.now()).slice(-7);
  const customer = await signInCustomer(app.baseUrl, credentials.user('customer').username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');
  const written = new FormData();
  written.set('subject', `صينية أرابيسك ${mark}`);
  written.set('body', 'هل يمكن حفر اسم عليها؟');
  const started = await customer('/api/customers/support-conversations', { method: 'POST', body: written });
  expect(started.status).toBe(201);

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/messages?tab=support');
  const inbox = screen.getByRole('region', 'صندوق دعم العملاء');
  const row = inbox.getByRole('listitem').filter({ hasText: mark });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByRole('tabpanel')).toContainText(/بانتظار الردّ/);
  const search = inbox.getByRole('searchbox');
  await search.fill(`صينيه ارابيسك ${mark}`);
  await expect(inbox.getByRole('listitem')).toHaveCount(1);
  const phone = await browser.evaluate(async (part: string) => {
    const { data } = await (await fetch('/api/staff/support-conversations', { headers: { Accept: 'application/json' } })).json();
    return data.conversations.find((talk: { subject: string }) => talk.subject.includes(part)).customer.phone;
  }, mark);
  await search.fill(phone);
  await expect(row).toBeVisible();
  await search.fill(mark);

  await row.getByRole('button').focus();
  await browser.keyboard.press('Enter');
  const reply = screen.getByLabel('نص رد الدعم');
  await expect(reply).toBeFocused({ timeout: 15_000 });
  await screen.getByRole('button', 'استلام المحادثة').tap();
  await expect(screen.getByRole('button', 'إلغاء الاستلام')).toBeVisible();
  await expect(reply).toBeFocused();
  await reply.fill('نعم، ويستغرق ذلك أسبوعاً.');
  await screen.getByRole('button', 'إرسال').tap();
  await expect(reply).toHaveValue('');
  await expect(reply).toBeFocused();

  await screen.getByRole('button', 'إغلاق').tap();
  const reopen = screen.getByRole('button', 'إعادة فتح');
  await expect(reopen).toBeFocused({ timeout: 10_000 });
  await browser.keyboard.press('Enter');
  // Nobody has a reopened conversation, so the next step is claiming it.
  await expect(screen.getByRole('button', 'استلام المحادثة')).toBeFocused({ timeout: 10_000 });
});

test('a new internal conversation starts with a name and Enter', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/messages');
  await screen.getByRole('button', 'محادثة جديدة').tap({ timeout: 15_000 });
  const picker = screen.getByRole('dialog', 'اختر مديراً نشطاً');
  const people = browser.locator('.im-contact-btn');
  await expect(people.first()).toBeVisible({ timeout: 15_000 });
  const name = await browser.locator('.im-contact-btn strong').first().textContent();
  await browser.keyboard.type(String(name));
  await expect(people).toHaveCount(1);
  await browser.keyboard.press('Enter');
  await expect(picker).toBeHidden({ timeout: 10_000 });
  await expect(screen.getByRole('heading', String(name), { level: 2 })).toBeVisible();
  await expect(screen.getByLabel('نص الرسالة')).toBeFocused();
});

test('on a phone an address that names no conversation leads back to the list', { session: 'admin' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  for (const [address, back, list] of [
    ['/messages?conversationId=999999', 'العودة إلى المحادثات', 'قائمة المحادثات الداخلية'],
    ['/messages?tab=support&conversationId=999999', 'العودة إلى قائمة الدعم', 'صندوق دعم العملاء'],
    ['/messages?section=fulfillment&task=999999', 'العودة إلى المهام', 'رسائل مهام التجهيز'],
  ]) {
    await app.open(address);
    await screen.getByRole('button', back).tap({ timeout: 15_000 });
    await expect(screen.getByRole('region', list)).toBeVisible();
    await expect(browser).toHaveURL(/messages(?!.*999999)/);
  }
});

test('a message that comes while somebody reads further up leaves them there and says so', { session: 'admin' }, async ({ app, browser, screen }) => {
  // Stand-in: a conversation long enough to scroll, which gets one more message.
  const talk = {
    id: 7001, kind: 'customer_support', subject: 'محادثة طويلة', status: 'open', linked_record: null, unread_count: 0, last_message_at: '2026-12-20T10:00:00Z',
    customer: { id: 1, full_name: 'Rama Ali', email: 'rama@example.com', phone: null }, claimed_by: null, last_message: null,
  };
  const message = (id: number) => ({
    id, conversation_id: 7001, body: `رسالة رقم ${id}`, sender_role: 'customer', sender: { id: 1, full_name: 'Rama Ali' }, attachments: [], created_at: '2026-12-20T10:00:00Z',
  });
  let count = 60;
  await browser.route(supportList, (route) => route.fulfill({ json: { data: { conversations: [talk], total_unread_count: 0 } } }));
  await browser.route(/\/api\/staff\/support-conversations\/7001$/, (route) => route.fulfill({ json: { data: { conversation: talk, messages: Array.from({ length: count }, (_, index) => message(index + 1)) } } }));
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/messages?tab=support&conversationId=7001');
  const log = screen.getByRole('log');
  await expect(log.getByText('رسالة رقم 60')).toBeVisible({ timeout: 15_000 });
  const place = () => browser.evaluate(() => { const box = document.querySelector('[role=log]')!; return Math.round(box.scrollHeight - box.scrollTop - box.clientHeight); });
  await expect.poll(place).toBeLessThan(5);
  const arrives = async () => { count += 1; await browser.evaluate(() => { window.dispatchEvent(new Event('support-messages-refresh')); }); };

  await arrives();
  await expect(log.getByText('رسالة رقم 61')).toBeVisible();
  await expect.poll(place).toBeLessThan(5);

  await browser.evaluate(() => { document.querySelector('[role=log]')!.scrollTop = 200; });
  await arrives();
  const below = log.getByRole('button', 'رسالة جديدة');
  await expect(below).toBeVisible();
  expect(await browser.evaluate(() => document.querySelector('[role=log]')!.scrollTop)).toBe(200);
  await below.tap();
  await expect.poll(place).toBeLessThan(5);
  await expect(below).toHaveCount(0);
});
