// Starts everything the store-manager dashboard's e2e tests need: the Laravel
// backend on a freshly seeded SQLite database, the customer site (which owns
// the shared login page), and this app, all pointed at that backend.
// Adapted from frontend/Admin-panel/scripts/e2e-stack.js. The difference: this
// app has no login screen of its own, so the browser signs in on the customer
// site at "/" and is sent to "/store/", as in `npm run dev` in frontend/.
// e2e.config.ts runs this script as the target's app.command, so the runner
// starts it before the tests, waits for the app URL, and stops it afterwards
// (it signals the whole process group, PHP server included).
//
//   PORT  the port the browser uses (the runner passes the free port it picked)
//
// On PORT, this app's Vite server answers /store/ and proxies every other path
// to the customer site's Vite server on a free port of its own. Both share the
// origin, so the separate customer and staff cookie sessions work through the
// same browser origin.
//
// The database is backend/database/e2e-store.sqlite, recreated on every
// start; your own backend/database/database.sqlite is never touched.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const customerDir = path.resolve(appDir, '../customer-guest');
const adminDir = path.resolve(appDir, '../Admin-panel');
const backendDir = path.resolve(appDir, '../../backend');
const databasePath = process.env.E2E_DATABASE_PATH || path.join(backendDir, 'database', 'e2e-store.sqlite');
const BACKEND_READY_TIMEOUT_MS = 60_000;
const standalone = process.env.E2E_STANDALONE === 'true';
const crossPanelTreasury = process.env.E2E_TREASURY_CROSS_PANEL === 'true';
const APP_BASE = standalone ? '/' : '/store/';

const appPort = Number(process.env.PORT);
if (!Number.isInteger(appPort) || appPort <= 0) {
  fail('main', 'PORT must name the port for the app (e2e.config.ts passes it)');
}
if (!existsSync(path.join(backendDir, 'vendor', 'autoload.php'))) {
  fail('main', `backend dependencies are missing; run "composer install" in ${backendDir}`);
}
if (!existsSync(path.join(customerDir, 'node_modules', 'vite'))) {
  fail('main', `the customer site serves the login page; run "npm ci" in ${customerDir}`);
}
if (crossPanelTreasury && !existsSync(path.join(adminDir, 'node_modules', 'vite'))) {
  fail('main', `the cross-panel treasury check needs Admin Vite; run "npm ci" in ${adminDir}`);
}

const backendPort = await freePort();
const customerPort = await freePort();
const sceneServicePort = await freePort();
let adminPort;
if (crossPanelTreasury) {
  const occupiedPorts = new Set([appPort, backendPort, customerPort, sceneServicePort]);
  do { adminPort = await freePort(); } while (occupiedPorts.has(adminPort));
}
const backendUrl = `http://127.0.0.1:${backendPort}`;
const customerUrl = `http://127.0.0.1:${customerPort}`;
const sceneServiceUrl = `http://127.0.0.1:${sceneServicePort}`;
const adminUrl = crossPanelTreasury ? `http://127.0.0.1:${adminPort}` : null;
const sceneImageBase64 = readFileSync(path.join(appDir, 'tests/fixtures/product-request.png')).toString('base64');
const sceneService = createHttpServer(async (request, response) => {
  const url = new URL(request.url, sceneServiceUrl);
  response.setHeader('content-type', 'application/json');

  if (request.headers['x-api-key'] !== 'e2e-scene-key') {
    response.writeHead(403).end(JSON.stringify({ error: 'invalid test key' }));
    return;
  }

  if (request.method === 'GET' && url.pathname === '/themes') {
    response.writeHead(200).end(JSON.stringify({
      themes: [{ id: 'old_damascus_wall', name_en: 'Old Damascus', name_ar: 'دمشق القديمة' }],
    }));
    return;
  }

  if (request.method === 'POST' && url.pathname === '/marketing') {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const multipartBody = Buffer.concat(chunks).toString('latin1');
    if (!multipartBody.includes('name="image"') || !multipartBody.includes('name="theme_id"')) {
      response.writeHead(422).end(JSON.stringify({ error: 'expected image and theme' }));
      return;
    }

    response.writeHead(200).end(JSON.stringify({ image_base64: sceneImageBase64 }));
    return;
  }

  response.writeHead(404).end(JSON.stringify({ error: 'not found' }));
});
await new Promise((resolve, reject) => {
  sceneService.once('error', reject);
  sceneService.listen(sceneServicePort, '127.0.0.1', resolve);
});
// Environment variables win over backend/.env (Laravel never overwrites
// them), so a developer's own .env keeps working and is never edited.
const backendEnv = {
  ...process.env,
  APP_ENV: 'local',
  APP_DEBUG: 'true',
  APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
  APP_URL: backendUrl,
  CORS_ALLOWED_ORIGINS: [
    `http://127.0.0.1:${appPort}`,
    customerUrl,
    ...(adminUrl ? [adminUrl] : []),
  ].join(','),
  SANCTUM_STATEFUL_DOMAINS: [
    `127.0.0.1:${appPort}`,
    `127.0.0.1:${customerPort}`,
    ...(adminPort ? [`127.0.0.1:${adminPort}`] : []),
  ].join(','),
  DB_CONNECTION: 'sqlite',
  DB_DATABASE: databasePath,
  LOG_CHANNEL: 'stderr',
  MAIL_MAILER: 'log',
  SCENE_SERVICE_URL: sceneServiceUrl,
  SCENE_SERVICE_API_KEY: 'e2e-scene-key',
};

