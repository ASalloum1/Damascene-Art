// Starts everything the e2e tests need: the Laravel backend on a freshly
// seeded SQLite database, then this app's Vite dev server pointed at it.
// e2e.config.ts runs this script as the target's app.command, so the runner
// starts it before the tests, waits for the app URL, and stops it afterwards
// (it signals the whole process group, PHP server included).
//
//   PORT  the port Vite listens on (the runner passes the free port it picked)
//
// The database is backend/database/e2e.sqlite, recreated on every start; your
// own backend/database/database.sqlite is never touched.
import { spawn, spawnSync } from 'node:child_process';
import { createServer as createHttpServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startVisualSearchStandIn } from './visual-search-stand-in.js';
import { CHATBOT_STAND_IN_KEY, startChatbotStandIn } from './chatbot-stand-in.js';
import { linkPublicStorage, startBackendServer } from '../../../tools/dev/php-server.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.resolve(appDir, '../../backend');
const databasePath = process.env.E2E_DATABASE_PATH || path.join(backendDir, 'database', 'e2e.sqlite');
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
// A stand-in for the scene-generation service, so the scene editor (path C) runs through the
// real backend route and storage. It answers every edit with a small JPEG fixture; a prompt
// containing "[slow]" is answered after SLOW_SCENE_MS, so a test can leave mid-generation.
const SLOW_SCENE_MS = 3_000;
const sceneServicePort = await freePort();
const sceneServiceUrl = `http://127.0.0.1:${sceneServicePort}`;
const sceneImageBase64 = readFileSync(path.join(appDir, 'tests/fixtures/scene-result.jpg')).toString('base64');
// PROTOTYPE ONLY (#252 round 6): with PROTOTYPE_252_SEED=1 the stand-in answers with a drawn
// scene of the catalog photo it was sent (backend/database/seeders/prototype-252-scenes/, the
// lantern's for any other photo), so the prototype shows a scene instead of the tiny fixture.
const prototypeScenes = process.env.PROTOTYPE_252_SEED === '1' ? loadPrototypeScenes() : null;

function loadPrototypeScenes() {
  const seeders = path.join(backendDir, 'database/seeders');
  return readdirSync(path.join(seeders, 'prototype-252-scenes'))
    .filter((file) => file.endsWith('.jpg'))
    .map((file) => ({
      tile: readFileSync(path.join(seeders, 'catalog-images', file)),
      scene: readFileSync(path.join(seeders, 'prototype-252-scenes', file)).toString('base64'),
      fallback: file === 'damascus-lantern.jpg',
    }));
}

