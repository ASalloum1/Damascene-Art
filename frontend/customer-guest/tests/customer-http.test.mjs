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

test('dispatches a keepalive mutation synchronously with the decoded customer CSRF token', async () => {
  const calls = [];
  const client = createCustomerClient({
    baseUrl: '', origin: 'http://localhost:5173', cookie: () => 'XSRF-CUSTOMER=token%3Dvalue',
    fetcher: (url, init) => {
      calls.push({ url, init });
      return Promise.resolve(Response.json({ ok: true }));
    },
  });

  const response = client.keepalive('/api/customers/scenes/scene-1/used-in-order');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[0].init.keepalive, true);
  assert.equal(calls[0].init.headers.get('X-XSRF-TOKEN'), 'token=value');
  assert.equal(calls[0].init.headers.get('ngrok-skip-browser-warning'), 'true');
  assert.equal(calls[0].init.body, undefined);
  assert.equal(calls.some(({ url }) => url.endsWith('/csrf-cookie')), false);
  assert.equal((await response).status, 200);
});

test('does not bootstrap or retry a keepalive mutation after a 419 response', async () => {
  const calls = [];
  const client = createCustomerClient({
    baseUrl: '', origin: 'http://localhost:5173', cookie: () => 'XSRF-CUSTOMER=token',
    fetcher: (url, init) => {
      calls.push({ url, init });
      return Promise.resolve(Response.json({ code: 'csrf_mismatch' }, { status: 419 }));
    },
  });

  const response = client.keepalive('/api/customers/scenes/scene-1/used-in-order');
  assert.equal((await response).status, 419);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/used-in-order$/);
  assert.equal(calls.some(({ url }) => url.endsWith('/csrf-cookie')), false);
  assert.equal(calls.some(({ url }) => url.endsWith('/api/customers/me')), false);
});

test('skips keepalive dispatch when the customer CSRF cookie is missing or invalid', () => {
  let calls = 0;
  const client = createCustomerClient({
    baseUrl: '', origin: 'http://localhost:5173', cookie: () => '',
    fetcher: () => { calls += 1; return Promise.resolve(new Response()); },
  });

  assert.equal(client.keepalive('/api/customers/scenes/scene-1/used-in-order'), null);
  assert.equal(calls, 0);
});

test('does not bootstrap or dispatch a keepalive mutation when the CSRF cookie cannot be decoded', () => {
  let calls = 0;
  const client = createCustomerClient({
    baseUrl: '', origin: 'http://localhost:5173', cookie: () => 'XSRF-CUSTOMER=%ZZ',
    fetcher: () => { calls += 1; return Promise.resolve(new Response()); },
  });

  assert.equal(client.keepalive('/api/customers/scenes/scene-1/used-in-order'), null);
  assert.equal(calls, 0);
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
