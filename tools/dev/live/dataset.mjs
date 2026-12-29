// The live AI round's dataset (#146): the owner's photos imported once into a base database and
// visual-search index outside the repository, then copied fresh for every round. The development
// database (backend/database/database.sqlite) is never touched.
//
//   <live dir>/base/database.sqlite   seeded demo data plus the owner's products, galleries indexed
//   <live dir>/base/faiss_index/      the visual-search index that matches it
//   <live dir>/base/images/           a master copy of every gallery file the database names
//   <live dir>/base/base.json         how and from what the base was built
//   <live dir>/rounds/<stamp>/        one round: its database, index, logs and report
//
// Gallery files must live in backend/storage/app/public, which php artisan serve publishes at
// /storage. A round copies back the ones missing there and never replaces or deletes a file.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { artisan, lastLines, prepareDatabase, readGallery } from '../database.mjs';
import { probe } from '../health.mjs';
import { buildParts } from '../parts.mjs';
import { isTreeRunning, signalTree, terminate } from '../process-tree.mjs';
import { sleep } from '../wait.mjs';
import { HELD_OUT_PHOTOS } from './inputs.mjs';

export function liveLayout(env = process.env) {
  const root = env.DAMASCENE_LIVE_DIR || path.join(homedir(), '.local/share/damascene-art/live-146');
  const base = path.join(root, 'base');
  return {
    root,
    photos: env.DAMASCENE_OWNER_PHOTOS || path.join(homedir(), 'Downloads/Damascene Art/website catigorie'),
    sceneInputs: env.DAMASCENE_SCENE_INPUTS || path.join(homedir(), '.local/share/damascene-art/scene-inputs'),
    base: {
      dir: base,
      database: path.join(base, 'database.sqlite'),
      index: path.join(base, 'faiss_index'),
      images: path.join(base, 'images'),
      manifest: path.join(base, 'base.json'),
    },
    roundsDir: path.join(root, 'rounds'),
  };
}

// The environment that points Laravel and the visual-search service at one dataset copy. A live
// round is a test, so it sends no email even where backend/.env selects Gmail. A configuration
// cached on this machine would win over all of it, so its path is one where no file can exist.
export function datasetEnv({ database, index }, env = process.env) {
  return {
    ...env,
    APP_CONFIG_CACHE: '/dev/null/config.php',
    MAIL_MAILER: 'log',
    DB_DATABASE: database,
    FAISS_INDEX_PATH: path.join(index, 'products.faiss'),
  };
}

function insideStorage(storage, relative) {
  const target = path.resolve(storage, relative);
  if (!target.startsWith(path.resolve(storage) + path.sep)) {
    throw new Error(`restoreImages: ${relative} is not a path inside storage`);
  }
  return target;
}

// Copies each dataset photo that storage lacks from the master copy. A file already in storage
// stays as it is; a photo in neither place is `missing`.
export function restoreImages({ master, storage, paths }) {
  const result = { restored: [], present: [], missing: [] };
  for (const relative of paths) {
    const target = insideStorage(storage, relative);
    if (existsSync(target)) {
      result.present.push(relative);
      continue;
    }
    const source = path.join(master, relative);
    if (!existsSync(source)) {
      result.missing.push(relative);
      continue;
    }
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(source, target);
    result.restored.push(relative);
  }
  return result;
}

// Every gallery file the dataset database names, relative to the public disk.
export function galleryPaths(database) {
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    return db.prepare('SELECT image_path FROM product_images ORDER BY id').all().map((row) => row.image_path);
  } finally {
    db.close();
  }
}

// An artisan command of the round, shown as it runs and fatal when it fails.
function runArtisan(caller, layout, env, args, { out, retryOnBusy = false }) {
  out(`  php artisan ${args.join(' ')}`);
  const result = artisan(caller, layout, env, args);
  // The sync command asks for another run after a partial batch or a busy lease.
  if (retryOnBusy && result.status === 75) return null;
  if (result.status !== 0) {
    throw new Error(`${caller}: "php artisan ${args[0]}" exited with code ${result.status}:\n${lastLines(result)}`);
  }
  return result.stdout;
}

// Starts only the visual-search service, on its usual port, against the dataset's index.
// The visual-search process buildBase starts for indexing. It runs in its own process group,
// which Ctrl+C in the terminal does not reach, so the round stops it on a signal.
let indexing = null;

export async function stopIndexing() {
  const child = indexing;
  indexing = null;
  if (child) await terminate([child], { signal: signalTree, isRunning: isTreeRunning, killAfterMs: 15_000, giveUpAfterMs: 20_000 });
}

async function startVisualSearch(layout, env, { out }) {
  const part = buildParts(layout).find((candidate) => candidate.name === 'visual-search');
  const already = await probe(part.url, { timeoutMs: 2000 });
  if (already.up || already.status) {
    throw new Error(`buildBase: something already answers ${part.url}; stop npm run dev (npm run stop) and run the round again`);
  }
  out(`  starting visual-search on port ${part.port} for indexing`);
  const child = spawn(part.cmd, part.args, { cwd: part.cwd, env: { ...env, ...part.env }, stdio: 'ignore', detached: true });
  indexing = child;
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    if ((await probe(part.url, { timeoutMs: 2000 })).up) return child;
    if (child.exitCode !== null) throw new Error(`buildBase: visual-search exited with code ${child.exitCode} while loading`);
    await sleep(1000);
  }
  await stopIndexing();
  throw new Error(`buildBase: visual-search did not answer ${part.url} within 240 s`);
}

