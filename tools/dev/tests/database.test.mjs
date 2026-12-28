import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { databaseStatus, fillPhotoSearch, prepareDatabase, readGallery, tidyRestorations } from '../database.mjs';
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
    assert.equal(gallery.imageIds.length, gallery.productImages);
    assert.equal(typeof gallery.pendingChanges, 'number');
  });

  await t.test('private pictures that a crash left behind are deleted', () => {
    const folders = ['restorations', 'restoration-requests'].map((directory) => path.join(env.LARAVEL_STORAGE_PATH, 'app/private', directory, 'left-behind'));
    const twoHoursAgo = Date.now() / 1000 - 2 * 60 * 60;
    for (const folder of folders) {
      mkdirSync(folder, { recursive: true });
      writeFileSync(path.join(folder, 'photo.jpg'), 'x');
      utimesSync(folder, twoHoursAgo, twoHoursAgo);
    }
    assert.deepEqual(problems(tidyRestorations(layout, { env })), []);
    assert.deepEqual(folders.map((folder) => existsSync(folder)), [false, false]);
  });

  await t.test('the photo search gets the photos that its index lacks, and a service that is down is a warning', async () => {
    mkdirSync(path.join(env.LARAVEL_STORAGE_PATH, 'app/public/product-images'), { recursive: true });
    writeFileSync(path.join(env.LARAVEL_STORAGE_PATH, 'app/public/product-images/a.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPY0mODFTEMLQkAPPNfATOleX8AAAAASUVORK5CYII=', 'base64'));
    // The index had this photo once: nothing waits in the outbox.
    execFileSync('php', ['-r', '$db = new PDO("sqlite:" . $argv[1]); $db->exec("delete from product_image_visual_search_outbox"); $db->exec("insert into product_images (product_id, image_path, source, is_primary, sort_order) select min(id), \'product-images/a.png\', \'uploaded\', 1, 0 from products");', database]);
    const query = '$db = new PDO("sqlite:" . $argv[1]); echo json_encode($db->query("select id from product_images order by id")->fetchAll(PDO::FETCH_COLUMN));';
    assert.deepEqual(readGallery(layout, { env }).imageIds, JSON.parse(execFileSync('php', ['-r', query, database])));
    const added = [];
    const service = createServer((request, response) => {
      if (request.method === 'POST') added.push(request.url);
      response.setHeader('content-type', 'application/json');
      request.resume().on('end', () => response.end(JSON.stringify({ items: [] })));
    });
    await new Promise((resolve) => service.listen(0, '127.0.0.1', resolve));
    const withService = { ...env, VISUAL_SEARCH_SERVICE_URL: `http://127.0.0.1:${service.address().port}`, VISUAL_SEARCH_API_KEY: 'test' };
    try {
      assert.deepEqual(problems(await fillPhotoSearch(layout, { env: withService })), []);
      assert.deepEqual(added, Array(readGallery(layout, { env }).productImages).fill('/api/v1/index/add'));
      assert.ok(added.length > 0);
    } finally {
      await new Promise((resolve) => service.close(resolve));
    }

    // Nothing waits, but the service cannot tell us whether the index still has the photo.
    assert.equal(readGallery(layout, { env }).pendingChanges, 0);
    assert.equal((await fillPhotoSearch(layout, { env: withService }))[0].level, 'warn');

    execFileSync('php', ['-r', '$db = new PDO("sqlite:" . $argv[1]); $db->exec("insert into product_image_visual_search_outbox (product_image_id, revision, action) select max(id), 5, \'upsert\' from product_images");', database]);
    for (const broken of [withService, { ...env, PATH: scratch }]) {
      const findings = await fillPhotoSearch(layout, { env: broken });
      assert.deepEqual(findings.map((finding) => finding.level), ['warn']);
      assert.match(findings[0].fix, /php artisan product-images:sync-visual-search/);
    }
  });

  await t.test('pictures that cannot be tidied are a warning with the command to run, never a stop', () => {
    const noTables = path.join(scratch, 'empty.sqlite');
    writeFileSync(noTables, '');
    for (const broken of [{ ...env, DB_DATABASE: noTables }, { ...env, PATH: scratch }]) {
      const findings = tidyRestorations(layout, { env: broken });
      assert.deepEqual(findings.map((finding) => finding.level), ['warn']);
      assert.match(findings[0].fix, /php artisan restorations:tidy/);
    }
  });
});
