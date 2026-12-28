// The real-size upload helper writes photos of up to 10 MB under the system
// temporary folder. Each E2E worker process used to leave its folder behind,
// and hundreds of them filled the /tmp tmpfs for every session on the machine.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from './support/realSizePhoto.mjs';

const frontend = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SOURCE = path.join(frontend, 'Admin-panel/tests/fixtures/gallery-landscape.png');

test('a real-size photo has exactly the requested size and starts with the image bytes', () => {
  const bytes = laravelMaxBytes(10240);
  const file = realSizePhoto(SOURCE, 'exact-size.png', bytes);
  try {
    assert.equal(statSync(file).size, bytes);
    const image = readFileSync(SOURCE);
    assert.deepEqual(readFileSync(file).subarray(0, image.length), image);
  } finally {
    removeRealSizePhotos();
  }
});

test('removing the real-size photos deletes their folder, and later photos get a new one', () => {
  const first = realSizePhoto(SOURCE, 'first.png', 64 * 1024);
  const second = realSizePhoto(SOURCE, 'second.png', 64 * 1024);
  assert.equal(path.dirname(first), path.dirname(second));

  removeRealSizePhotos();
  assert.equal(existsSync(path.dirname(first)), false);

  const third = realSizePhoto(SOURCE, 'third.png', 64 * 1024);
  assert.equal(existsSync(third), true);
  removeRealSizePhotos();
  assert.equal(existsSync(path.dirname(third)), false);

  removeRealSizePhotos();
});

// Each worker process keeps one folder until something removes it, so every
// test file that makes real-size photos removes them after each test.
test('every E2E file that makes real-size photos removes them after each test', () => {
  const callers = ['customer-guest', 'Admin-panel', 'store-manager-dashboard']
    .flatMap((app) => ['tests', 'tests-live', 'journeys'].map((folder) => path.join(frontend, app, folder)))
    .filter((folder) => existsSync(folder))
    .flatMap((folder) => readdirSync(folder, { recursive: true }).map((name) => path.join(folder, String(name))))
    .filter((file) => /\.e2e\.ts$/.test(file) && /\brealSizePhoto\(/.test(readFileSync(file, 'utf8')));

  assert.ok(callers.length > 0, 'no E2E file makes real-size photos');
  const missing = callers.filter((file) => !/\bafterEach\(\s*removeRealSizePhotos\s*\)/.test(readFileSync(file, 'utf8')));
  assert.deepEqual(missing.map((file) => path.relative(frontend, file)), []);
});
