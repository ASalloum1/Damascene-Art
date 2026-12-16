import { mkdtempSync } from 'node:fs';
import { createServer as createSocket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { createE2EStack } from '../e2e-stack.mjs';

// Prototype only. Each run gets its own database and loopback ports.
const host = '127.0.0.1';
const socket = createSocket();
await new Promise(resolve => socket.listen(0, host, resolve));
process.env.PORT = String(socket.address().port);
await new Promise(resolve => socket.close(resolve));
process.env.E2E_DATABASE_PATH = join(mkdtempSync(join(tmpdir(), 'daily-log-279-')), 'prototype.sqlite');
const stack = await createE2EStack({ databaseName: 'prototype.sqlite' });
await stack.startBackend({ seeders: ['E2EOnlineManagerSeeder', 'DailyLogPreviewSeeder'] });

async function serve(app, base, port, proxy) {
  const vite = await createServer({
    root: resolve(import.meta.dirname, '..', app), base,
    server: { host, port, strictPort: true, hmr: false, proxy },
  });
  stack.onStop(() => vite.close());
  await vite.listen();
  return `http://${host}:${port}`;
}

const admin = await serve('Admin-panel', '/admin/', await stack.freePort());
const customer = await serve('customer-guest', '/', await stack.freePort());
const origin = await serve('store-manager-dashboard', '/store/', stack.appPort, {
  '^/app(?:/|$)': { target: stack.reverbUrl, changeOrigin: false, ws: true },
  '^/admin(?:/|$)': { target: admin, changeOrigin: false },
  '^/(?!store(?:/|$)|api/|sanctum/|storage/|app/)': { target: customer, changeOrigin: false },
});
console.log(`Daily log preview: ${origin}/admin/daily-log and ${origin}/store/daily-log`);
setTimeout(() => stack.stop(0), 2 * 60 * 60 * 1000).unref();
