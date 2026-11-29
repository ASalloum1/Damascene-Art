import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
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

test('each standalone frontend proxies the scoped backend endpoints', async (t) => {
  const upstream = http.createServer((req, res) => {
    res.end(JSON.stringify({ path: req.url, host: req.headers.host, forwarded: req.headers['x-forwarded-host'], cookie: req.headers.cookie }));
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => upstream.close());
  process.env.BACKEND_ORIGIN = `http://127.0.0.1:${upstream.address().port}`;
  for (const app of ['customer-guest', 'Admin-panel', 'store-manager-dashboard']) {
    const probe = http.createServer();
    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const availablePort = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    process.env.PORT = String(availablePort);
    const root = fileURLToPath(new URL(`../../${app}/`, import.meta.url));
    const server = await createServer({ root, configFile: `${root}/vite.config.js`, server: { port: availablePort, host: '127.0.0.1' }, logLevel: 'silent' });
    try {
      await server.listen();
      const port = server.httpServer.address().port;
      const response = await fetch(`http://127.0.0.1:${port}/sanctum/customers/csrf-cookie?q=1`, {
        headers: { cookie: 'customer=one', 'x-forwarded-host': 'forged.example', connection: 'close' },
      });
      assert.equal(response.status, 200, app);
      const body = await response.json();
      assert.equal(body.path, '/sanctum/customers/csrf-cookie?q=1', app);
      assert.equal(body.host, `127.0.0.1:${port}`, app);
      assert.equal(body.forwarded, `127.0.0.1:${port}`, app);
      assert.equal(body.cookie, 'customer=one', app);
    } finally {
      await server.close();
    }
  }
});