// Fills the index. Only the command knows which photos the index lacks, so it runs once even when
// nothing waits in Laravel. `npm run dev` runs it too, and while one run sends a photo the other ends
// at once: this one then waits for it.
export async function syncVisualSearch(layout, env, { out }) {
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    const result = runArtisan('syncVisualSearch', layout, env, ['product-images:sync-visual-search', '--limit=1000', '--require-complete'], { out, retryOnBusy: true });
    if (result !== null) {
      const gallery = readGallery(layout, { env });
      if (!gallery) throw new Error('syncVisualSearch: could not read the dataset gallery');
      if (gallery.pendingChanges === 0) return gallery;
    }
    await sleep(1000);
  }
  throw new Error('syncVisualSearch: gallery changes are still pending after 5 minutes of product-images:sync-visual-search');
}

// The checkout's commit, for the dataset's manifest and the round report.
export function gitCommit(root) {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : 'unknown';
}

function countPhotos(dir) {
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && /\.(jpe?g|png|webp)$/i.test(entry.name)) count += 1;
  }
  return count;
}

// Imports the owner's photos into a new base: seeded database, products and galleries through
// the real gallery path, the visual-search index, and a master copy of the gallery files.
export async function buildBase(layout, live, { out = console.log } = {}) {
  if (!existsSync(live.photos) || !statSync(live.photos).isDirectory()) {
    throw new Error(`buildBase: the owner photo folder ${live.photos} is missing; set DAMASCENE_OWNER_PHOTOS`);
  }
  const building = `${live.base.dir}.building`;
  rmSync(building, { recursive: true, force: true });
  const paths = { database: path.join(building, 'database.sqlite'), index: path.join(building, 'faiss_index') };
  mkdirSync(paths.index, { recursive: true });
  const env = datasetEnv(paths);

  out(`building the live dataset from ${live.photos} (a few minutes, once)`);
  prepareDatabase(layout, { env, out: (line) => out(`  ${line}`) });
  runArtisan('buildBase', layout, env, [
    'products:import-owner-photos', live.photos,
    ...HELD_OUT_PHOTOS.map((photo) => `--exclude=${photo.path}`),
  ], { out });

  await startVisualSearch(layout, env, { out });
  let gallery;
  try {
    gallery = await syncVisualSearch(layout, env, { out });
  } finally {
    await stopIndexing();
  }

  const storage = path.join(layout.backend.dir, 'storage/app/public');
  const images = path.join(building, 'images');
  for (const relative of galleryPaths(paths.database)) {
    mkdirSync(path.dirname(path.join(images, relative)), { recursive: true });
    copyFileSync(insideStorage(storage, relative), path.join(images, relative));
  }
  writeFileSync(path.join(building, 'base.json'), `${JSON.stringify({
    builtAt: new Date().toISOString(),
    commit: gitCommit(layout.root),
    photos: live.photos,
    photoFiles: countPhotos(live.photos),
    heldOut: HELD_OUT_PHOTOS.map((photo) => photo.path),
    galleryImages: gallery.productImages,
  }, null, 2)}\n`);

  rmSync(live.base.dir, { recursive: true, force: true });
  renameSync(building, live.base.dir);
  out(`✓ live dataset built: ${gallery.productImages} gallery images indexed`);
}

// A fresh copy of the base for one round, with every gallery file back in storage.
export async function prepareRound(layout, live, { rebuild = false, out = console.log } = {}) {
  const storage = path.join(layout.backend.dir, 'storage/app/public');
  if (rebuild || !existsSync(live.base.manifest)) await buildBase(layout, live, { out });
  let restore = restoreImages({ master: live.base.images, storage, paths: galleryPaths(live.base.database) });
  if (restore.missing.length) {
    out(`! ${restore.missing.length} gallery file(s) are missing from the base; rebuilding it`);
    await buildBase(layout, live, { out });
    restore = restoreImages({ master: live.base.images, storage, paths: galleryPaths(live.base.database) });
    if (restore.missing.length) throw new Error(`prepareRound: ${restore.missing.length} gallery file(s) are still missing after a rebuild`);
  }
  if (restore.restored.length) out(`✓ restored ${restore.restored.length} gallery file(s) into backend/storage/app/public`);

  const startedAt = new Date().toISOString();
  const stamp = startedAt.replace(/[:.]/g, '-');
  const dir = path.join(live.roundsDir, stamp);
  mkdirSync(dir, { recursive: true });
  const round = { dir, stamp, startedAt, database: path.join(dir, 'database.sqlite'), index: path.join(dir, 'faiss_index') };
  copyFileSync(live.base.database, round.database);
  cpSync(live.base.index, round.index, { recursive: true });
  return round;
}
