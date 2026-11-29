import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCustomerClient } from '../src/api/customerSession.js';

test('coalesces CSRF bootstrap and sends credentials on protected mutations', async () => {
  let cookie = '';
  const calls = [];
  const client = createCustomerClient({
    baseUrl: '', origin: 'http://localhost:5173', cookie: () => cookie,
    fetcher: async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith('/sanctum/customers/csrf-cookie')) {
        cookie = 'XSRF-CUSTOMER=token%3Dvalue';
        return new Response(null, { status: 204 });
      }
      return Response.json({ ok: true });
    },
  });
  await Promise.all([
    client.request('/api/customers/profile', { method: 'PUT', body: '{}' }),
    client.request('/api/customers/addresses', { method: 'POST', body: '{}' }),
  ]);
  assert.equal(calls.filter((call) => call.url.endsWith('/csrf-cookie')).length, 1);
  for (const call of calls.slice(1)) {
    assert.equal(call.init.credentials, 'include');
    assert.equal(call.init.headers.get('X-XSRF-TOKEN'), 'token=value');
  }
});

test('does not send credentials to an untrusted absolute URL', async () => {
  const client = createCustomerClient({ baseUrl: '', origin: 'http://localhost:5173', cookie: () => '', fetcher: async () => { throw new Error('must not fetch'); } });
  await assert.rejects(() => client.request('https://untrusted.example/api/customers/me'));
});

test('rejects a cross-origin API base before creating a browser client', () => {
  assert.throws(() => createCustomerClient({
    baseUrl: 'https://api.example.test', origin: 'https://app.example.test', cookie: () => '', fetcher: async () => new Response(),
  }), /same origin/);
});

test('accepts a same-origin absolute API base', async () => {
  let requestedUrl;
  const client = createCustomerClient({
    baseUrl: 'http://localhost:5173', origin: 'http://localhost:5173', cookie: () => '',
    fetcher: async (url) => { requestedUrl = url; return Response.json({ ok: true }); },
  });
  await client.request('/api/customers/me');
  assert.equal(requestedUrl, 'http://localhost:5173/api/customers/me');
});

test('retries a CSRF mismatch once with the refreshed cookie', async () => {
  let cookie = 'XSRF-CUSTOMER=old';
  const sent = [];
  const client = createCustomerClient({
    baseUrl: '', origin: 'http://localhost:5173', cookie: () => cookie,
    identity: () => ({ id: 1, generation: 1 }),
    fetcher: async (url, init) => {
      if (url.endsWith('/csrf-cookie')) {
        cookie = 'XSRF-CUSTOMER=new';
        return new Response(null, { status: 204 });
      }
      if (url.endsWith('/api/customers/me')) return Response.json({ data: { user: { id: 1 } } });
      sent.push(init.headers.get('X-XSRF-TOKEN'));
      return sent.length === 1 ? Response.json({ code: 'csrf_mismatch' }, { status: 419 }) : Response.json({ ok: true });
    },
  });
  assert.equal((await client.request('/api/customers/profile', { method: 'PUT', body: '{}' })).status, 200);
  assert.deepEqual(sent, ['old', 'new']);
});

test('does not retry a protected mutation after the local identity changes', async () => {
  let current = { id: 1, generation: 1 };
  let cookie = 'XSRF-CUSTOMER=old';
  let writes = 0;
  const client = createCustomerClient({
    baseUrl: '', origin: 'http://localhost:5173', cookie: () => cookie,
    identity: () => current,
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) {
        cookie = 'XSRF-CUSTOMER=new';
        current = { id: 2, generation: 2 };
        return new Response(null, { status: 204 });
      }
      writes += 1;
      return Response.json({ code: 'csrf_mismatch' }, { status: 419 });
    },
  });
  assert.equal((await client.request('/api/customers/profile', { method: 'PUT', body: '{}' })).status, 419);
  assert.equal(writes, 1);
});
