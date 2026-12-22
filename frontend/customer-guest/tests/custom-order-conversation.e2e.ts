import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { createStaffJar } from './support/staff-jar.mjs';

// #262: the admin messages a customer about their custom order. The customer finds the
// conversation on the support page, linked to that order as «طلب مخصص #…», and replies.
// The admin's side, from the board, is Admin-panel/tests/special-request-messages.e2e.ts.
// Another seeded customer than the `customer` session: customer-support.e2e.ts needs that inbox empty.
test('a customer sees the admin\'s message about their custom order and replies', async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Customer app base URL is unavailable.');
  const customer = credentials.user('supportUploads');
  const admin = credentials.user('admin');
  const staff = createStaffJar(app.baseUrl);
  await staff.login(admin.username, process.env.E2E_USER_ADMIN_PASSWORD || 'password123');

  // The customer's custom order from the seed, as the admin's board lists it.
  const boardRes = await staff.request('/api/admin/special-requests');
  expect(boardRes.status).toBe(200);
  const board = await boardRes.json() as { data: { requests: Array<{ id: number; customer: { email: string; user_id: number } }> } };
  const order = board.data.requests.find((request) => request.customer.email === customer.username);
  if (!order) throw new Error(`The seeded customer ${customer.username} has no custom order on the board.`);

  const opening = `We can frame the mirror in walnut for order ${order.id}.`;
  const startRes = await staff.request('/api/staff/support-conversations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customer_user_id: order.customer.user_id, body: opening, linked_type: 'special_order', linked_id: order.id }),
  });
  expect(startRes.status).toBe(201);
  const conversationId = (await startRes.json() as { data: { conversation: { id: number } } }).data.conversation.id;

  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول قائمة الحساب').tap();
  await screen.getByRole('banner').getByRole('button', 'تسجيل الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await app.open('/contact');
  await expect(screen.getByText('متصل لحظياً')).toBeVisible({ timeout: 15_000 });
  const label = `طلب مخصص #${order.id}`;
  const listItem = screen.getByRole('complementary', /^محادثاتك/).getByRole('button').filter({ hasText: opening });
  await expect(listItem).toContainText(label, { timeout: 15_000 });
  await listItem.tap();
  await expect(screen.getByText(opening).first()).toBeVisible({ timeout: 10_000 });

  const reply = `Walnut sounds right, thank you (${order.id}).`;
  await screen.getByLabel('ردّك', { exact: true }).fill(reply);
  const replied = browser.waitForResponse(new RegExp(`/api/customers/support-conversations/${conversationId}/messages$`));
  await screen.getByRole('button', 'إرسال', { exact: true }).tap();
  expect((await replied).status).toBe(201);
  await expect(screen.getByText(reply).first()).toBeVisible({ timeout: 10_000 });

  // The admin has the reply in the same conversation.
  const threadRes = await staff.request(`/api/staff/support-conversations/${conversationId}`);
  expect(threadRes.status).toBe(200);
  const thread = await threadRes.json() as { data: { conversation: { linked_record: { type: string; id: number } }; messages: Array<{ body: string | null }> } };
  expect(thread.data.conversation.linked_record).toMatchObject({ type: 'special_order', id: order.id });
  expect(thread.data.messages.map((message) => message.body)).toContain(reply);
});
