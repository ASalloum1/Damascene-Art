import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStaffJar } from './support/staff-jar.mjs';

test('staff fixture carries rotated cookies and scoped CSRF through login and mutation', async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), init });
    const headers = new Headers();
    if (calls.length === 1) {
      headers.append('set-cookie', 'damascene_staff_session=guest; HttpOnly; Path=/');
      headers.append('set-cookie', 'XSRF-STAFF=guest%3Dcsrf; Path=/');
      return new Response(null, { status: 204, headers });
    }
    if (calls.length === 2) {
      headers.append('set-cookie', 'damascene_staff_session=grant; HttpOnly; Path=/');
      headers.append('set-cookie', 'XSRF-STAFF=grant%3Dcsrf; Path=/');
      return Response.json({ data: { user: { id: 1 } } }, { headers });
    }
    return Response.json({ ok: true });
  };
  const jar = createStaffJar('http://localhost:5173', fetcher);
  await jar.login('admin@example.com', 'test-password');
  await jar.request('/api/admin/products/1', { method: 'PUT', body: '{}' });
  assert.equal(calls[1].init.headers.get('X-XSRF-TOKEN'), 'guest=csrf');
  assert.match(calls[2].init.headers.get('Cookie'), /damascene_staff_session=grant/);
  assert.equal(calls[2].init.headers.get('X-XSRF-TOKEN'), 'grant=csrf');
  assert.equal(calls[2].init.headers.get('Authorization'), null);
  assert.equal(calls[2].init.headers.get('Origin'), 'http://localhost:5173');
});
