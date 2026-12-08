import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { databaseStatus, prepareDatabase, readGallery } from '../database.mjs';
import { createLayout } from '../layout.mjs';
import { collector, scratchStorage } from './fixture.mjs';

// The real backend, pointed through the environment (which wins over backend/.env) at a
// throwaway SQLite file and a throwaway storage folder, so neither a developer's own
// database nor anything in the checkout is touched: compiled views, logs and seeded files
// land in the temporary folder.
const layout = createLayout();
const scratch = mkdtempSync(path.join(tmpdir(), 'damascene-dev-db-'));
const database = path.join(scratch, 'database.sqlite');
const cacheDir = `${database}.cache`;
const env = {
  ...process.env,
  APP_ENV: 'local',
  APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
  DB_CONNECTION: 'sqlite',
  DB_DATABASE: database,
  CACHE_STORE: 'file',
  CACHE_FILE_PATH: cacheDir,
  LOG_CHANNEL: 'stderr',
  LARAVEL_STORAGE_PATH: scratchStorage(),
};

const digest = () => createHash('sha256').update(readFileSync(database)).digest('hex');
const users = () => Number(execFileSync('php', ['-r', '$db = new PDO("sqlite:" . $argv[1]); echo $db->query("select count(*) from users")->fetchColumn();', database], { encoding: 'utf8' }));
const problems = (findings) => findings.filter((finding) => finding.level !== 'ok');

test('the database is created, migrated and seeded once, then left as it is', { timeout: 180_000 }, async (t) => {
  await t.test('before the first run doctor reports the missing database without creating it', () => {
    const findings = databaseStatus(layout, { env });
    assert.equal(problems(findings).length, 1);
    assert.match(findings[0].message, /not found/);
    assert.equal(existsSync(database), false);
  });

  await t.test('the first run creates and seeds it', () => {
    const out = collector();
    const result = prepareDatabase(layout, { env, out });
    assert.deepEqual(result, { created: true, seeded: true });
    assert.ok(users() > 0, 'the seeders ran');
    assert.match(out.text(), /created and seeded/);
  });

  await t.test('a second run neither seeds again nor changes any data', () => {
    const before = digest();
    const result = prepareDatabase(layout, { env, out: collector() });
    assert.deepEqual(result, { created: false, seeded: false });
    assert.equal(digest(), before);
  });

  await t.test('doctor then reports it ready', () => {
    assert.deepEqual(problems(databaseStatus(layout, { env })), []);
  });

  await t.test('the gallery counts come from the same database', () => {
    const gallery = readGallery(layout, { env });
    assert.equal(typeof gallery.productImages, 'number');
    assert.equal(typeof gallery.pendingChanges, 'number');
  });
});
