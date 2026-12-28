// frontend/e2e-stack.mjs is the part the three apps' E2E stacks share. Their own
// tests start whole stacks; this one needs neither a browser nor an app's packages,
// so the dev-tools job runs it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { makeFixture } from './fixture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const stackModule = pathToFileURL(path.join(root, 'frontend/e2e-stack.mjs')).href;
const stackFiles = Object.fromEntries(['frontend/e2e-database.mjs', 'frontend/e2e-stack.mjs', 'tools/dev/env-file.mjs', 'tools/dev/layout.mjs', 'tools/dev/php-server.mjs', 'tools/dev/scene-themes.mjs']
  .map((file) => [file, readFileSync(path.join(root, file))]));

test('the backend starts with Jev disabled even if the caller supplies a key', (t) => {
  const { root: dir } = makeFixture({
    ...stackFiles,
    'backend/vendor/autoload.php': '',
    'backend/artisan': '<?php exit(getenv("TYPESAFE_API_KEY") === "" ? 0 : 1);',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const result = spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import { createE2EStack } from './frontend/e2e-stack.mjs';
     const stack = await createE2EStack({ databaseName: 'unused.sqlite' });
     await stack.startBackend({
       env: { TYPESAFE_API_KEY: 'test-override' },
       afterSeed: (env) => process.exit(env.TYPESAFE_API_KEY === '' ? 0 : 1),
     });`,
  ], {
    cwd: dir,
    env: { ...process.env, PORT: '5999', E2E_DATABASE_PATH: path.join(dir, 'test.sqlite'), TYPESAFE_API_KEY: 'test-inherited' },
    encoding: 'utf8',
    timeout: 30_000,
  });

  assert.equal(result.status, 0, result.stderr);
});

test('the backend of a stack answers one request at a time, whatever the shell says', (t) => {
  const { root: dir } = makeFixture({
    ...stackFiles,
    'backend/vendor/autoload.php': '',
    'backend/artisan': '<?php exit(0);',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { createE2EStack } from './frontend/e2e-stack.mjs';
    const stack = await createE2EStack({ databaseName: 'unused.sqlite' });
    await stack.startBackend({ afterSeed(env) { console.log('workers: ' + env.PHP_CLI_SERVER_WORKERS); process.exit(0); } });`], {
    cwd: dir,
    env: { ...process.env, PORT: '5999', E2E_DATABASE_PATH: path.join(dir, 'test.sqlite'), PHP_CLI_SERVER_WORKERS: '6' },
    encoding: 'utf8',
    timeout: 30_000,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^workers: 1$/m);
});

test('a stack refuses to replace an explicit test database before it starts anything', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'e2e-stack-refusal-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const database = path.join(dir, `existing-${randomUUID()}.sqlite`);
  writeFileSync(database, 'another run still owns this database');

  const result = spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import { createE2EStack } from ${JSON.stringify(stackModule)};
     await createE2EStack({ databaseName: 'unused.sqlite' });
     console.log('stack created');`,
  ], {
    env: { ...process.env, PORT: '5999', E2E_DATABASE_PATH: database },
    encoding: 'utf8',
    timeout: 30_000,
  });

  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /refusing to replace existing test database/);
  assert.doesNotMatch(result.stdout, /stack created/);
  assert.equal(readFileSync(database, 'utf8'), 'another run still owns this database');
  assert.equal(existsSync(`${database}.cache`), false, 'the refused run must not create its cache folder');
});
