// What the three apps' E2E stacks (each app's scripts/e2e-stack.js) share: the
// checks before a run, free ports, the seeded test database and its cache folder,
// the Laravel backend and Reverb, waiting for them, and shutting everything down.
// Each app's own script keeps only its own steps: its stand-ins, its seeders, the
// customer gallery indexing and its Vite servers.
//
// The runner runs an app's script as the target's app.command, waits for the app
// URL, and stops it afterwards by signalling the whole process group.
//
//   PORT                the port the app listens on (the runner passes the free port it picked)
//   E2E_DATABASE_PATH   a fresh test database; the stack refuses to replace one that exists.
//                       Without it, backend/database/<databaseName> is recreated on every start.
//
// Only Node's own modules and tools/dev are imported: frontend/ has no node_modules,
// so each app's script imports Vite itself.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { databasePathFor, emailFolderFor } from './e2e-database.mjs';
import { BACKEND_DIR, linkPublicStorage, startBackendServer } from '../tools/dev/php-server.mjs';
import { sceneThemes } from '../tools/dev/scene-themes.mjs';

const READY_TIMEOUT_MS = 60_000;
export const REVERB_APP_KEY = 'damascene-e2e-key';
// The key every scene-generation stand-in checks and the backend sends.
export const SCENE_SERVICE_API_KEY = 'e2e-scene-key';

