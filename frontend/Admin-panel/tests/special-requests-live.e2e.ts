import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { requestDialog, requestPanel } from '../../tests/support/requestsPage.mjs';
import { signInCustomer } from './support/customerApi.ts';
import { staffXsrfToken } from './support/staffSignIn';

// #402, ADR 0027: two staff sentences quote what the customer's own page says about a request. Whether such a
// quotation is easy to tell from the staff's own words is a judgment a locator cannot state. CI has no model, so
// it skips live-model tests; special-request-stages and special-request-round4-fixes check the exact words.

/** Sends a custom order as the seeded customer; returns its id. */
async function sendCustomOrder(baseUrl: string, description: string) {
  const api = await signInCustomer(baseUrl, credentials.user('customer').username, process.env.E2E_USER_CUSTOMER_PASSWORD || 'password123');
  const body = new FormData();
  body.set('type', 'custom');
  body.set('lines[0][quantity]', '1');
  body.set('lines[0][description]', description);
  body.set('budget', '200');
  const response = await api('/api/customers/special-orders', { method: 'POST', body });
  expect(response.status).toBe(201);
  return (await response.json()).data.special_order.id as number;
}

async function readAs(browser, language: string, theme: string) {
  await browser.evaluate(([chosen, look]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', chosen);
    localStorage.setItem('damascene.auth.staff.theme.v1', look);
  }, [language, theme]);
}

test('the staff side of a request beside a line about what its customer sees', {
  session: 'admin', tags: ['live-model'], timeout: 180_000,
}, async ({ app, agent, browser, screen }) => {
  const id = await sendCustomOrder(app.baseUrl!, 'صندوق مجوهرات من خشب الجوز، منقوش عليه حرف السين.');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await readAs(browser, 'ar', 'light');
  await app.open(`/special-requests?request=${id}`);
  await expect(requestPanel(screen)).toContainText('وصلنا طلبك (لم يصله سعر بعد)', { timeout: 15_000 });
  await agent.assert(
    'An Arabic panel about one request stands beside a dimmed list. Under its row of six numbered steps stands one line of Arabic words. The words of that line are easy to read, not pale or faint, and no other text overlaps them.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('the question before a request ships, in English on a dark page', {
  session: 'admin', tags: ['live-model'], timeout: 180_000,
}, async ({ app, agent, browser, screen }) => {
  const id = await sendCustomOrder(app.baseUrl!, 'A walnut jewellery box with a carved letter S.');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await readAs(browser, 'en', 'dark');
  await app.open(`/special-requests?request=${id}`);
  const token = await staffXsrfToken(browser);
  for (const [step, body] of [['quote', { price: 180 }], ['accept', { price: 180 }]] as const) {
    expect(await browser.evaluate(async ([request, action, payload, header]: [number, string, unknown, string]) => (await fetch(`/api/admin/special-requests/${request}/${action}`, {
      method: 'POST', credentials: 'same-origin', body: JSON.stringify(payload),
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-XSRF-TOKEN': header },
    })).status, [id, step, body, token])).toBe(200);
  }
  await browser.reload();
  await requestPanel(screen).getByRole('button', 'Mark as shipped', { exact: true }).tap({ timeout: 15_000 });
  await expect(requestDialog(screen)).toContainText('The customer sees On its way to you in My orders');
  await agent.assert(
    'A window titled "Ship the request" stands over a dimmed page on a dark background. Its paragraph says that the customer sees "On its way to you" in My orders, that they get no message about it, and that the request cannot go back to Preparing. Under it are a button that confirms and a button that cancels. All of the words in the window are easy to read and none of them is cut off or covered.',
    { vision: 'only', timeout: 120_000 },
  );
});
