// The Laravel database for `npm run dev`: created, migrated and seeded on the first run,
// migrated (never seeded) on every later one. `npm run doctor` only reads its status.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readEnvFile } from './env-file.mjs';
import { fail, ok, warn } from './findings.mjs';
import { displayPath } from './layout.mjs';

// The connection Laravel will use: the environment wins over backend/.env, as in Laravel.
export function databaseConfig(layout, env = process.env) {
  const file = readEnvFile(layout.backend.envFile).values;
  const setting = (key) => env[key] || file.get(key) || '';
  const connection = setting('DB_CONNECTION') || 'sqlite';
  if (connection !== 'sqlite') return { connection, path: null };
  const database = setting('DB_DATABASE') || path.join('database', 'database.sqlite');
  if (database === ':memory:') return { connection, path: null };
  return { connection, path: path.resolve(layout.backend.dir, database) };
}

export function artisan(caller, layout, env, args) {
  const result = spawnSync('php', ['artisan', ...args, '--no-interaction'], { cwd: layout.backend.dir, env, encoding: 'utf8' });
  if (result.error) throw new Error(`${caller}: could not run php: ${result.error.message}`);
  return result;
}

export function lastLines(result, count = 8) {
  return `${result.stdout}\n${result.stderr}`.trim().split('\n').slice(-count).join('\n');
}

export function prepareDatabase(layout, { env = process.env, out = console.log } = {}) {
  const { connection, path: file } = databaseConfig(layout, env);
  const created = Boolean(file && !existsSync(file));
  if (created) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, '');
  }

  const result = artisan('prepareDatabase', layout, env, created ? ['migrate', '--seed', '--force'] : ['migrate', '--force']);
  if (result.status !== 0) {
    if (created) {
      // Keep the half-built file for inspection, out of the way, so the next run starts over.
      renameSync(file, `${file}.failed-${Date.now()}`);
    }
    throw new Error(`prepareDatabase: "php artisan migrate${created ? ' --seed' : ''}" failed:\n${lastLines(result)}`);
  }

  const name = file ? displayPath(layout, file) : `the ${connection} database`;
  out(created ? `✓ database ${name}: created and seeded` : `✓ database ${name}: migrations applied, existing data kept`);
  return { created, seeded: created };
}

// Customers' private pictures that a crash left without an owner, and a line of restorations that stopped.
// On a server the scheduler does this every five minutes (backend/routes/console.php). Here nothing runs a
// scheduler, so `npm run dev` does it once at each start.
export function tidyRestorations(layout, { env = process.env } = {}) {
  let problem;
  try {
    const result = artisan('tidyRestorations', layout, env, ['restorations:tidy']);
    if (result.status === 0) return [ok('restorations', 'restorations are tidy')];
    problem = lastLines(result, 2);
  } catch (error) {
    problem = error.message;
  }
  return [warn('restorations', `customers' leftover restoration pictures could not be deleted: ${problem}`, `cd ${displayPath(layout, layout.backend.dir)} && php artisan restorations:tidy`)];
}

// Sends the photo search the photos that wait for it and those that its index lacks. The index starts
// empty when photos are prepared for the model in another way (ADR 0069), and it can take a minute to
// fill it, so the launcher does not wait. On a server the scheduler does this every minute.
export async function fillPhotoSearch(layout, { env = process.env } = {}) {
  const command = 'product-images:sync-visual-search --limit=1000 --require-complete';
  const problem = await new Promise((resolve) => {
    const child = spawn('php', ['artisan', ...command.split(' '), '--no-interaction'], { cwd: layout.backend.dir, env });
    const result = { stdout: '', stderr: '' };
    for (const name of ['stdout', 'stderr']) child[name].on('data', (text) => { result[name] += text; });
    child.on('error', (error) => resolve(`could not run php: ${error.message}`));
    child.on('close', (code) => resolve(code === 0 ? null : lastLines(result, 2)));
  });
  if (!problem) return [ok('visual-search', 'the photo search has every photo of the shop')];
  return [warn('visual-search', `the photo search did not get every photo of the shop: ${problem}`, `cd ${displayPath(layout, layout.backend.dir)} && php artisan ${command}`)];
}

// Read-only: what `npm run dev` would do to the database.
export function databaseStatus(layout, { env = process.env } = {}) {
  const { connection, path: file } = databaseConfig(layout, env);
  const name = file ? displayPath(layout, file) : `the ${connection} database`;
  if (file && !existsSync(file)) {
    return [warn('database', `database ${name} not found`, 'npm run dev creates, migrates and seeds it')];
  }
  const result = artisan('databaseStatus', layout, env, ['migrate:status', '--pending=1']);
  if (result.status === 0) return [ok('database', `database ${name} has no pending migrations`)];
  const pending = (result.stdout.match(/Pending/g) ?? []).length;
  if (pending > 0) {
    return [warn('database', `database ${name} has ${pending} pending migration(s)`, `npm run dev applies them (or: cd ${displayPath(layout, layout.backend.dir)} && php artisan migrate)`)];
  }
  return [fail('database', `could not read the migration status of ${name}: ${lastLines(result, 2)}`, `cd ${displayPath(layout, layout.backend.dir)} && php artisan migrate:status`)];
}

// Gallery images and the changes still waiting for the visual-search service, or null when
// the database cannot be read.
export function readGallery(layout, { env = process.env } = {}) {
  const script = [
    "require 'vendor/autoload.php';",
    "$app = require 'bootstrap/app.php';",
    '$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();',
    "$imageIds = Illuminate\\Support\\Facades\\DB::table('product_images')->orderBy('id')->pluck('id');",
    'echo json_encode([',
    "'productImages' => $imageIds->count(),",
    "'imageIds' => $imageIds,",
    "'pendingChanges' => Illuminate\\Support\\Facades\\DB::table('product_image_visual_search_outbox')->count(),",
    ']);',
  ].join(' ');
  const result = spawnSync('php', ['-r', script], { cwd: layout.backend.dir, env, encoding: 'utf8' });
  if (result.status !== 0) return null;
  try {
    return JSON.parse(result.stdout.trim().split('\n').at(-1));
  } catch {
    return null;
  }
}
