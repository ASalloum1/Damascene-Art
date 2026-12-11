// Starts the shared reviewer-to-requester E2E environment: a fresh Laravel
// database, the customer login at `/`, manager app at `/store/`, and Admin at
// `/admin/`, all on one origin and pointed at the same backend.
// Adapted from frontend/Admin-panel/scripts/e2e-stack.js. The difference: this
// app has no login screen of its own, so the browser signs in on the customer
// site at "/" and is sent to "/store/", as in `npm run dev` in frontend/.
// e2e.config.ts runs this script as the target's app.command, so the runner
// starts it before the tests, waits for the app URL, and stops it afterwards
// (it signals the whole process group, PHP server included).
//
//   PORT  the port the browser uses (the runner passes the free port it picked)
//
// On PORT, this app's Vite server answers /store/, routes /admin/ to Admin
// Vite, and proxies remaining paths to the customer site on its own free port. Both share the
// origin, so the separate customer and staff cookie sessions work through the
// same browser origin.
//
// The database is backend/database/e2e-store.sqlite, recreated on every
// start; your own backend/database/database.sqlite is never touched.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { linkPublicStorage, startBackendServer } from '../../../tools/dev/php-server.mjs';
import { sceneThemes } from '../../../tools/dev/scene-themes.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const customerDir = path.resolve(appDir, '../customer-guest');
const adminDir = path.resolve(appDir, '../Admin-panel');
const backendDir = path.resolve(appDir, '../../backend');
const databasePath = process.env.E2E_DATABASE_PATH || path.join(backendDir, 'database', 'e2e-store.sqlite');
const cachePath = path.resolve(`${databasePath}.cache`);
mkdirSync(cachePath, { recursive: true });
accessSync(cachePath, constants.W_OK);
const BACKEND_READY_TIMEOUT_MS = 60_000;
const standalone = process.env.E2E_STANDALONE === 'true';
// Opt-in Admin-to-store treasury check; it reaches Admin through this stack's /admin/ route.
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
if (!standalone && !existsSync(path.join(adminDir, 'node_modules', 'vite'))) {
  fail('main', `the admin reviewer portal serves /admin/ in this stack; run "npm ci" in ${adminDir}`);
}

