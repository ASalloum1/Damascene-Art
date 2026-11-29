import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStaffSession } from '../shared/staffAuth.mjs';

test('staff session checks the server and clears only on 401', async () => {
  let status = 200;
  const session = createStaffSession({
    origin: 'http://localhost:5173', cookie: () => '', notify: () => {},
    fetcher: async () => status === 200
      ? Response.json({ data: { user: { id: 1, type: 'admin' } } })
      : Response.json({}, { status }),
  });
  await session.check();
  assert.equal(session.snapshot().user.id, 1);
  status = 403;
  await session.request('/api/admin/dashboard');
  assert.equal(session.snapshot().user.id, 1);
  status = 401;
  await session.request('/api/admin/dashboard');
  assert.equal(session.snapshot().user, null);
});

test('staff logout ends only the staff session and signals other tabs', async () => {
  let cookie = '';
  let notices = 0;
  const requests = [];
  const session = createStaffSession({
    origin: 'http://localhost:5173', cookie: () => cookie, notify: () => { notices += 1; },
    fetcher: async (url, init = {}) => {
      requests.push(url);
      if (url.endsWith('/csrf-cookie')) {
        cookie = 'XSRF-STAFF=token';
        return new Response(null, { status: 204 });
      }
      if (url.endsWith('/api/staff/login')) return Response.json({ data: { user: { id: 1, type: 'admin' } } });
      if (url.endsWith('/api/staff/logout')) {
        assert.equal(init.headers.get('X-XSRF-TOKEN'), 'token');
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected request: ${url}`);
    },
  });
  await session.login('staff@example.com', 'password', false);
  assert.equal(session.snapshot().user.id, 1);
  await session.logout();
  assert.equal(session.snapshot().user, null);
  assert.equal(notices, 2);
  assert.equal(requests.some((url) => url.includes('/customers/')), false);
});

test('successful staff login publishes the authenticated identity to the session', async () => {
  let cookie = '';
  let notifications = 0;
  const session = createStaffSession({
    origin: 'http://localhost:5173', cookie: () => cookie, notify: () => { notifications += 1; },
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) { cookie = 'XSRF-STAFF=token'; return new Response(null, { status: 204 }); }
      return Response.json({ data: { user: { id: 1, type: 'admin' } } });
    },
  });
  await session.login('admin@example.com', 'password', false);
  assert.deepEqual(session.snapshot().user, { id: 1, type: 'admin' });
  assert.equal(notifications, 1);
});

test('a stale session check cannot restore a logged-out identity', async () => {
  let resolveCheck;
  let cookie = '';
  const session = createStaffSession({
    origin: 'http://localhost:5173', cookie: () => cookie,
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) { cookie = 'XSRF-STAFF=token'; return new Response(null, { status: 204 }); }
      if (url.endsWith('/api/staff/me')) return new Promise((resolve) => { resolveCheck = resolve; });
      if (url.endsWith('/api/staff/login')) return Response.json({ data: { user: { id: 1, type: 'admin' } } });
      if (url.endsWith('/api/staff/logout')) return new Response(null, { status: 204 });
      throw new Error('Unexpected request');
    },
  });
  await session.login('staff@example.com', 'password', false);
  const check = session.check();
  await session.logout();
  resolveCheck(Response.json({ data: { user: { id: 1, type: 'admin' } } }));
  await check;
  assert.equal(session.snapshot().user, null);
});

test('a stale login response cannot overwrite a newer session check', async () => {
  let cookie = '';
  let resolveLogin;
  const session = createStaffSession({
    origin: 'http://localhost:5173', cookie: () => cookie,
    fetcher: async (url) => {
      if (url.endsWith('/csrf-cookie')) { cookie = 'XSRF-STAFF=token'; return new Response(null, { status: 204 }); }
      if (url.endsWith('/api/staff/login')) return new Promise((resolve) => { resolveLogin = resolve; });
      if (url.endsWith('/api/staff/me')) return new Response(null, { status: 401 });
      throw new Error('Unexpected request');
    },
  });
  const login = session.login('staff@example.com', 'password', false);
  await new Promise((resolve) => setImmediate(resolve));
  await session.check();
  resolveLogin(Response.json({ data: { user: { id: 1, type: 'admin' } } }));
  await login;
  assert.equal(session.snapshot().user, null);
});

test('same-identity refresh hides the session without advancing its generation', async () => {
  let checking = false;
  let resolveCheck;
  const user = { id: 1, type: 'store-manager', actor_profile_id: 9, store_id: 12 };
  const session = createStaffSession({
    origin: 'http://localhost:5173', cookie: () => '',
    fetcher: async (url) => {
      if (url.endsWith('/api/staff/me') && checking) {
        return new Promise((resolve) => { resolveCheck = resolve; });
      }
      return Response.json({ data: { user } });
    },
  });
  await session.check();
  const generation = session.snapshot().generation;
  checking = true;
  const refresh = session.check();
  assert.equal(session.snapshot().status, 'refreshing');
  assert.deepEqual(session.snapshot().user, user);
  assert.equal(session.snapshot().generation, generation);
  resolveCheck(Response.json({ data: { user: { ...user } } }));
  await refresh;
  assert.equal(session.snapshot().status, 'ready');
  assert.equal(session.snapshot().generation, generation);
});

test('a changed staff role association advances identity and invalidates old state', async () => {
  let user = { id: 1, type: 'store-manager', actor_profile_id: 9, store_id: 12 };
  const session = createStaffSession({
    origin: 'http://localhost:5173', cookie: () => '',
    fetcher: async () => Response.json({ data: { user } }),
  });
  await session.check();
  const generation = session.snapshot().generation;
  user = { ...user, store_id: 13 };
  await session.check();
  assert.equal(session.snapshot().user.store_id, 13);
  assert.ok(session.snapshot().generation > generation);
});

test('an unavailable refresh clears cached identity before retry', async () => {
  let status = 200;
  const session = createStaffSession({
    origin: 'http://localhost:5173', cookie: () => '',
    fetcher: async () => {
      if (status === 0) throw new Error('network unavailable');
      return Response.json({ data: { user: { id: 1, type: 'admin' } } });
    },
  });
  await session.check();
  status = 0;
  await session.check();
  assert.equal(session.snapshot().status, 'unavailable');
  assert.equal(session.snapshot().user, null);
  status = 200;
  const retry = session.check();
  assert.equal(session.snapshot().status, 'checking');
  assert.equal(session.snapshot().user, null);
  await retry;
  assert.equal(session.snapshot().status, 'ready');
  assert.equal(session.snapshot().user.type, 'admin');
});
