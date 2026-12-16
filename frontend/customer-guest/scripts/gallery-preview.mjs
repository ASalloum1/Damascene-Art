// Local photo review only. Never run a live AI round or mutate the source dataset.
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { createServer as createSocket } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'vite';
import { createLayout } from '../../../tools/dev/layout.mjs';
import { prepareDatabase } from '../../../tools/dev/database.mjs';
import { liveLayout } from '../../../tools/dev/live/dataset.mjs';
import { linkPublicStorage, startBackendServer } from '../../../tools/dev/php-server.mjs';

const host = '127.0.0.1';
const dir = mkdtempSync(path.join(tmpdir(), 'gallery-282-'));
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
const db = new DatabaseSync(database, { readOnly: true });
const product = db.prepare(`SELECT p.id, p.name FROM products p JOIN product_images i ON p.id=i.product_id
  GROUP BY p.id HAVING count(*) > 1 ORDER BY count(*) DESC, p.id LIMIT 1`).get();
if (!product) throw new Error('gallery-preview: a multi-photo product is required');
product.images = db.prepare(`SELECT id, is_primary, sort_order, source, '/storage/' || image_path AS image_url
  FROM product_images WHERE product_id=? ORDER BY sort_order`).all(product.id);
db.close();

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
  for (const staff of [false, true]) {
    const root = path.resolve(import.meta.dirname, staff ? '../../Admin-panel' : '..');
    const server = await createServer({
      root,
      server: { host, port: 0, strictPort: false, hmr: false, forwardConsole: false },
      define: staff ? { 'import.meta.env.GALLERY_PREVIEW': JSON.stringify(product) } : {},
    });
    servers.push(server);
    await server.listen();
    const route = staff ? 'gallery-prototype.html' : `products/${product.id}`;
    console.log(`${server.resolvedUrls.local[0]}${route}?variant=A`);
  }
} catch (error) {
  await stop(1);
  throw error;
}
