import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';

test('gateway preserves scoped backend request and multiple cookies', async (t) => {
  const upstream = http.createServer((req, res) => {
    res.setHeader('Set-Cookie', ['first=1; HttpOnly', 'second=2']);
    res.end(JSON.stringify({ url: req.url, host: req.headers.host, cookie: req.headers.cookie, forwarded: req.headers['x-forwarded-host'] }));
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => upstream.close());
  const probe = http.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const child = spawn(process.execPath, ['dev-gateway.mjs'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, PUBLIC_PORT: String(port), BACKEND_ORIGIN: `http://127.0.0.1:${upstream.address().port}` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  await once(child.stdout, 'data');
  const result = await new Promise((resolve, reject) => {
    const req = http.get(`http://127.0.0.1:${port}/sanctum/customers/csrf-cookie?q=1`, {
      headers: { cookie: 'customer=one', 'x-forwarded-host': 'untrusted.example' },
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, cookies: res.headers['set-cookie'], body: JSON.parse(body) }));
    });
    req.on('error', reject);
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.url, '/sanctum/customers/csrf-cookie?q=1');
  assert.equal(result.body.host, `127.0.0.1:${port}`);
  assert.equal(result.body.forwarded, `127.0.0.1:${port}`);
  assert.equal(result.body.cookie, 'customer=one');
  assert.equal(result.cookies.length, 2);
});