ensurePublicStorageLink(backendEnv);
resetDatabase(backendEnv);

// --no-reload passes this environment on to the PHP server it starts;
// without it the server rereads backend/.env and could use another database.
const backend = spawn(
  'php',
  ['artisan', 'serve', '--host=127.0.0.1', `--port=${backendPort}`, '--no-reload'],
  { cwd: backendDir, env: backendEnv, stdio: ['ignore', 'inherit', 'inherit'] },
);
backend.on('error', (error) => fail('main', `could not start "php artisan serve": ${error.message}`));

const viteServers = [];
let stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  await Promise.all([
    ...viteServers.map((server) => server.close().catch(() => {})),
    new Promise((resolve) => {
      if (sceneService.listening) sceneService.close(resolve);
      else resolve();
    }),
  ]);
  if (backend.exitCode === null && backend.signalCode === null) backend.kill('SIGTERM');
  process.exit(code);
}
backend.on('exit', (code, signal) => {
  if (stopping) return;
  console.error(`[e2e-stack] main: backend exited (${signal ?? `code ${code}`})`);
  stop(1);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));

await waitForBackend(`${backendUrl}/up`);
console.log(`[e2e-stack] backend ready at ${backendUrl}`);

// Both Vite servers run in this process, so ending this process ends them.
// Browser API paths are relative; BACKEND_ORIGIN selects the server-side Vite
// proxy target. HMR is off and tests never edit source files.
process.env.BACKEND_ORIGIN = backendUrl;
process.env.VITE_API_BASE_URL = '';
if (standalone) {
  process.env.VITE_STANDALONE_STORE_PORT = String(appPort);
}
const { createServer } = await import('vite');

// The customer site, with its own vite.config.js and node_modules.
const customer = await createServer({
  root: customerDir,
  server: { host: '127.0.0.1', port: customerPort, strictPort: true, hmr: false },
});
viteServers.push(customer);
await customer.listen();
console.log(`[e2e-stack] customer site ready at ${customerUrl}`);

if (standalone) {
  let offlineAdminPort;
  do { offlineAdminPort = await freePort(); } while (offlineAdminPort === appPort);
  process.env.VITE_STANDALONE_ADMIN_PORT = String(offlineAdminPort);
}

// The usual stack serves this app under /store/ and proxies other paths to the
// customer site. The standalone stack serves it at / so its local staff login
// can be exercised with the sibling dashboard unavailable.
const store = await createServer({
  root: appDir,
  base: APP_BASE,
  server: {
    host: '127.0.0.1',
    port: appPort,
    strictPort: true,
    hmr: false,
    proxy: standalone ? {} : { '^/(?!store(/|$))': { target: customerUrl } },
  },
});
viteServers.push(store);
await store.listen();
store.printUrls();

