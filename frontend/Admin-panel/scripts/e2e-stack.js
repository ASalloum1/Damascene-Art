// Starts everything the admin panel's e2e tests need: the Laravel backend on
// a freshly seeded SQLite database, then this app's Vite dev server pointed
// at it. Adapted from frontend/customer-guest/scripts/e2e-stack.js; the only
// difference is the database file, so both suites can run at the same time.
// e2e.config.ts runs this script as the target's app.command, so the runner
// starts it before the tests, waits for the app URL, and stops it afterwards
// (it signals the whole process group, PHP server included).
//
//   PORT  the port Vite listens on (the runner passes the free port it picked)
//
// The database is backend/database/e2e-admin.sqlite, recreated on every
// start; your own backend/database/database.sqlite is never touched.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { linkPublicStorage, startBackendServer } from '../../../tools/dev/php-server.mjs';
import { sceneThemes } from '../../../tools/dev/scene-themes.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.resolve(appDir, '../../backend');
const databasePath = process.env.E2E_DATABASE_PATH || path.join(backendDir, 'database', 'e2e-admin.sqlite');
const cachePath = path.resolve(`${databasePath}.cache`);
mkdirSync(cachePath, { recursive: true });
accessSync(cachePath, constants.W_OK);
const BACKEND_READY_TIMEOUT_MS = 60_000;

const appPort = Number(process.env.PORT);
if (!Number.isInteger(appPort) || appPort <= 0) {
  fail('main', 'PORT must name the port for the app (e2e.config.ts passes it)');
}
if (!existsSync(path.join(backendDir, 'vendor', 'autoload.php'))) {
  fail('main', `backend dependencies are missing; run "composer install" in ${backendDir}`);
}

const backendPort = await freePort();
const reverbPort = await freePort();
const backendUrl = `http://127.0.0.1:${backendPort}`;
const reverbUrl = `http://127.0.0.1:${reverbPort}`;
const reverbAppKey = 'damascene-e2e-key';
// A stand-in for the scene-generation service, so the card edit window's «مشهد تسويقي» runs
// through the real backend draft and save routes. It answers with the image fixture.
const sceneServicePort = await freePort();
const sceneServiceUrl = `http://127.0.0.1:${sceneServicePort}`;
const sceneImageBase64 = readFileSync(path.join(appDir, 'tests/fixtures/gallery-landscape.png')).toString('base64');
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
  CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${appPort}`,
  SANCTUM_STATEFUL_DOMAINS: `127.0.0.1:${appPort}`,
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

let vite;
let stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  await vite?.close().catch(() => {});
  await new Promise((resolve) => (sceneService.listening ? sceneService.close(resolve) : resolve()));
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

await Promise.all([
  waitForBackend(`${backendUrl}/up`),
  waitForPort('127.0.0.1', reverbPort),
]);
console.log(`[e2e-stack] backend ready at ${backendUrl}, reverb ready at ${reverbUrl}`);

// Vite runs in this process, so ending this process always ends Vite.
// VITE_API_BASE_URL in the environment wins over this app's .env files.
process.env.BACKEND_ORIGIN = backendUrl;
process.env.REVERB_ORIGIN = reverbUrl;
process.env.VITE_REVERB_APP_KEY = reverbAppKey;
process.env.VITE_API_BASE_URL = '';
const { createServer } = await import('vite');
vite = await createServer({
  root: appDir,
  server: { host: '127.0.0.1', port: appPort, strictPort: true },
});
await vite.listen();
vite.printUrls();

// Deletes the e2e database and rebuilds it from the migrations and seeders,
// so every run starts from the same data (admin@example.com, the catalog and
// isolated location-stock fixtures).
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

  const productRequestFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EProductRequestSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (productRequestFixtures.error) fail('resetDatabase', `could not seed product request E2E fixture: ${productRequestFixtures.error.message}`);
  if (productRequestFixtures.status !== 0) fail('resetDatabase', `product request E2E seeder exited with code ${productRequestFixtures.status}`);

  const productGalleryFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EProductGallerySeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (productGalleryFixtures.error) fail('resetDatabase', `could not seed product gallery E2E fixtures: ${productGalleryFixtures.error.message}`);
  if (productGalleryFixtures.status !== 0) fail('resetDatabase', `product gallery E2E seeder exited with code ${productGalleryFixtures.status}`);

  const expenseVendorFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EExpensesVendorsSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (expenseVendorFixtures.error) fail('resetDatabase', `could not seed expense/vendor E2E fixtures: ${expenseVendorFixtures.error.message}`);
  if (expenseVendorFixtures.status !== 0) fail('resetDatabase', `expense/vendor E2E seeder exited with code ${expenseVendorFixtures.status}`);

  const fulfillmentFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EOrderFulfillmentSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (fulfillmentFixtures.error) fail('resetDatabase', `could not seed order fulfillment fixtures: ${fulfillmentFixtures.error.message}`);
  if (fulfillmentFixtures.status !== 0) fail('resetDatabase', `order fulfillment E2E seeder exited with code ${fulfillmentFixtures.status}`);

  const onlineManagerFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EOnlineManagerSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (onlineManagerFixtures.error) fail('resetDatabase', `could not seed online manager fixture: ${onlineManagerFixtures.error.message}`);
  if (onlineManagerFixtures.status !== 0) fail('resetDatabase', `online manager E2E seeder exited with code ${onlineManagerFixtures.status}`);

  // Stored emotion analysis for the review screens (#122): no model is wired, so only this fixture holds results.
  const reviewAnalysisFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EReviewAnalysisSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (reviewAnalysisFixtures.error) fail('resetDatabase', `could not seed review analysis E2E fixtures: ${reviewAnalysisFixtures.error.message}`);
  if (reviewAnalysisFixtures.status !== 0) fail('resetDatabase', `review analysis E2E seeder exited with code ${reviewAnalysisFixtures.status}`);

  const settlementFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EBranchSettlementReviewSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (settlementFixtures.error) fail('resetDatabase', `could not seed branch settlement review fixture: ${settlementFixtures.error.message}`);
  if (settlementFixtures.status !== 0) fail('resetDatabase', `branch settlement review E2E seeder exited with code ${settlementFixtures.status}`);

  const dashboardSettlementFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EDashboardSettlementSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (dashboardSettlementFixtures.error) fail('resetDatabase', `could not seed Admin dashboard settlement fixture: ${dashboardSettlementFixtures.error.message}`);
  if (dashboardSettlementFixtures.status !== 0) fail('resetDatabase', `Admin dashboard settlement E2E seeder exited with code ${dashboardSettlementFixtures.status}`);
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
      server.close(() => resolve(port));
    });
  });
}

function fail(functionName, message) {
  console.error(`[e2e-stack] ${functionName}: ${message}`);
  process.exit(1);
}
