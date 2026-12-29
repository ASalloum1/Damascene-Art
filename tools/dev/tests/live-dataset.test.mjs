import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { datasetEnv, restoreImages, syncVisualSearch } from '../live/dataset.mjs';
import { makeFixture } from './fixture.mjs';

function folder(name) {
  return mkdtempSync(path.join(tmpdir(), `live-dataset-${name}-`));
}

function put(root, relative, text) {
  mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  writeFileSync(path.join(root, relative), text);
}

test('a live round never sends email, whatever the machine selects', () => {
  const env = datasetEnv({ database: '/x.sqlite', index: '/index' }, { MAIL_MAILER: 'gmail', APP_CONFIG_CACHE: '/machine/config.php' });
  assert.equal(env.MAIL_MAILER, 'log');
  assert.equal(env.APP_CONFIG_CACHE, '/dev/null/config.php'); // No file can exist there.
});

test('a round copies only the dataset photos missing from storage and never replaces or deletes a file', () => {
  const master = folder('master');
  const storage = folder('storage');
  put(master, 'product-images/9/a.jpg', 'master a');
  put(master, 'product-images/10/b.jpg', 'master b');
  put(storage, 'product-images/10/b.jpg', 'storage b, edited by someone');
  put(storage, 'product-images/1/seed.jpg', 'a dev photo the dataset does not name');

  const result = restoreImages({ master, storage, paths: ['product-images/9/a.jpg', 'product-images/10/b.jpg'] });

  assert.deepEqual(result, { restored: ['product-images/9/a.jpg'], present: ['product-images/10/b.jpg'], missing: [] });
  assert.equal(readFileSync(path.join(storage, 'product-images/9/a.jpg'), 'utf8'), 'master a');
  assert.equal(readFileSync(path.join(storage, 'product-images/10/b.jpg'), 'utf8'), 'storage b, edited by someone');
  assert.equal(readFileSync(path.join(storage, 'product-images/1/seed.jpg'), 'utf8'), 'a dev photo the dataset does not name');
});

test('a photo in neither storage nor the master copy is reported missing, so the dataset gets rebuilt', () => {
  const master = folder('master');
  const storage = folder('storage');

  const result = restoreImages({ master, storage, paths: ['product-images/11/gone.jpg'] });

  assert.deepEqual(result, { restored: [], present: [], missing: ['product-images/11/gone.jpg'] });
});

test('a dataset path that climbs out of storage is refused', () => {
  // Both folders sit in one temporary folder, so the file outside them stays inside it.
  const root = folder('escape');
  const master = path.join(root, 'master');
  const storage = path.join(root, 'storage');
  mkdirSync(storage);
  put(master, '../escape.jpg', 'outside');

  assert.throws(
    () => restoreImages({ master, storage, paths: ['../escape.jpg'] }),
    /restoreImages: \.\.\/escape\.jpg is not a path inside storage/,
  );
});

test('an occupied sync lease needs another inventory check even with an empty outbox', async () => {
  const { root, layout } = makeFixture({ 'backend/artisan': '' });
  const log = path.join(root, 'runs.txt');
  mkdirSync(path.join(root, 'bin'));
  writeFileSync(path.join(root, 'bin/php'), `#!/bin/sh
if [ "$1" = artisan ]; then
  echo "$*" >> "${log}"
  [ "$(grep -c . "${log}")" -gt 1 ] || exit 75
  exit 0
fi
echo '{"productImages":1,"pendingChanges":0}'
`);
  chmodSync(path.join(root, 'bin/php'), 0o755);
  const env = { ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH}` };
  await syncVisualSearch(layout, env, { out: () => {} });
  assert.equal(readFileSync(log, 'utf8').match(/--require-complete/g)?.length, 2);
});

test('the photo search is filled though nothing waits in the dataset, because its index can lack photos', async () => {
  const { root, layout } = makeFixture({ 'backend/artisan': '' });
  const log = path.join(root, 'runs.txt');
  writeFileSync(log, '');
  // A php that writes down each run. The gallery has a photo waiting until the second run.
  mkdirSync(path.join(root, 'bin'));
  writeFileSync(path.join(root, 'bin/php'), `#!/bin/sh
if [ "$1" = artisan ]; then echo "$2" >> "${log}"; exit 0; fi
[ "$(grep -c . "${log}")" -lt 2 ] && echo '{"productImages":3,"pendingChanges":1}' || echo '{"productImages":3,"pendingChanges":0}'
`);
  chmodSync(path.join(root, 'bin/php'), 0o755);

  const gallery = await syncVisualSearch(layout, { ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH}` }, { out: () => {} });

  assert.deepEqual(gallery, { productImages: 3, pendingChanges: 0 });
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), Array(2).fill('product-images:sync-visual-search'));
  writeFileSync(log, 'one\ntwo\n');
  await syncVisualSearch(layout, { ...process.env, PATH: `${path.join(root, 'bin')}:${process.env.PATH}` }, { out: () => {} });
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 3, 'the command runs once even when nothing waits');
});
