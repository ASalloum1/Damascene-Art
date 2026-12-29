import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, expect } from 'e2e';
import type { Page } from 'playwright-core';
import { capturedEmails } from '../../tests/support/capturedEmails.mjs';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { journey } from './shop.js';

afterEach(removeRealSizePhotos);

// Listen before navigation. Never save the private channel keys or the message contents.
function listen(page: Page) {
  const channels = new Set<string>();
  const support: number[] = [];
  page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => {
    const { event, channel, data } = JSON.parse(String(payload));
    if (event === 'pusher_internal:subscription_succeeded') channels.add(channel.split('.').slice(0, -1).join('.'));
    if (event === 'support.conversation.updated') support.push(JSON.parse(data).conversation_id);
  }));
  return {
    support,
    ready: (name: string) => expect.poll(() => channels.has(`private-${name}`), {
      timeout: 15_000, message: `waiting for ${name} to subscribe`,
    }).toBe(true),
  };
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const inThread = (page: Page, text: string) => page.getByRole('log').getByText(text, { exact: true }).waitFor();
async function send(page: Page, field: string, text: string) {
  await page.getByLabel(field, { exact: true }).fill(text);
  await button(page, 'إرسال').click();
  await inThread(page, text);
}

journey('Support reaches only the shared inbox, staff can coordinate, logout isolates the portals and disabling a manager revokes the phone too', async ({ login, db, check, url }) => {
  const online = await login('online');
  const customer = await login('customer', online.context());
  const admin = await login('admin');
  const branch = await login('manager');
  const inbox = listen(online), desk = listen(admin), store = listen(branch), buyer = listen(customer);
  const get = (page: Page, path: string) => page.request.get(path, { headers: { Origin: url, Accept: 'application/json' } });
  const email = 'manager1@example.com';
  const manager = db.prepare('select id from users where email = ?').get(email)!;

  await online.goto('/store/messages?tab=support');
  await admin.goto('/admin/messages?tab=support');
  await branch.goto('/store/messages?tab=support');
  await branch.waitForURL(/tab=internal/);
  assert.equal(await branch.getByRole('tab', { name: /دعم العملاء/ }).count(), 0);
  await inbox.ready('support-inbox');
  await desk.ready('support-inbox');
  await store.ready(`App.Models.User.${manager.id}`);
  await customer.goto('/contact?new');
  const subject = 'العناية بعلبة الصدف';
  const question = 'هل أستعمل قطعة قماش جافة لتنظيف الغطاء بالصورة؟';
  const reply = 'نعم، امسح الغطاء برفق بقماش جاف.';
  const rules = readFileSync('../../backend/app/Http/Requests/customers/StartSupportConversationRequest.php', 'utf8');
  const limit = rules.match(/'image'\s*=>[^\]]*'max:(\d+)'/);
  assert.ok(limit, 'Read the contact image limit from StartSupportConversationRequest');
  const photo = realSizePhoto('tests/fixtures/product-request.png', 'lid.png', laravelMaxBytes(Number(limit[1])));
  const form = customer.getByRole('main');
  await form.getByLabel('الموضوع', { exact: true }).fill(subject);
  await form.getByLabel('الرسالة', { exact: true }).fill(question);
  await form.getByLabel('ملف الصورة').setInputFiles(photo);
  await button(customer, 'إزالة الصورة').click();
  await form.getByLabel('ملف الصورة').setInputFiles(photo);
  await button(customer, 'إرسال الرسالة').click();
  await inThread(customer, question);
  const id = Number(new URL(customer.url()).searchParams.get('conversation'));
  assert.ok(id);
  await buyer.ready(`support-conversations.${id}`);
  const file = db.prepare(`select a.id, a.size_bytes from conversation_message_attachments a
    join conversation_messages m on m.id = a.message_id join users u on u.id = m.sender_user_id
    where m.conversation_id = ? and m.body = ? and u.email = 'customer1@example.com'`).get(id, question)!;
  assert.equal(file.size_bytes, readFileSync(photo).length);
  const thread = `/api/staff/support-conversations/${id}`;
  const attachment = `${thread}/attachments/${file.id}`;
  // The contact form also opens a conversation. Both records must lead to a single bell entry.
  await admin.getByRole('region', { name: 'صندوق دعم العملاء' }).getByRole('button', { name: new RegExp(subject) }).waitFor();
  await admin.getByRole('button', { name: /^الإشعارات/ }).click();
  const bell = admin.getByRole('dialog', { name: 'لوحة الإشعارات' });
  const entry = bell.getByRole('button').filter({ hasText: question });
  await entry.waitFor();
  await check(admin, 'first-contact-bell');
  assert.equal(await entry.or(bell.getByRole('button').filter({ hasText: subject })).count(), 1);
  assert.equal(db.prepare("select count(*) as n from system_notifications where audience = 'admin' and (description = ? or description like ?)")
    .get(question, `%${subject}%`)?.n, 1);
  await admin.keyboard.press('Escape');
  for (const staff of [admin, online]) {
    await staff.getByRole('region', { name: 'صندوق دعم العملاء' }).getByRole('button', { name: new RegExp(subject) }).click();
    await inThread(staff, question);
    await staff.getByRole('log').getByRole('img').evaluate((img: HTMLImageElement) => img.decode());
    assert.ok((await (await get(staff, attachment)).body()).equals(readFileSync(photo)));
  }
  assert.ok(desk.support.includes(id) && inbox.support.includes(id));
  assert.deepEqual(db.prepare('select audience from system_notifications where description = ? order by audience')
    .all(question).map(row => row.audience), ['admin', 'online-manager']);
  for (const path of ['/api/staff/support-conversations', thread, attachment]) {
    assert.equal((await get(branch, path)).status(), 403, path);
  }
  await button(online, 'استلام المحادثة').click();
  await admin.getByText(/مستلمة بواسطة/).waitFor();
  await send(online, 'نص رد الدعم', reply);
  await inThread(customer, reply);
  await inThread(admin, reply);
  assert.ok(!store.support.includes(id));
  assert.equal(db.prepare(`select u.email from conversations c join users u on u.id = c.claimed_by_user_id
    join conversation_messages m on m.conversation_id = c.id and m.sender_user_id = u.id
    where c.id = ? and m.body = ?`).get(id, reply)?.email, 'online.manager@example.com');
  await check(admin, 'admin-support');
  await check(online, 'online-claimed');
  await customer.reload();
  await inThread(customer, reply);
  await check(customer, 'customer-reply');

  await customer.getByRole('banner').getByRole('button', { name: /^(حسابي: |القائمة$)/ }).click();
  await button(customer, 'تسجيل الخروج').click();
  await customer.waitForURL('/');
  assert.equal((await get(customer, '/api/customers/me')).status(), 401);
  assert.equal((await get(online, '/api/staff/me')).status(), 200);
  await online.reload();
  await inThread(online, reply);

  await button(branch, 'محادثة جديدة').click();
  await branch.getByRole('dialog').getByRole('button', { name: /مدير متجر إلكتروني/ }).click();
  await branch.getByLabel('نص الرسالة').waitFor();
  await online.goto(branch.url());
  const direct = Number(new URL(branch.url()).searchParams.get('conversationId'));
  assert.ok(direct);
  await inbox.ready(`internal-conversations.${direct}`);
  const note = 'راجعت صور العلبة وسأتابع تجهيزها.';
  await send(branch, 'نص الرسالة', note);
  await inThread(online, note);
  assert.equal(db.prepare('select sender_user_id from conversation_messages where conversation_id = ? and body = ?').get(direct, note)?.sender_user_id, manager.id);
  await check(online, 'internal-message');

  const task = db.prepare(`select a.id from order_item_allocations a join stores s on s.id = a.store_id
    join store_managers m on m.id = s.store_manager_id where m.user_id = ? and a.fulfillment_status != 'replaced'
    and (a.fulfillment_status = 'reserved' or exists (select 1 from order_fulfillment_messages f where f.order_item_allocation_id = a.id))
    order by a.fulfillment_status = 'reserved' desc, a.id desc limit 1`).get(manager.id)!;
  const path = `/store/messages?tab=internal&section=fulfillment&task=${task.id}`;
  await branch.goto(path);
  await online.goto(path);
  await store.ready('fulfillment-messages');
  await branch.getByLabel('نص رسالة التجهيز').waitFor();
  const packing = 'يرجى لف القطعة جيداً قبل التسليم.';
  await send(online, 'نص رسالة التجهيز', packing);
  await inThread(branch, packing);
  assert.equal(db.prepare(`select u.email from order_fulfillment_messages f join users u on u.id = f.actor_user_id
    where order_item_allocation_id = ? and f.body = ?`).get(task.id, packing)?.email, 'online.manager@example.com');
  await check(branch, 'branch-fulfillment');

  await branch.goto('/store/pos');
  const pairing = branch.waitForResponse('**/api/store-manager/pos/pairing-codes');
  await button(branch, 'ربط الهاتف كقارئ').click();
  await branch.getByRole('img', { name: 'رمز ربط الهاتف' }).waitFor();
  const { code } = await (await pairing).json();
  const phone = await branch.context().browser()!.newContext({ baseURL: url, viewport: { width: 390, height: 844 } });
  try {
    const scanner = await phone.newPage();
    const heartbeat = scanner.waitForResponse('**/api/pos/phone/heartbeat');
    await scanner.goto(`/store/phone-scanner#${code}`);
    assert.equal((await heartbeat).status(), 200);
    const devices = db.prepare(`select count(*) as n from pos_phone_devices d join personal_access_tokens t on t.id = d.token_id
      where d.user_id = ? and t.abilities = '["pos:scan"]'`);
    assert.equal(devices.get(manager.id)?.n, 1);
    await admin.goto('/admin/users');
    const main = admin.getByRole('main');
    await main.getByRole('searchbox', { name: /بحث بالاسم أو البريد/ }).fill(email);
    await main.getByRole('row').filter({ hasText: email }).getByRole('button', { name: /^خيارات / }).click();
    await admin.getByRole('menuitem', { name: 'تعطيل الحساب' }).click();
    const warning = admin.getByRole('dialog', { name: /^تعطيل حساب / });
    await warning.getByText(/عددها الآن: 1/).waitFor();
    await check(admin, 'disable-impact');
    assert.equal((await get(branch, '/api/staff/me')).status(), 200);
    // Keep using the paired credential even if the scanner has already cleared it on the next heartbeat.
    const token = await scanner.evaluate(() => localStorage.getItem('damascene-phone-scanner-token'));
    const phoneStatus = async () => (await fetch(new URL('/api/pos/phone', url), {
      headers: { Authorization: 'Bearer ' + token },
    })).status;
    assert.equal(await phoneStatus(), 200);
    const disabled = admin.waitForResponse(`**/api/admin/users/${manager.id}/status`);
    await warning.getByRole('button', { name: 'تعطيل الحساب' }).click();
    assert.equal((await disabled).status(), 200);
    assert.equal((await get(branch, '/api/staff/me')).status(), 401);
    assert.equal(await phoneStatus(), 401);
    assert.equal(devices.get(manager.id)?.n, 0);
    assert.equal(db.prepare('select status from users where id = ?').get(manager.id)?.status, 'disabled');
    await branch.reload();
    await branch.getByRole('heading', { name: 'دخول المدراء' }).waitFor();
    await scanner.getByText('انتهى ربط هذا الهاتف.').waitFor();
    await check(branch, 'branch-revoked');
    assert.equal(capturedEmails().length, 0);
  } finally {
    await phone.close();
  }
});