function sceneFor(body) {
  if (!prototypeScenes) return sceneImageBase64;
  const match = prototypeScenes.find((entry) => body.includes(entry.tile)) ?? prototypeScenes.find((entry) => entry.fallback);
  return match.scene;
}
const sceneService = createHttpServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  response.setHeader('content-type', 'application/json');
  if (request.headers['x-api-key'] !== 'e2e-scene-key') {
    response.writeHead(403).end(JSON.stringify({ error: 'invalid test key' }));
    return;
  }
  if (request.method === 'POST' && request.url === '/customer-edit') {
    const body = Buffer.concat(chunks);
    if (body.includes('[slow]')) {
      await new Promise((resolve) => setTimeout(resolve, SLOW_SCENE_MS));
    }
    response.writeHead(200).end(JSON.stringify({ image_base64: sceneFor(body), image_mime: 'image/jpeg' }));
    return;
  }
  response.writeHead(404).end(JSON.stringify({ error: 'not found' }));
});
await new Promise((resolve, reject) => {
  sceneService.once('error', reject);
  sceneService.listen(sceneServicePort, '127.0.0.1', resolve);
});
// Visual search runs against a local stand-in (see visual-search-stand-in.js).
const visualSearchApiKey = 'e2e-visual-search-key';
const visualSearch = await startVisualSearchStandIn({
  port: await freePort(),
  apiKey: visualSearchApiKey,
  unavailableFixture: path.join(appDir, 'tests/fixtures/visual-search-unavailable.png'),
});
// Chatbot stand-in (scripts/chatbot-stand-in.js) behind the real /api/chat proxy.
const chatbotPort = await freePort();
const chatbot = await startChatbotStandIn(chatbotPort);
// Environment variables win over backend/.env (Laravel never overwrites
// them), so a developer's own .env keeps working and is never edited.
const backendEnv = {
  ...process.env,
  APP_ENV: 'local',
  APP_DEBUG: 'true',
  APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
  APP_URL: backendUrl,
  CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${appPort}`,
  // The whole suite signs fixture accounts in from one IP; the production
  // limit (10 a minute) would turn later logins into 429s.
  PORTAL_LOGIN_PER_MINUTE: '60',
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
  // The suite generates about ten scenes as the same customer within a few minutes;
  // the production limit (5 a minute) would turn later generations into 429s.
  SCENE_CUSTOMER_EDIT_PER_MINUTE: '30',
  // The stack keeps its cache (and so the limiter's daily count) between runs, so a
  // day of local runs would pass the production 30 a day.
  SCENE_CUSTOMER_EDIT_PER_DAY: '1000',
  // The editor reads «توليداتي السابقة» on every open, twice in development because
  // src/main.jsx wraps the app in StrictMode.
  SCENE_CUSTOMER_EDIT_LIST_PER_MINUTE: '120',
  VISUAL_SEARCH_SERVICE_URL: visualSearch.url,
  VISUAL_SEARCH_API_KEY: visualSearchApiKey,
  CHATBOT_URL: `http://127.0.0.1:${chatbotPort}`,
  CHATBOT_API_KEY: CHATBOT_STAND_IN_KEY,
  // Every chat journey shares one IP; tests/chatbot.e2e.ts exhausts it on purpose last.
  CHATBOT_PER_MINUTE: '30',
};