// Checks what a run needs, picks the backend and Reverb ports, and installs the
// shutdown: SIGINT and SIGTERM stop the stack, and so does any uncaught error, so
// a startup failure (such as a Vite port already in use) never leaves the PHP
// servers answering on their ports after the stack is gone.
export async function createE2EStack({ databaseName }) {
  const backendDir = BACKEND_DIR;
  const children = new Set();
  const cleanups = [];
  let stopping = false;

  // Synchronous and never returns: callers go on as if the check passed.
  function fail(functionName, message) {
    console.error(`[e2e-stack] ${functionName}: ${message}`);
    killChildren();
    process.exit(1);
  }

  function killChildren() {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    }
  }

  // Ends the PHP processes first, so nothing calls the stand-ins any more, then
  // closes the in-process servers together and exits.
  async function stop(code) {
    if (stopping) return;
    stopping = true;
    killChildren();
    await Promise.all(cleanups.map((cleanup) => Promise.resolve().then(cleanup).catch((error) => {
      console.error(`[e2e-stack] stop: a cleanup failed: ${error.message}`);
    })));
    process.exit(code);
  }

  const appPort = Number(process.env.PORT);
  if (!Number.isInteger(appPort) || appPort <= 0) {
    fail('createE2EStack', 'PORT must name the port for the app (e2e.config.ts passes it)');
  }
  if (!existsSync(path.join(backendDir, 'vendor', 'autoload.php'))) {
    fail('createE2EStack', `backend dependencies are missing; run "composer install" in ${backendDir}`);
  }
  const databasePath = databasePathFor(databaseName);
  const emailFolder = emailFolderFor(databasePath);
  // Checked again just before the database is replaced; this one stops the run before anything starts.
  refuseExplicitDatabase(databasePath, fail, 'createE2EStack');
  // PHP and Reverb share this file cache, so Reverb's restart polling never waits on the business database.
  const cachePath = path.resolve(`${databasePath}.cache`);
  try {
    mkdirSync(cachePath, { recursive: true });
    accessSync(cachePath, constants.W_OK);
  } catch (error) {
    fail('createE2EStack', `cannot write the cache folder ${cachePath}: ${error.message}`);
  }

  // The kernel can return a just-closed port again before its server has taken it.
  const handedOut = new Set([appPort]);
  function freePort() {
    return new Promise((resolve, reject) => {
      const server = net.createServer();
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        server.close(() => resolve(handedOut.has(port) ? freePort() : (handedOut.add(port), port)));
      });
    });
  }

  async function waitForHttp(url) {
    const deadline = Date.now() + READY_TIMEOUT_MS;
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
    console.error(`[e2e-stack] waitForHttp: ${url} did not answer within ${READY_TIMEOUT_MS} ms`);
    await stop(1);
  }

  async function waitForPort(host, port) {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const open = await new Promise((resolve) => {
        const socket = net.connect({ host, port });
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => { socket.destroy(); resolve(false); });
      });
      if (open) return;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    console.error(`[e2e-stack] waitForPort: nothing listened on ${host}:${port} within ${READY_TIMEOUT_MS} ms`);
    await stop(1);
  }

  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
  process.on('uncaughtException', (error) => {
    console.error(`[e2e-stack] uncaughtException: ${error.stack ?? error}`);
    stop(1);
  });

  const backendPort = await freePort();
  const reverbPort = await freePort();
  const backendUrl = `http://127.0.0.1:${backendPort}`;
  const reverbUrl = `http://127.0.0.1:${reverbPort}`;

  // Rebuilds the database, then starts the backend and Reverb and waits for both.
  // `env` adds this app's settings (stand-in URLs, limits) over the shared ones;
  // `afterSeed` runs between seeding and the backend start. Returns the backend's
  // environment and leaves the Vite proxy settings in process.env.
  async function startBackend({ env: appEnv = {}, seeders = [], afterSeed, prepareDatabase } = {}) {
    // Environment variables win over backend/.env (Laravel never overwrites
    // them), so a developer's own .env keeps working and is never edited.
    const env = {
      ...process.env,
      APP_ENV: 'local',
      APP_DEBUG: 'true',
      APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
      APP_URL: backendUrl,
      CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${appPort}`,
      SANCTUM_STATEFUL_DOMAINS: `127.0.0.1:${appPort}`,
      DB_CONNECTION: 'sqlite',
      DB_DATABASE: databasePath,
      CACHE_STORE: 'file',
      CACHE_FILE_PATH: cachePath,
      LOG_CHANNEL: 'stderr',
      // One request at a time, as on GitHub, whatever a developer's shell or backend/.env says.
      PHP_CLI_SERVER_WORKERS: '1',
      // Links in emails open the customer site: this app here, its own server in the staff stacks.
      STOREFRONT_URL: `http://127.0.0.1:${appPort}`,
      BROADCAST_CONNECTION: 'reverb',
      REVERB_APP_ID: 'damascene-e2e',
      REVERB_APP_KEY,
      REVERB_APP_SECRET: 'damascene-e2e-secret',
      REVERB_HOST: '127.0.0.1',
      REVERB_PORT: String(reverbPort),
      REVERB_SCHEME: 'http',
      REVERB_SERVER_HOST: '127.0.0.1',
      REVERB_SERVER_PORT: String(reverbPort),
      // No stack signs in at the real Google: the customer app brings its stand-in, the staff apps none.
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      // Nor does one call the real mosaic engine: without the key nothing is sent to it.
      MOSAIC_SERVICE_URL: '',
      MOSAIC_SERVICE_API_KEY: '',
      ...appEnv,
      // A configuration cached on this machine would win over everything here. No file can exist at this path.
      APP_CONFIG_CACHE: '/dev/null/config.php',
      TYPESAFE_API_KEY: '', // Never spend a paid Jev request in an E2E stack.
      MEILISEARCH_KEY: '', // The database answers a search, as on GitHub, and no test leaves an index in the developer's engine.
      // Never send an email either: each becomes a file that tests read (tests/support/capturedEmails.mjs).
      // Emails alone run inside the request that queued them, after its commit. A worker would
      // write to the same SQLite file and make it refuse requests under way (ADR 0054).
      MAIL_MAILER: 'capture',
      MAIL_CAPTURE_PATH: emailFolder,
      MAIL_QUEUE_CONNECTION: 'sync',
      GMAIL_ADDRESS: '',
      GMAIL_APP_PASSWORD: '',
    };

    // The shared PHP part links public/storage, loads backend/php/uploads.ini and refuses to
    // start below the limits the upload rules accept. It passes this environment on to the
    // server, so the server cannot fall back to backend/.env.
    let backend;
    try {
      linkPublicStorage(env);
      if (prepareDatabase) {
        refuseExplicitDatabase(databasePath, fail, 'startBackend');
        await prepareDatabase(databasePath);
      } else {
        resetDatabase(env, seeders);
      }
      await afterSeed?.(env);
      backend = startBackendServer({ port: backendPort, env, stdio: ['ignore', 'inherit', 'inherit'] });
    } catch (error) {
      fail('startBackend', error.message);
    }
    children.add(backend);
    backend.on('error', (error) => fail('startBackend', `could not start the backend: ${error.message}`));

    const reverb = spawn(
      'php',
      ['artisan', 'reverb:start', '--host=127.0.0.1', `--port=${reverbPort}`],
      { cwd: backendDir, env, stdio: ['ignore', 'inherit', 'inherit'] },
    );
    children.add(reverb);
    reverb.on('error', (error) => fail('startBackend', `could not start "php artisan reverb:start": ${error.message}`));

    for (const [name, child] of [['backend', backend], ['reverb', reverb]]) {
      child.on('exit', (code, signal) => {
        if (stopping) return;
        console.error(`[e2e-stack] startBackend: ${name} exited (${signal ?? `code ${code}`})`);
        stop(1);
      });
    }

    await Promise.all([waitForHttp(`${backendUrl}/up`), waitForPort('127.0.0.1', reverbPort)]);
    // The Reverb lifecycle test reads both ports from this line.
    console.log(`[e2e-stack] backend ready at ${backendUrl}, reverb ready at ${reverbUrl}`);

    // Browser API paths are relative; BACKEND_ORIGIN and REVERB_ORIGIN select the
    // server-side Vite proxy targets, and these win over the app's .env files.
    process.env.BACKEND_ORIGIN = backendUrl;
    process.env.REVERB_ORIGIN = reverbUrl;
    process.env.VITE_REVERB_APP_KEY = REVERB_APP_KEY;
    process.env.VITE_API_BASE_URL = '';
    return env;
  }

  // Deletes the test database and rebuilds it from the migrations and seeders,
  // so every run starts from the same data. Each app adds its E2E seeders, in
  // order, as class names or { seeder, env } for one with its own settings.
  function resetDatabase(env, seeders) {
    refuseExplicitDatabase(databasePath, fail, 'resetDatabase');
    rmSync(databasePath, { force: true });
    rmSync(emailFolder, { recursive: true, force: true });
    writeFileSync(databasePath, '');
    runArtisan(env, ['migrate:fresh', '--seed']);
    for (const entry of seeders) {
      const { seeder, env: seederEnv = {} } = typeof entry === 'string' ? { seeder: entry } : entry;
      runArtisan({ ...env, ...seederEnv }, ['db:seed', `--class=${seeder}`]);
    }
  }

  function runArtisan(env, args) {
    const command = `php artisan ${args.join(' ')}`;
    const result = spawnSync('php', ['artisan', ...args, '--force', '--no-interaction'], {
      cwd: backendDir,
      env,
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    if (result.error) fail('resetDatabase', `could not run "${command}": ${result.error.message}`);
    if (result.status !== 0) fail('resetDatabase', `"${command}" exited with code ${result.status}`);
  }

  return {
    appPort,
    backendDir,
    backendUrl,
    reverbUrl,
    fail,
    freePort,
    waitForHttp,
    startBackend,
    stop,
    // Runs `cleanup` when the stack stops, after the PHP processes end.
    onStop(cleanup) {
      cleanups.push(cleanup);
    },
    // Sends SIGTERM to `child` when the stack stops or fails.
    killOnStop(child) {
      children.add(child);
    },
  };
}

// Vite starts dependency scans before binding the port. Closing its plugins
// mid-scan can crash Rolldown, even when listen() failed with a busy port.
export async function listenVite(stack, server) {
  stack.onStop(async () => {
    await Promise.allSettled(Object.values(server.environments).map((env) => env.depsOptimizer?.scanProcessing));
    await server.close();
  });
  await server.listen();
}

// Both staff stacks need a working storefront for the login page's return link.
// Reserve its origin before Laravel starts, then serve it through the same backend.
export async function prepareStaffStorefront(stack, { standalone }) {
  const root = path.resolve(import.meta.dirname, 'customer-guest');
  if (!existsSync(path.join(root, 'node_modules', 'vite'))) {
    stack.fail('prepareStaffStorefront', `run "npm ci" in ${root} for the staff login links`);
  }
  const port = await stack.freePort();
  const url = `http://127.0.0.1:${port}`;
  if (standalone) process.env.VITE_STANDALONE_CUSTOMER_PORT = String(port);
  return {
    url,
    env: {
      CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${stack.appPort},${url}`,
      SANCTUM_STATEFUL_DOMAINS: `127.0.0.1:${stack.appPort},127.0.0.1:${port}`,
      STOREFRONT_URL: url,
    },
    async start(createServer) {
      const customer = await createServer({
        root,
        server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
      });
      await listenVite(stack, customer);
      console.log(`[e2e-stack] customer site ready at ${url}`);
    },
  };
}

// The staff scene-generation stand-in the Admin and store-manager stacks share, so
// «مشهد تسويقي» runs through the real backend draft and save routes. It serves the
// service's own themes by their own names (themes.py), so tests choose them as staff
// see them, and answers every marketing scene with `image`. Returns the backend
// settings that point at it.
export async function startStaffSceneStandIn(stack, { image }) {
  const port = await stack.freePort();
  const url = `http://127.0.0.1:${port}`;
  const imageBase64 = readFileSync(image).toString('base64');
  let themes;
  try {
    themes = sceneThemes();
  } catch (error) {
    stack.fail('startStaffSceneStandIn', error.message);
  }
  const server = createHttpServer(async (request, response) => {
    const requestUrl = new URL(request.url, url);
    response.setHeader('content-type', 'application/json');
    if (request.headers['x-api-key'] !== SCENE_SERVICE_API_KEY) {
      response.writeHead(403).end(JSON.stringify({ error: 'invalid test key' }));
      return;
    }
    if (request.method === 'GET' && requestUrl.pathname === '/themes') {
      response.writeHead(200).end(JSON.stringify({ themes }));
      return;
    }
    if (request.method === 'POST' && requestUrl.pathname === '/marketing') {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const multipartBody = Buffer.concat(chunks).toString('latin1');
      if (!multipartBody.includes('name="image"') || !multipartBody.includes('name="theme_id"')) {
        response.writeHead(422).end(JSON.stringify({ error: 'expected image and theme' }));
        return;
      }
      response.writeHead(200).end(JSON.stringify({ image_base64: imageBase64 }));
      return;
    }
    response.writeHead(404).end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  stack.onStop(() => new Promise((resolve) => (server.listening ? server.close(resolve) : resolve())));
  return {
    SCENE_SERVICE_URL: url,
    SCENE_SERVICE_API_KEY,
    // The suites generate several scenes a minute; keep the staff scene limiter out of their way.
    SCENE_STAFF_PER_MINUTE: '120',
    SCENE_STAFF_PER_DAY: '1000',
  };
}

function refuseExplicitDatabase(databasePath, fail, caller) {
  if (process.env.E2E_DATABASE_PATH && existsSync(databasePath)) {
    fail(caller, `refusing to replace existing test database ${databasePath}`);
  }
}
