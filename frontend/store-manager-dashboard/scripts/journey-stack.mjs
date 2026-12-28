import { spawn } from 'node:child_process';
import { constants, copyFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { preview } from 'vite';
import { apps, demoHost } from './journey-apps.mjs';
import { createE2EStack, startStaffSceneStandIn } from '../../e2e-stack.mjs';

const folder = process.env.JOURNEY_DIR;
if (!folder || !process.env.E2E_DATABASE_PATH) throw new Error('Start with scripts/journeys.mjs');
const stack = await createE2EStack({});
const scene = await startStaffSceneStandIn(stack, { image: 'tests/fixtures/product-request.png' });
const origin = 'http://127.0.0.1:' + stack.appPort;
await stack.startBackend({
  env: {
    ...scene, APP_URL: origin, DEMO_NAMES_PATH: '',
    CHATBOT_URL: '', CHATBOT_API_KEY: '', VISUAL_SEARCH_SERVICE_URL: '', VISUAL_SEARCH_API_KEY: '',
  },
  prepareDatabase(destination) {
    copyFileSync(path.join(folder, 'shop.sqlite'), destination, constants.COPYFILE_EXCL);
    // SQLite only. demo:build stores absolute photo URLs, including inside JSON snapshots.
    const db = new DatabaseSync(destination);
    try {
      for (const [table, column] of [
        ['products', 'image'], ['product_carts', 'product_snapshot'],
        ['customer_return_visit_items', 'product_snapshot'], ['stock_transfers', 'product_image'],
        ['damaged_inventory_units', 'product_image'],
      ]) {
        db.prepare(`UPDATE ${table} SET ${column} = replace(${column}, ?, ?)
          WHERE ${column} LIKE ?`).run(demoHost, new URL(origin).host, '%' + demoHost + '%');
      }
    } finally {
      db.close();
    }
  },
});

async function serve(app, base) {
  const port = await stack.freePort();
  const server = await preview({
    configFile: false, base, root: folder,
    build: { outDir: app }, preview: { host: '127.0.0.1', port, strictPort: true },
  });
  stack.onStop(() => server.close());
  return String(port);
}

const ports = {};
for (const { app, base, port } of apps) ports[port] = await serve(app, base);
const gateway = spawn(process.execPath, ['../dev-gateway.mjs'], {
  env: { ...process.env, ...ports, PUBLIC_PORT: String(stack.appPort) },
  stdio: 'ignore',
});
stack.killOnStop(gateway);
gateway.on('error', error => stack.fail('journeyGateway', error.message));
await stack.waitForHttp(origin);
