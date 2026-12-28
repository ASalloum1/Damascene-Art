import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkUploadLimits, startBackendServer } from '../php-server.mjs';
import { makeFixture, scratchStorage } from './fixture.mjs';

const MiB = 1024 * 1024;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function lowLimitIniDir() {
  const dir = mkdtempSync(path.join(tmpdir(), 'damascene-low-ini-'));
  writeFileSync(path.join(dir, 'uploads.ini'), 'upload_max_filesize = 2M\npost_max_size = 8M\n');
  return dir;
}

async function freePort() {
  const server = net.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test('the backend upload ini accepts what the validation rules accept', () => {
  const result = checkUploadLimits(process.env);
  assert.deepEqual(result.problems, []);
  assert.equal(result.ok, true);
  // 10 MB customer photos; six 5 MB product images in one request.
  assert.ok(result.limits.upload_max_filesize.bytes >= 10 * MiB);
  assert.ok(result.limits.post_max_size.bytes > 30 * MiB);
});

test('lower PHP limits are refused with the setting, its value and the requirement', () => {
  const result = checkUploadLimits(process.env, { iniDir: lowLimitIniDir() });
  assert.equal(result.ok, false);
  const text = result.problems.join('\n');
  assert.match(text, /upload_max_filesize is 2M/);
  assert.match(text, /post_max_size is 8M/);
  assert.match(text, /10M/);
});

test('the backend server refuses to start with lower limits', () => {
  assert.throws(
    () => startBackendServer({ port: 1, env: process.env, iniDir: lowLimitIniDir() }),
    /upload_max_filesize is 2M/,
  );
});

// What `npm run dev` runs, with a stand-in for artisan that says how many workers it was asked for.
function workersOfServeBackend(t, { dotEnv, shell } = {}) {
  const { root: dir } = makeFixture({
    ...Object.fromEntries(['backend/php/uploads.ini', 'tools/dev/env-file.mjs', 'tools/dev/layout.mjs', 'tools/dev/php-server.mjs', 'tools/dev/serve-backend.mjs']
      .map((file) => [file, readFileSync(path.join(root, file))])),
    'backend/artisan': '<?php if ($argv[1] === "serve") echo getenv("PHP_CLI_SERVER_WORKERS");',
    'backend/.env': dotEnv,
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { PHP_CLI_SERVER_WORKERS: _, ...env } = process.env;
  const result = spawnSync(process.execPath, [path.join(dir, 'tools/dev/serve-backend.mjs')], {
    env: shell === undefined ? env : { ...env, PHP_CLI_SERVER_WORKERS: shell },
    encoding: 'utf8',
    timeout: 30_000,
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test('the server gets four workers, unless backend/.env or the shell names another number', (t) => {
  assert.equal(workersOfServeBackend(t), '4');
  assert.equal(workersOfServeBackend(t, { dotEnv: 'APP_NAME=Shop\n# PHP_CLI_SERVER_WORKERS=9\n' }), '4');
  assert.equal(workersOfServeBackend(t, { dotEnv: 'PHP_CLI_SERVER_WORKERS=1\n' }), '1');
  assert.equal(workersOfServeBackend(t, { dotEnv: 'PHP_CLI_SERVER_WORKERS=1\n', shell: '2' }), '2');
});

test('the started backend server itself runs with the upload limits', { timeout: 60_000 }, async (t) => {
  const port = await freePort();
  const server = startBackendServer({
    port,
    env: {
      ...process.env,
      APP_ENV: 'local',
      APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
      DB_CONNECTION: 'sqlite',
      DB_DATABASE: ':memory:',
      LOG_CHANNEL: 'stderr',
      // Requests to PHP's built-in server do not see LARAVEL_STORAGE_PATH, but env() reads
      // this one, so the view /up compiles stays out of the checkout.
      VIEW_COMPILED_PATH: path.join(scratchStorage(), 'framework/views'),
    },
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  t.after(() => server.kill('SIGTERM'));

  const url = `http://127.0.0.1:${port}/up`;
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      if ((await fetch(url)).ok) break;
    } catch {
      // Not listening yet.
    }
    assert.ok(Date.now() < deadline, 'backend did not answer /up');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  // Laravel answers 413 when the body is above the server's post_max_size (PHP's default is 8M).
  // Past that check, POST /up is simply the wrong method.
  const response = await fetch(url, { method: 'POST', body: Buffer.alloc(12 * MiB, 'a') });
  assert.notEqual(response.status, 413, 'the server ran with the default post_max_size');
  assert.equal(response.status, 405);
});
