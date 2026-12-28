import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { backendProxy } from '../../vite-backend-proxy.mjs';

test('the Vite proxy reads its server-only target and ignores browser API configuration', () => {
  const previousBackend = process.env.BACKEND_ORIGIN;
  const previousApi = process.env.VITE_API_BASE_URL;
  process.env.BACKEND_ORIGIN = 'http://127.0.0.1:19876';
  process.env.VITE_API_BASE_URL = 'https://api.example.test';
  try {
    assert.equal(backendProxy()['^/storage(?:/|$)'].target, 'http://127.0.0.1:19876');
  } finally {
    if (previousBackend === undefined) delete process.env.BACKEND_ORIGIN;
    else process.env.BACKEND_ORIGIN = previousBackend;
    if (previousApi === undefined) delete process.env.VITE_API_BASE_URL;
    else process.env.VITE_API_BASE_URL = previousApi;
  }
});

for (const app of ['customer-guest', 'Admin-panel', 'store-manager-dashboard']) {
  const root = fileURLToPath(new URL(`../../${app}/`, import.meta.url));
  // The CI job of this site installs this site alone, and a config cannot be read without its app's packages.
  const skip = app !== 'customer-guest' && !existsSync(`${root}node_modules/vite`) && `${app} is not installed here`;
  test(`${app} proxies the scoped backend endpoints on its own`, { skip }, async (t) => {
    const upstream = http.createServer((req, res) => {
      res.end(JSON.stringify({ path: req.url, host: req.headers.host, forwarded: req.headers['x-forwarded-host'], cookie: req.headers.cookie }));
    });
    upstream.listen(0, '127.0.0.1');
    await once(upstream, 'listening');
    t.after(() => upstream.close());
    process.env.BACKEND_ORIGIN = `http://127.0.0.1:${upstream.address().port}`;
    const probe = http.createServer();
    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const availablePort = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    process.env.PORT = String(availablePort);
    const server = await createServer({ root, server: { port: availablePort, host: '127.0.0.1' }, logLevel: 'silent' });
    t.after(() => server.close());
    await server.listen();
    const port = server.httpServer.address().port;
    const response = await fetch(`http://127.0.0.1:${port}/sanctum/customers/csrf-cookie?q=1`, {
      headers: { cookie: 'customer=one', 'x-forwarded-host': 'forged.example', connection: 'close' },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.path, '/sanctum/customers/csrf-cookie?q=1');
    assert.equal(body.host, `127.0.0.1:${port}`);
    assert.equal(body.forwarded, `127.0.0.1:${port}`);
    assert.equal(body.cookie, 'customer=one');
  });
}
