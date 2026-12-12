import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { signInCustomer } from './support/customerApi.ts';

// #262: messaging the customer from a custom order's page opens Messages on the start form
// for that order. The admin writes the first message, the server names the conversation
// «طلب مخصص #…», the customer's reply reaches the open thread (and, round 4, moves the request
// back to our turn, «بانتظار التسعير»), and the request page then opens that conversation.
// The customer side has its own test (customer-guest/tests/custom-order-conversation.e2e.ts).

async function openArabic({ app, browser }, path: string) {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/?special-request-messages=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open(path);
}

test('an admin messages a customer about a custom order from its page and sees the reply', { session: 'admin' }, async ({ app, browser, screen }) => {
  if (!app.baseUrl) throw new Error('Admin app base URL is unavailable.');
  const customer = credentials.user('customer');
  const customerApi = await signInCustomer(app.baseUrl, customer.username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');
  const order = new FormData();
  order.set('type', 'custom');
  order.set('lines[0][quantity]', '1');
  order.set('lines[0][description]', `A brass lantern with a pierced star pattern ${Date.now()}`);
  order.set('budget', '180');
  const sent = await customerApi('/api/customers/special-orders', { method: 'POST', body: order });
  expect(sent.status).toBe(201);
  const id = (await sent.json()).data.special_order.id as number;

  await openArabic({ app, browser }, '/special-requests');
  const main = screen.getByRole('main');
  const card = main.getByRole('region', 'بانتظارنا').getByRole('article').filter({ hasText: `#${id}` });
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', new RegExp(`#${id}(?!\\d)`)).tap();
  await main.getByRole('region', 'التواصل مع الزبون').getByRole('button', 'مراسلة الزبون من رسائل الموقع').tap({ timeout: 15_000 });

  // Messages opens on the start form for this order: its customer, and the order instead of a subject.
  await expect(browser).toHaveURL(new RegExp(`/messages\\?.*startOrder=${id}`), { timeout: 15_000 });
  const startDialog = screen.getByRole('dialog', 'محادثة دعم جديدة');
  await expect(startDialog).toBeVisible({ timeout: 15_000 });
  await expect(startDialog.getByText(`طلب مخصص #${id}`)).toBeVisible();
  await expect(startDialog.getByLabel('اختر الزبون')).toBeDisabled();
  await expect.poll(() => browser.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>('select[aria-label="اختر الزبون"]');
    return select?.selectedOptions[0]?.textContent ?? '';
  }), { timeout: 10_000, message: 'the order\'s customer is not the chosen one' }).toContain(customer.username);
  await expect(startDialog.getByLabel('موضوع الدعم')).toHaveCount(0);

  const opening = `We can make the lantern in aged brass for order ${id}.`;
  await startDialog.getByLabel('الرسالة الأولى للدعم').fill(opening);
  // The list endpoint shares the start's URL and refetches on its own, so the new id comes from the page URL.
  await startDialog.getByRole('button', 'بدء المحادثة').tap();
  await expect(startDialog).toBeHidden({ timeout: 15_000 });

  // The start keys leave the URL, so a reload opens the thread rather than a second form.
  await expect(browser).toHaveURL(/\/messages\?(?!.*startOrder).*conversationId=\d+/, { timeout: 10_000 });
  const conversationId = Number(new URL(await browser.evaluate(() => window.location.href)).searchParams.get('conversationId'));
  const started = await browser.evaluate(async (conversation: number) => {
    const response = await fetch(`/api/staff/support-conversations/${conversation}`, { headers: { Accept: 'application/json' } });
    const data = (await response.json()).data;
    return { status: response.status, subject: data?.conversation?.subject, linked: data?.conversation?.linked_record };
  }, conversationId);
  expect(started.status).toBe(200);
  expect(started.subject).toBe(`طلب مخصص #${id}`);
  expect(started.linked).toMatchObject({ type: 'special_order', id, order_type: 'custom' });
  await expect(main.getByText(opening).first()).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(`طلب مخصص #${id}`).first()).toBeVisible();

  // The customer replies; the reply reaches the open thread.
  const reply = `Aged brass is perfect, thank you (${id}).`;
  const sentReply = await customerApi(`/api/customers/support-conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body: reply }),
  });
  expect(sentReply.status).toBe(201);
  await expect(main.getByText(reply).first()).toBeVisible({ timeout: 15_000 });
  // Our message made it «تم الرد»; the customer's reply makes it our turn again, to price it.
  const stage = await browser.evaluate(async (requestId: number) => {
    const response = await fetch(`/api/admin/special-requests/${requestId}`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.request.status as string;
  }, id);
  expect(stage).toBe('awaiting_quote');

  // Back on the order, its messages button now opens this conversation.
  await app.open(`/special-requests?request=${id}`);
  const contact = main.getByRole('region', 'التواصل مع الزبون');
  await contact.getByRole('button', new RegExp(`فتح الرسائل مع الزبون \\(#${conversationId}\\)`)).tap();
  await expect(browser).toHaveURL(new RegExp(`/messages\\?.*conversationId=${conversationId}`), { timeout: 15_000 });
  await expect(main.getByText(reply).first()).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByRole('dialog', 'محادثة دعم جديدة')).toBeHidden();
});
