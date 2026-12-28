import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { close, load } from './load.mjs';
import { standIn } from './support/customer.mjs';

after(close);
const { clearCustomer, confirmCustomer, customerFetch, customerKeepalive } = await load('lib/customer.ts');
// The module knows one customer for the whole page.
afterEach(clearCustomer);

const COOKIE = '/sanctum/customers/csrf-cookie', USED = '/api/customers/scene/customer-edit/1/used-in-order';
const mismatch = () => Response.json({ code: 'csrf_mismatch' }, { status: 419 });
const write = () => customerFetch('/api/customers/profile', { method: 'PUT', body: '{}' });

test('coalesces CSRF bootstrap and sends credentials on protected mutations', async (t) => {
  const { calls, page } = standIn(t, ({ path }) => {
    if (path !== COOKIE) return Response.json({ ok: true });
    page.cookie = 'theme=dark; XSRF-CUSTOMER=token%3Dvalue';
    return new Response(null, { status: 204 });
  }, { cookie: '' });
  await Promise.all([write(), customerFetch('/api/customers/addresses', { method: 'POST', body: '{}' })]);
  assert.deepEqual(calls.map(({ path }) => path).sort(), ['/api/customers/addresses', '/api/customers/profile', COOKIE], 'the cookie is asked for once');
  for (const { credentials } of calls) assert.equal(credentials, 'include');
  for (const { path, headers } of calls) if (path !== COOKIE) assert.equal(headers.get('X-XSRF-TOKEN'), 'token=value');
});

test('dispatches a keepalive mutation synchronously with the decoded customer CSRF token', async (t) => {
  const { calls } = standIn(t, () => Response.json({ ok: true }), { cookie: 'XSRF-CUSTOMER=token%3Dvalue' });
  const response = customerKeepalive(USED);
  assert.equal(calls.length, 1, 'it is on its way before the page closes');
  const [{ path, method, credentials, keepalive, headers, body }] = calls;
  assert.deepEqual({ path, method, credentials, keepalive, body }, { path: USED, method: 'POST', credentials: 'include', keepalive: true, body: undefined });
  assert.equal(headers.get('X-XSRF-TOKEN'), 'token=value');
  assert.equal((await response).status, 200);
});

test('does not bootstrap or retry a keepalive mutation after a 419 response', async (t) => {
  confirmCustomer({ id: 1 }); // for whom any other write goes out again
  const { calls } = standIn(t, mismatch);
  assert.equal((await customerKeepalive(USED)).status, 419);
  assert.deepEqual(calls.map(({ path }) => path), [USED]);
});

test('skips keepalive dispatch when the customer CSRF cookie is missing or cannot be decoded', (t) => {
  const { calls, page } = standIn(t, () => new Response());
  for (const cookie of ['', 'theme=dark', 'XSRF-CUSTOMER=%ZZ']) {
    page.cookie = cookie;
    assert.equal(customerKeepalive(USED), null, cookie);
  }
  assert.deepEqual(calls, []);
});

test('a CSRF cookie that cannot be decoded is asked for again', async (t) => {
  const { calls, page } = standIn(t, ({ path }) => {
    if (path === COOKIE) page.cookie = 'XSRF-CUSTOMER=new';
    return Response.json({ ok: true });
  }, { cookie: 'XSRF-CUSTOMER=%ZZ' });
  assert.equal((await write()).status, 200);
  assert.deepEqual(calls.map(({ path, headers }) => [path, headers.get('X-XSRF-TOKEN')]), [[COOKIE, null], ['/api/customers/profile', 'new']]);
});

test('a protected write cannot use a different customer’s cookie after bootstrap', async (t) => {
  confirmCustomer({ id: 1 });
  const { calls, page } = standIn(t, () => {
    page.cookie = 'XSRF-CUSTOMER=new';
    confirmCustomer({ id: 2 });
    return new Response(null, { status: 204 });
  }, { cookie: '' });
  await assert.rejects(write(), { name: 'AbortError' });
  assert.deepEqual(calls.map(({ path }) => path), [COOKIE]);
});

test('does not send credentials to an address outside this API', async (t) => {
  const { calls } = standIn(t, () => Response.json({ ok: true }));
  for (const address of ['https://untrusted.example/api/customers/me', '//untrusted.example/api/customers/me', '/\\untrusted.example/api/customers/me', '/storage/api/customers/me']) {
    await assert.rejects(customerFetch(address), TypeError, address);
    assert.throws(() => customerKeepalive(address), TypeError, address);
  }
  assert.deepEqual(calls, []);
  await customerFetch('/api/customers/me');
  assert.deepEqual(calls.map(({ href }) => href), [`${location.origin}/api/customers/me`]);
});

/** A server that refuses the old token and gives a new one. `me` says whom that one belongs to. */
const refusing = (t, me) => {
  const { calls, page } = standIn(t, ({ path, headers }) => {
    if (path === COOKIE) { page.cookie = 'XSRF-CUSTOMER=new'; return new Response(null, { status: 204 }); }
    if (path === '/api/customers/me') return Response.json({ data: { user: { id: me() } } });
    return headers.get('X-XSRF-TOKEN') === 'old' ? mismatch() : Response.json({ ok: true });
  }, { cookie: 'XSRF-CUSTOMER=old' });
  return () => calls.filter(({ method }) => method === 'PUT').map(({ headers }) => headers.get('X-XSRF-TOKEN'));
};

test('retries a CSRF mismatch once with the refreshed cookie', async (t) => {
  confirmCustomer({ id: 1 });
  const tokens = refusing(t, () => 1);
  assert.equal((await write()).status, 200);
  assert.deepEqual(tokens(), ['old', 'new']);
});

test('does not retry a protected mutation after another customer signed in here', async (t) => {
  confirmCustomer({ id: 1 });
  const tokens = refusing(t, () => { confirmCustomer({ id: 2 }); return 1; });
  assert.equal((await write()).status, 419);
  assert.deepEqual(tokens(), ['old']);
});

test('does not retry a protected mutation when the new cookie belongs to another customer', async (t) => {
  confirmCustomer({ id: 1 });
  const tokens = refusing(t, () => 2);
  assert.equal((await write()).status, 419);
  assert.deepEqual(tokens(), ['old']);
});
