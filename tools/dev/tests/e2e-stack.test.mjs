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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const stackModule = pathToFileURL(path.join(root, 'frontend/e2e-stack.mjs')).href;

test('a stack refuses to replace an explicit test database before it starts anything', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'e2e-stack-refusal-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const database = path.join(dir, `existing-${randomUUID()}.sqlite`);
  writeFileSync(database, 'another run still owns this database');

  const result = spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import { createE2EStack } from ${JSON.stringify(stackModule)};
     await createE2EStack({ appDir: ${JSON.stringify(dir)}, databaseName: 'unused.sqlite' });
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