const handedOut = new Set([appPort]);
const backendPort = await freePort();
const reverbPort = await freePort();
const customerPort = await freePort();
const adminPort = standalone ? null : await freePort();
const sceneServicePort = await freePort();
const backendUrl = `http://127.0.0.1:${backendPort}`;
const reverbUrl = `http://127.0.0.1:${reverbPort}`;
const reverbAppKey = 'damascene-e2e-key';
const customerUrl = `http://127.0.0.1:${customerPort}`;
const adminUrl = adminPort ? `http://127.0.0.1:${adminPort}` : null;
const sceneServiceUrl = `http://127.0.0.1:${sceneServicePort}`;
const sceneImageBase64 = readFileSync(path.join(appDir, 'tests/fixtures/product-request.png')).toString('base64');
// The service's own themes by their own names (themes.py), so tests choose them as staff see them.
let sceneServiceThemes;
try {
  sceneServiceThemes = sceneThemes();
} catch (error) {
  fail('main', error.message);
}
const sceneService = createHttpServer(async (request, response) => {
  const url = new URL(request.url, sceneServiceUrl);
  response.setHeader('content-type', 'application/json');

  if (request.headers['x-api-key'] !== 'e2e-scene-key') {
    response.writeHead(403).end(JSON.stringify({ error: 'invalid test key' }));
    return;
  }

  if (request.method === 'GET' && url.pathname === '/themes') {
    response.writeHead(200).end(JSON.stringify({ themes: sceneServiceThemes }));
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
  CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${appPort},${customerUrl}`,
  SANCTUM_STATEFUL_DOMAINS: `127.0.0.1:${appPort},127.0.0.1:${customerPort}`,
  DB_CONNECTION: 'sqlite',
  DB_DATABASE: databasePath,
  // Share cache across PHP/Reverb without polling the business database during writes.
  CACHE_STORE: 'file',
  CACHE_FILE_PATH: cachePath,
  LOG_CHANNEL: 'stderr',
  MAIL_MAILER: 'log',
  BROADCAST_CONNECTION: 'reverb',
  REVERB_APP_ID: 'damascene-e2e',
  REVERB_APP_KEY: reverbAppKey,
  REVERB_APP_SECRET: 'damascene-e2e-secret',
  REVERB_HOST: '127.0.0.1',
  REVERB_PORT: String(reverbPort),
  REVERB_SCHEME: 'http',
  REVERB_SERVER_HOST: '127.0.0.1',
  REVERB_SERVER_PORT: String(reverbPort),
  SCENE_SERVICE_URL: sceneServiceUrl,
  SCENE_SERVICE_API_KEY: 'e2e-scene-key',
  // The suites generate several scenes a minute; keep the staff scene limiter out of their way.
  SCENE_STAFF_PER_MINUTE: '120',
  SCENE_STAFF_PER_DAY: '1000',
};

// The shared PHP part links public/storage, loads backend/php/uploads.ini and refuses to
// start below the limits the upload rules accept. It passes this environment on to the
// server, so the server cannot fall back to backend/.env.
let backend;
try {
  linkPublicStorage(backendEnv);
  resetDatabase(backendEnv);
  backend = startBackendServer({ port: backendPort, env: backendEnv, stdio: ['ignore', 'inherit', 'inherit'] });
} catch (error) {
  fail('main', error.message);
}
backend.on('error', (error) => fail('main', `could not start the backend: ${error.message}`));

const reverb = spawn(
  'php',
  ['artisan', 'reverb:start', '--host=127.0.0.1', `--port=${reverbPort}`],
  { cwd: backendDir, env: backendEnv, stdio: ['ignore', 'inherit', 'inherit'] },
);
reverb.on('error', (error) => fail('main', `could not start "php artisan reverb:start": ${error.message}`));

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
  if (reverb.exitCode === null && reverb.signalCode === null) reverb.kill('SIGTERM');
  if (backend.exitCode === null && backend.signalCode === null) backend.kill('SIGTERM');
  process.exit(code);
}
backend.on('exit', (code, signal) => {
  if (stopping) return;
  console.error(`[e2e-stack] main: backend exited (${signal ?? `code ${code}`})`);
  stop(1);
});
reverb.on('exit', (code, signal) => {
  if (stopping) return;
  console.error(`[e2e-stack] main: reverb exited (${signal ?? `code ${code}`})`);
  stop(1);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
// A startup error after the PHP servers spawn (such as a Vite port already in
// use) must take them down too. Otherwise the backend keeps answering on its
// port and the runner sees a live stack that serves the wrong app.
process.on('uncaughtException', (error) => {
  console.error(`[e2e-stack] main: ${error.stack ?? error}`);
  stop(1);
});

await Promise.all([
  waitForBackend(`${backendUrl}/up`),
  waitForPort('127.0.0.1', reverbPort),
]);
console.log(`[e2e-stack] backend ready at ${backendUrl}, reverb ready at ${reverbUrl}`);

// Both Vite servers run in this process, so ending this process ends them.
// Browser API paths are relative; BACKEND_ORIGIN selects the server-side Vite
// proxy target. HMR is off and tests never edit source files.
process.env.BACKEND_ORIGIN = backendUrl;
process.env.REVERB_ORIGIN = reverbUrl;
process.env.VITE_REVERB_APP_KEY = reverbAppKey;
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

if (adminUrl) {
  const admin = await createServer({
    root: adminDir,
    base: '/admin/',
    server: { host: '127.0.0.1', port: adminPort, strictPort: true, hmr: false },
  });
  viteServers.push(admin);
  await admin.listen();
  console.log(`[e2e-stack] admin reviewer ready at ${adminUrl}/admin/`);
}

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
  plugins: [{
    name: 'e2e-bodyless-readiness',
    configureServer(server) {
      // Run before base rewriting, proxying, and HTML fallback. The runner
      // does not consume readiness bodies, which can crash Undici at EOF.
      server.middlewares.use((request, response, next) => {
        if (request.url !== '/__e2e/ready') return next();
        response.writeHead(204).end();
      });
    },
  }],
  server: {
    host: '127.0.0.1',
    port: appPort,
    strictPort: true,
    hmr: false,
    proxy: standalone
      ? {}
      : {
          '^/app(?:/|$)': { target: reverbUrl, changeOrigin: false, ws: true },
          '^/admin(?:/|$)': { target: adminUrl, changeOrigin: false },
          '^/(?!store(/|$))': { target: customerUrl },
        },
  },
});
viteServers.push(store);
await store.listen();

if (crossPanelTreasury) {
  if (standalone) fail('main', 'the cross-panel treasury check needs the shared /admin/ route; unset E2E_STANDALONE');
  const runtimeConfigDir = path.join(appDir, '.e2e');
  mkdirSync(runtimeConfigDir, { recursive: true });
  writeFileSync(
    path.join(runtimeConfigDir, 'treasury-cross-panel.json'),
    `${JSON.stringify({ adminUrl: `http://127.0.0.1:${appPort}/admin/` })}\n`,
  );
}
store.printUrls();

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

  // Stored emotion analysis for the review screens (#122): no model is wired, so only this fixture holds results.
  const reviewAnalysisFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EReviewAnalysisSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (reviewAnalysisFixtures.error) fail('resetDatabase', `could not seed review analysis E2E fixtures: ${reviewAnalysisFixtures.error.message}`);
  if (reviewAnalysisFixtures.status !== 0) fail('resetDatabase', `review analysis E2E seeder exited with code ${reviewAnalysisFixtures.status}`);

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

  // Seed the gallery fixture product last so it does not shift the QR-DA codes or catalog page the manager suite pins.
  const productGalleryFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EProductGallerySeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (productGalleryFixtures.error) fail('resetDatabase', `could not seed product gallery E2E fixtures: ${productGalleryFixtures.error.message}`);
  if (productGalleryFixtures.status !== 0) fail('resetDatabase', `product gallery E2E seeder exited with code ${productGalleryFixtures.status}`);
}


async function waitForBackend(url) {
  const deadline = Date.now() + BACKEND_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      await response.body?.cancel();
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  console.error(`[e2e-stack] waitForBackend: backend did not answer ${url} within ${BACKEND_READY_TIMEOUT_MS} ms`);
  await stop(1);
}

function waitForPort(host, port) {
  const deadline = Date.now() + BACKEND_READY_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect(port, host);
      socket.once('connect', () => {
        socket.end();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() >= deadline) {
          reject(new Error(`port ${host}:${port} did not open within ${BACKEND_READY_TIMEOUT_MS} ms`));
          return;
        }
        setTimeout(attempt, 200);
      });
    };
    attempt();
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      // The kernel can return a just-closed port again before its server has taken it.
      server.close(() => resolve(handedOut.has(port) ? freePort() : (handedOut.add(port), port)));
    });
  });
}

function fail(functionName, message) {
  console.error(`[e2e-stack] ${functionName}: ${message}`);
  process.exit(1);
}
