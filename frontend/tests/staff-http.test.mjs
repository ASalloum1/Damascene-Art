import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStaffClient } from '../shared/staffSession.mjs';

test('staff mutations coalesce bootstrap and use scoped credentials', async () => {
  let cookie = '';
  const calls = [];
  const client = createStaffClient({
    origin: 'http://localhost:5173', cookie: () => cookie,
    fetcher: async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith('/sanctum/staff/csrf-cookie')) {
        cookie = 'XSRF-STAFF=token%3Dvalue';
        return new Response(null, { status: 204 });
      }
      return Response.json({ ok: true });
    },
  });
  await Promise.all([
    client.request('/api/admin/profile', { method: 'PUT', body: '{}' }),
    client.request('/api/store-manager/notifications', { method: 'POST', body: '{}' }),
  ]);
  assert.equal(calls.filter(({ url }) => url.endsWith('/csrf-cookie')).length, 1);
  for (const { init } of calls.slice(1)) {
    assert.equal(init.credentials, 'include');
    assert.equal(init.headers.get('X-XSRF-TOKEN'), 'token=value');
  }
});

test('staff mutation retries a CSRF mismatch only for the same identity', async () => {
  let cookie = 'XSRF-STAFF=old';
  let current = { id: 1, generation: 1 };
  const writes = [];
  const client = createStaffClient({
    origin: 'http://localhost:5173', cookie: () => cookie, identity: () => current,
    fetcher: async (url, init) => {
      if (url.endsWith('/csrf-cookie')) {
        cookie = 'XSRF-STAFF=new';
        return new Response(null, { status: 204 });
      }
      if (url.endsWith('/api/staff/me')) return Response.json({ data: { user: { id: 1 } } });
      writes.push(init.headers.get('X-XSRF-TOKEN'));
      return writes.length === 1 ? Response.json({ code: 'csrf_mismatch' }, { status: 419 }) : Response.json({ ok: true });
    },
  });
  assert.equal((await client.request('/api/admin/profile', { method: 'PUT', body: '{}' })).status, 200);
  assert.deepEqual(writes, ['old', 'new']);
});

test('staff mutation is not retried when the identity changes during refresh', async () => {
  let cookie = 'XSRF-STAFF=old';
  let current = { id: 1, generation: 1 };
  let writes = 0;
  const client = createStaffClient({
    origin: 'http://localhost:5173', cookie: () => cookie, identity: () => current,
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) {
        cookie = 'XSRF-STAFF=new';
        current = { id: 2, generation: 2 };
        return new Response(null, { status: 204 });
      }
      writes += 1;
      return Response.json({ code: 'csrf_mismatch' }, { status: 419 });
    },
  });
  assert.equal((await client.request('/api/admin/profile', { method: 'PUT', body: '{}' })).status, 419);
  assert.equal(writes, 1);
});

test('staff client refuses an untrusted API path', async () => {
  const client = createStaffClient({ origin: 'http://localhost:5173', cookie: () => '', fetcher: async () => { throw new Error('must not fetch'); } });
  await assert.rejects(() => client.request('https://untrusted.example/api/staff/me'));
});

test('staff client rejects a cross-origin API base before making requests', () => {
  assert.throws(() => createStaffClient({
    baseUrl: 'https://api.example.test', origin: 'https://app.example.test', cookie: () => '', fetcher: async () => new Response(),
  }), /same origin/);
});

test('staff client accepts a same-origin absolute API base', async () => {
  let requestedUrl;
  const client = createStaffClient({
    baseUrl: 'http://localhost:5173', origin: 'http://localhost:5173', cookie: () => '',
    fetcher: async (url) => { requestedUrl = url; return Response.json({ ok: true }); },
  });
  await client.request('/api/staff/me');
  assert.equal(requestedUrl, 'http://localhost:5173/api/staff/me');
});

test('staff requests do not forward bearer credentials', async () => {
  const client = createStaffClient({
    origin: 'http://localhost:5173', cookie: () => '',
    fetcher: async (_url, init) => {
      assert.equal(init.headers.get('Authorization'), null);
      return Response.json({});
    },
  });
  await client.request('/api/staff/me', { headers: { Authorization: 'Bearer stale' } });
});

test('an aborted staff mutation is not dispatched after bootstrap', async () => {
  let cookie = '';
  let writes = 0;
  const controller = new AbortController();
  const client = createStaffClient({
    origin: 'http://localhost:5173', cookie: () => cookie,
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) {
        cookie = 'XSRF-STAFF=new';
        controller.abort();
        return new Response(null, { status: 204 });
      }
      writes += 1;
      return Response.json({});
    },
  });
  await assert.rejects(() => client.request('/api/admin/profile', { method: 'PUT', body: '{}', signal: controller.signal }), { name: 'AbortError' });
  assert.equal(writes, 0);
});