if (crossPanelTreasury) {
  const admin = await createServer({
    root: adminDir,
    base: '/',
    server: { host: '127.0.0.1', port: adminPort, strictPort: true, hmr: false },
  });
  viteServers.push(admin);
  await admin.listen();
  console.log(`[e2e-stack] Admin panel ready at ${adminUrl}`);

  const runtimeConfigDir = path.join(appDir, '.e2e');
  mkdirSync(runtimeConfigDir, { recursive: true });
  writeFileSync(path.join(runtimeConfigDir, 'treasury-cross-panel.json'), `${JSON.stringify({ adminUrl })}\n`);
}

await waitForReady(`${customerUrl}/`, 'customer site');
await waitForReady(`http://127.0.0.1:${appPort}${APP_BASE}`, 'store manager app');
if (adminUrl) await waitForReady(`${adminUrl}/`, 'Admin panel');

// Deletes the e2e database and rebuilds it from the migrations and seeders,
// so every run starts from the same data (both manager logins, the catalog and
// the isolated location-stock fixtures).
function resetDatabase(env) {
  if (process.env.E2E_DATABASE_PATH && existsSync(databasePath)) fail('resetDatabase', `refusing to replace existing test database ${databasePath}`);
  rmSync(databasePath, { force: true });
  writeFileSync(databasePath, '');
  const result = spawnSync('php', ['artisan', 'migrate:fresh', '--seed', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (result.error) fail('resetDatabase', `could not run php: ${result.error.message}`);
  if (result.status !== 0) fail('resetDatabase', `"php artisan migrate:fresh --seed" exited with code ${result.status}`);

  const inventoryFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EOnlineInventorySeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (inventoryFixtures.error) fail('resetDatabase', `could not seed online inventory fixtures: ${inventoryFixtures.error.message}`);
  if (inventoryFixtures.status !== 0) fail('resetDatabase', `online inventory E2E seeder exited with code ${inventoryFixtures.status}`);

  const managerFixture = spawnSync('php', ['artisan', 'db:seed', '--class=E2EOnlineManagerSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (managerFixture.error) fail('resetDatabase', `could not seed online manager fixture: ${managerFixture.error.message}`);
  if (managerFixture.status !== 0) fail('resetDatabase', `online manager E2E seeder exited with code ${managerFixture.status}`);

  const settlementFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EBranchSettlementSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (settlementFixtures.error) fail('resetDatabase', `could not seed branch settlement fixture: ${settlementFixtures.error.message}`);
  if (settlementFixtures.status !== 0) fail('resetDatabase', `branch settlement E2E seeder exited with code ${settlementFixtures.status}`);

  const transferFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EStockTransferSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (transferFixtures.error) fail('resetDatabase', `could not seed stock transfer fixture: ${transferFixtures.error.message}`);
  if (transferFixtures.status !== 0) fail('resetDatabase', `stock transfer E2E seeder exited with code ${transferFixtures.status}`);

  const fulfillmentFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EOrderFulfillmentSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env: { ...env, E2E_FULFILLMENT_WAREHOUSE_STATUS: 'in_transit' },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (fulfillmentFixtures.error) fail('resetDatabase', `could not seed order fulfillment fixtures: ${fulfillmentFixtures.error.message}`);
  if (fulfillmentFixtures.status !== 0) fail('resetDatabase', `order fulfillment E2E seeder exited with code ${fulfillmentFixtures.status}`);
}

function ensurePublicStorageLink(env) {
  const linkPath = path.join(backendDir, 'public', 'storage');
  try {
    lstatSync(linkPath);
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const result = spawnSync('php', ['artisan', 'storage:link'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (result.error) fail('ensurePublicStorageLink', `could not create the public storage link: ${result.error.message}`);
  if (result.status !== 0) fail('ensurePublicStorageLink', `"php artisan storage:link" exited with code ${result.status}`);
}

async function waitForBackend(url) {
  const deadline = Date.now() + BACKEND_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  fail('waitForBackend', `backend did not answer ${url} within ${BACKEND_READY_TIMEOUT_MS} ms`);
}

async function waitForReady(url, name) {
  const deadline = Date.now() + BACKEND_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) {
        console.log(`[e2e-stack] ${name} ready at ${url}`);
        return;
      }
    } catch {
      // The Vite server may still be finishing its first request.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  fail('waitForReady', `${name} did not answer ${url} within ${BACKEND_READY_TIMEOUT_MS} ms`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function fail(functionName, message) {
  console.error(`[e2e-stack] ${functionName}: ${message}`);
  process.exit(1);
}