// The shared PHP part links public/storage, loads backend/php/uploads.ini and refuses to
// start below the limits the upload rules accept. It passes this environment on to the
// server, so the server cannot fall back to backend/.env.
let backend;
try {
  linkPublicStorage(backendEnv);
  resetDatabase(backendEnv);
  await indexGalleryImages(backendEnv);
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
let gateway;
let stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  await vite?.close().catch(() => {});
  chatbot.close();
  await new Promise((resolve) => (sceneService.listening ? sceneService.close(resolve) : resolve()));
  if (gateway && gateway.exitCode === null && gateway.signalCode === null) gateway.kill('SIGTERM');
  if (reverb.exitCode === null && reverb.signalCode === null) reverb.kill('SIGTERM');
  if (backend.exitCode === null && backend.signalCode === null) backend.kill('SIGTERM');
  await visualSearch.close();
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
// Browser API paths are relative; BACKEND_ORIGIN selects the server-side Vite
// proxy target.
process.env.VITE_API_BASE_URL = '';
process.env.VITE_REVERB_APP_KEY = reverbAppKey;
process.env.BACKEND_ORIGIN = backendUrl;
process.env.REVERB_ORIGIN = reverbUrl;
if (process.env.E2E_BUILT_DIR) {
  const customerPort = await freePort();
  const { preview } = await import('vite');
  vite = await preview({
    root: appDir,
    build: { outDir: process.env.E2E_BUILT_DIR },
    preview: { host: '127.0.0.1', port: customerPort, strictPort: true },
  });
  gateway = spawn(process.execPath, [path.join(appDir, '../dev-gateway.mjs')], {
    cwd: path.join(appDir, '..'),
    env: { ...process.env, PUBLIC_PORT: String(appPort), CUSTOMER_PORT: String(customerPort), BACKEND_ORIGIN: backendUrl, REVERB_ORIGIN: reverbUrl },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  gateway.on('error', (error) => fail('main', `could not start gateway: ${error.message}`));
  await waitForBackend(`http://127.0.0.1:${appPort}/`);
} else {
  const { createServer } = await import('vite');
  vite = await createServer({
    root: appDir,
    server: { host: '127.0.0.1', port: appPort, strictPort: true },
  });
  await vite.listen();
  vite.printUrls();
}

// Deletes the e2e database and rebuilds it from the migrations and seeders,
// so every run starts from the same data (customer1@example.com and the catalog).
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

  const checkoutFixture = spawnSync('php', ['artisan', 'db:seed', '--class=E2ECheckoutInventorySeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (checkoutFixture.error) fail('resetDatabase', `could not seed checkout inventory fixture: ${checkoutFixture.error.message}`);
  if (checkoutFixture.status !== 0) fail('resetDatabase', `checkout inventory E2E seeder exited with code ${checkoutFixture.status}`);

  const reviewEditFixture = spawnSync('php', ['artisan', 'db:seed', '--class=E2EReviewEditSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (reviewEditFixture.error) fail('resetDatabase', `could not seed review edit fixture: ${reviewEditFixture.error.message}`);
  if (reviewEditFixture.status !== 0) fail('resetDatabase', `review edit E2E seeder exited with code ${reviewEditFixture.status}`);

  // PROTOTYPE ONLY (#252): customer1's saved scene generations for «توليداتي السابقة».
  if (process.env.PROTOTYPE_252_SEED === '1') {
    const prototypeFixture = spawnSync('php', ['artisan', 'db:seed', '--class=Prototype252Seeder', '--force', '--no-interaction'], {
      cwd: backendDir,
      env,
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    if (prototypeFixture.error) fail('resetDatabase', `could not seed the #252 prototype data: ${prototypeFixture.error.message}`);
    if (prototypeFixture.status !== 0) fail('resetDatabase', `#252 prototype seeder exited with code ${prototypeFixture.status}`);
  }

  const customerReviewFixture = spawnSync('php', ['artisan', 'db:seed', '--class=E2ECustomerReviewSeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (customerReviewFixture.error) fail('resetDatabase', `could not seed customer review fixture: ${customerReviewFixture.error.message}`);
  if (customerReviewFixture.status !== 0) fail('resetDatabase', `customer review E2E seeder exited with code ${customerReviewFixture.status}`);

  const productGalleryFixtures = spawnSync('php', ['artisan', 'db:seed', '--class=E2EProductGallerySeeder', '--force', '--no-interaction'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (productGalleryFixtures.error) fail('resetDatabase', `could not seed product gallery E2E fixtures: ${productGalleryFixtures.error.message}`);
  if (productGalleryFixtures.status !== 0) fail('resetDatabase', `product gallery E2E seeder exited with code ${productGalleryFixtures.status}`);
}

// Delivers the seeded gallery outbox to the visual-search stand-in through the
// real sync command, so searches resolve to seeded product images. Async: the
// stand-in answers from this process's event loop, which spawnSync would block.
async function indexGalleryImages(env) {
  const status = await new Promise((resolve) => {
    const sync = spawn('php', ['artisan', 'product-images:sync-visual-search', '--limit=1000'], {
      cwd: backendDir,
      env,
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    sync.on('error', (error) => fail('indexGalleryImages', `could not run php: ${error.message}`));
    sync.on('exit', (code) => resolve(code));
  });
  if (status !== 0) fail('indexGalleryImages', `"php artisan product-images:sync-visual-search" exited with code ${status}`);
  console.log(`[e2e-stack] visual-search stand-in indexed ${visualSearch.indexedCount()} gallery image(s)`);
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

async function waitForPort(host, port) {
  const deadline = Date.now() + BACKEND_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const ok = await new Promise((resolve) => {
      const socket = net.connect({ host, port });
      socket.once('connect', () => { socket.destroy(); resolve(true); });
      socket.once('error', () => { socket.destroy(); resolve(false); });
    });
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  fail('waitForPort', `reverb did not listen on ${host}:${port} within ${BACKEND_READY_TIMEOUT_MS} ms`);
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
