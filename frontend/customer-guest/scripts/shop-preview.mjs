// Local shop design review only. Never run a live AI round or mutate the source dataset.
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { createServer as createSocket } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { createLayout } from '../../../tools/dev/layout.mjs';
import { prepareDatabase } from '../../../tools/dev/database.mjs';
import { liveLayout } from '../../../tools/dev/live/dataset.mjs';
import { linkPublicStorage, startBackendServer } from '../../../tools/dev/php-server.mjs';

const host = '127.0.0.1';
const dir = mkdtempSync(path.join(tmpdir(), 'shop-preview-'));
const database = path.join(dir, 'preview.sqlite');
copyFileSync(liveLayout().base.database, database);
const socket = createSocket();
await new Promise((resolve) => socket.listen(0, host, resolve));
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
process.env.BACKEND_ORIGIN = `http://${host}:${port}`;
process.env.VITE_API_BASE_URL = '';
const env = {
  ...process.env, APP_ENV: 'local', APP_DEBUG: 'false', APP_URL: process.env.BACKEND_ORIGIN,
  APP_KEY: 'base64:' + randomBytes(32).toString('base64'),
  DB_CONNECTION: 'sqlite', DB_DATABASE: database, CACHE_STORE: 'file', CACHE_FILE_PATH: path.join(dir, 'cache'),
  BROADCAST_CONNECTION: 'null', MAIL_MAILER: 'array', QUEUE_CONNECTION: 'database',
  VISUAL_SEARCH_SERVICE_URL: 'http://127.0.0.1:1',
};
prepareDatabase(createLayout(), { env });
linkPublicStorage(env);

const backend = startBackendServer({ port, env, stdio: 'ignore' });
const servers = [];
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  backend.kill('SIGTERM');
  await Promise.all(servers.map((server) => server.close()));
  process.exitCode = code;
  clearTimeout(timer);
}
const timer = setTimeout(stop, 2 * 60 * 60 * 1000);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop());
backend.on('exit', () => stop(1));
try {
  const server = await createServer({
    root: path.resolve(import.meta.dirname, '..'),
    server: { host, port: 0, strictPort: false, hmr: false, forwardConsole: false },
  });
  servers.push(server);
  await server.listen();
  for (const variant of ['A', 'B', 'C']) {
    for (const route of ['shop', 'shop-phone.html']) {
      console.log(`${server.resolvedUrls.local[0]}${route}?variant=${variant}`);
    }
  }
} catch (error) {
  await stop(1);
  throw error;
}
