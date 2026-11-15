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
// origin, so the token the login page saves in localStorage reaches this app.
//
// The database is backend/database/e2e-store.sqlite, recreated on every
// start; your own backend/database/database.sqlite is never touched.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const customerDir = path.resolve(appDir, '../customer-guest');
const backendDir = path.resolve(appDir, '../../backend');
const databasePath = path.join(backendDir, 'database', 'e2e-store.sqlite');
const BACKEND_READY_TIMEOUT_MS = 60_000;
const APP_BASE = '/store/';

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

const backendPort = await freePort();
const customerPort = await freePort();
const backendUrl = `http://127.0.0.1:${backendPort}`;
const customerUrl = `http://127.0.0.1:${customerPort}`;
// Environment variables win over backend/.env (Laravel never overwrites
// them), so a developer's own .env keeps working and is never edited.
const backendEnv = {
  ...process.env,
  APP_ENV: 'local',
  APP_DEBUG: 'true',
  APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
  APP_URL: backendUrl,
  DB_CONNECTION: 'sqlite',
  DB_DATABASE: databasePath,
  LOG_CHANNEL: 'stderr',
  MAIL_MAILER: 'log',
};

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
  await Promise.all(viteServers.map((server) => server.close().catch(() => {})));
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
// VITE_API_BASE_URL in the environment wins over each app's .env files.
// HMR is off: the browser reaches the customer site through a proxy, and
// tests never edit source files.
process.env.VITE_API_BASE_URL = backendUrl;
const { createServer } = await import('vite');

// The customer site, with its own vite.config.js and node_modules.
const customer = await createServer({
  root: customerDir,
  server: { host: '127.0.0.1', port: customerPort, strictPort: true, hmr: false },
});
viteServers.push(customer);
await customer.listen();
console.log(`[e2e-stack] customer site ready at ${customerUrl}`);

// This app under /store/. Vite runs the proxy before its base check, so every
// path outside /store/ (the login page, its assets) goes to the customer site.
const store = await createServer({
  root: appDir,
  base: APP_BASE,
  server: {
    host: '127.0.0.1',
    port: appPort,
    strictPort: true,
    hmr: false,
    proxy: {
      '^/(?!store(/|$))': { target: customerUrl },
    },
  },
});
viteServers.push(store);
await store.listen();
store.printUrls();

// Deletes the e2e database and rebuilds it from the migrations and seeders,
// so every run starts from the same data (both manager logins, the catalog and
// the isolated location-stock fixtures).
function resetDatabase(env) {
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
