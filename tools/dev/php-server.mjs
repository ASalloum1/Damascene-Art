// The one place that starts Laravel's development server (`php artisan serve`).
// The dev launcher (tools/dev/cli.mjs), `composer dev` (tools/dev/serve-backend.mjs)
// and the frontend E2E stacks (frontend/e2e-stack.mjs) all start it through startBackendServer, so the
// server always runs with backend/php/uploads.ini and refuses to start below the
// upload limits the validation rules accept. tests/artisan-serve-sites.test.mjs fails
// when another file in the repository starts the server itself.
import { spawn, spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import path from 'node:path';
import { readEnvFile } from './env-file.mjs';
import { createLayout } from './layout.mjs';

export const BACKEND_DIR = createLayout().backend.dir;
export const UPLOADS_INI_DIR = path.join(BACKEND_DIR, 'php');

const MiB = 1024 * 1024;

// What the validation rules accept: 10 MB customer photos (max:10240, the largest single
// file) and 5 MB product images (max:5120). A product request carries at most five of them
// (ProductImageGalleryService::MAX_IMAGES); the request budget is the six that issue #200
// sets, so form fields and multipart framing fit on top.
export const UPLOAD_REQUIREMENTS = {
  upload_max_filesize: { bytes: 10 * MiB, label: '10M', reason: '10 MB customer photos' },
  post_max_size: { bytes: 31 * MiB, label: '31M', reason: 'a product request of 5 MB images' },
};

// `php -d` flags do not reach the PHP process that `artisan serve` spawns, but the
// environment does. A leading separator keeps PHP's own scan directory (extensions);
// adding ours last lets uploads.ini override it.
export function phpEnv(env = process.env, { iniDir = UPLOADS_INI_DIR } = {}) {
  return { ...env, PHP_INI_SCAN_DIR: `${env.PHP_INI_SCAN_DIR ?? ''}${path.delimiter}${iniDir}` };
}

// Reads the effective limits from PHP itself, with the configuration the server gets.
export function readUploadLimits(env = process.env, { iniDir = UPLOADS_INI_DIR } = {}) {
  const script = 'echo json_encode(array_map(fn ($name) => [ini_get($name), ini_parse_quantity(ini_get($name))], '
    + "['upload_max_filesize' => 'upload_max_filesize', 'post_max_size' => 'post_max_size']));";
  const result = spawnSync('php', ['-r', script], { cwd: BACKEND_DIR, env: phpEnv(env, { iniDir }), encoding: 'utf8' });
  if (result.error) throw new Error(`readUploadLimits: could not run php: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`readUploadLimits: php exited with code ${result.status}: ${result.stderr.trim()}`);
  const values = JSON.parse(result.stdout);
  return Object.fromEntries(Object.entries(values).map(([name, [value, bytes]]) => [name, { value, bytes }]));
}

export function checkUploadLimits(env = process.env, { iniDir = UPLOADS_INI_DIR } = {}) {
  const limits = readUploadLimits(env, { iniDir });
  const problems = [];
  for (const [name, required] of Object.entries(UPLOAD_REQUIREMENTS)) {
    const { value, bytes } = limits[name];
    // post_max_size = 0 disables PHP's request size limit.
    if (name === 'post_max_size' && bytes === 0) continue;
    if (bytes < required.bytes) {
      problems.push(`PHP ${name} is ${value}; the app needs at least ${required.label} for ${required.reason}`);
    }
  }
  return { ok: problems.length === 0, problems, limits };
}

function assertUploadLimits(env = process.env, { iniDir = UPLOADS_INI_DIR } = {}) {
  const { ok, problems } = checkUploadLimits(env, { iniDir });
  if (!ok) {
    throw new Error(`assertUploadLimits: ${problems.join('; ')}. Check ${path.join(iniDir, 'uploads.ini')}.`);
  }
}

// public/storage serves uploaded images: Laravel's `storage:link` creates it once, and an
// existing link (or folder) is left as it is.
export function linkPublicStorage(env = process.env) {
  try {
    lstatSync(path.join(BACKEND_DIR, 'public', 'storage'));
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const result = spawnSync('php', ['artisan', 'storage:link', '--no-interaction'], { cwd: BACKEND_DIR, env, encoding: 'utf8' });
  if (result.error) throw new Error(`linkPublicStorage: could not run php: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`linkPublicStorage: "php artisan storage:link" exited with code ${result.status}: ${`${result.stdout}\n${result.stderr}`.trim().split('\n').at(-1)}`);
  }
}

// PHP's development server answers one request at a time unless it is told otherwise, and every
// page waits while the assistant writes or a photo is searched. PHP_CLI_SERVER_WORKERS sets another
// number, in the shell or in backend/.env (the shell wins, as in Laravel); 1 is PHP's own behaviour.
export const SERVER_WORKERS = 4;

function workersEnv(env) {
  const name = 'PHP_CLI_SERVER_WORKERS';
  const chosen = env[name] || readEnvFile(path.join(BACKEND_DIR, '.env')).values.get(name);
  return { [name]: chosen || String(SERVER_WORKERS) };
}

// Starts `php artisan serve` on host:port. `--no-reload` matters: without it, and with a
// backend/.env present, artisan serve drops environment variables it does not know from the
// server process, which can include PHP_INI_SCAN_DIR, and starts a single worker. Restart the
// server after editing .env.
export function startBackendServer({ host = '127.0.0.1', port, env = process.env, stdio = 'inherit', iniDir = UPLOADS_INI_DIR }) {
  assertUploadLimits(env, { iniDir });
  return spawn('php', ['artisan', 'serve', `--host=${host}`, `--port=${port}`, '--no-reload'], {
    cwd: BACKEND_DIR,
    env: { ...phpEnv(env, { iniDir }), ...workersEnv(env) },
    stdio,
  });
}
