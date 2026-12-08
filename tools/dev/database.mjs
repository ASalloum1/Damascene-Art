// The Laravel database for `npm run dev`: created, migrated and seeded on the first run,
// migrated (never seeded) on every later one. `npm run doctor` only reads its status.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fail, ok, warn } from './checks.mjs';
import { readEnvFile } from './env-file.mjs';
import { shown } from './layout.mjs';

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

function artisan(layout, env, args) {
  const result = spawnSync('php', ['artisan', ...args, '--no-interaction'], { cwd: layout.backend.dir, env, encoding: 'utf8' });
  if (result.error) throw new Error(`could not run php: ${result.error.message}`);
  return result;
}

function lastLines(result, count = 8) {
  return `${result.stdout}\n${result.stderr}`.trim().split('\n').slice(-count).join('\n');
}

// public/storage serves uploaded product images.
function ensureStorageLink(layout, env) {
  try {
    lstatSync(path.join(layout.backend.dir, 'public', 'storage'));
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const result = artisan(layout, env, ['storage:link']);
  if (result.status !== 0) throw new Error(`"php artisan storage:link" failed:\n${lastLines(result)}`);
}

export function prepareDatabase(layout, { env = process.env, out = console.log } = {}) {
  const { connection, path: file } = databaseConfig(layout, env);
  const created = Boolean(file && !existsSync(file));
  if (created) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, '');
  }

  const result = artisan(layout, env, created ? ['migrate', '--seed', '--force'] : ['migrate', '--force']);
  if (result.status !== 0) {
    if (created) {
      // Keep the half-built file for inspection, out of the way, so the next run starts over.
      renameSync(file, `${file}.failed-${Date.now()}`);
    }
    throw new Error(`"php artisan migrate${created ? ' --seed' : ''}" failed:\n${lastLines(result)}`);
  }
  ensureStorageLink(layout, env);

  const name = file ? shown(layout, file) : `the ${connection} database`;
  out(created ? `✓ database ${name}: created and seeded` : `✓ database ${name}: migrations applied, existing data kept`);
  return { created, seeded: created };
}

// Read-only: what `npm run dev` would do to the database.
export function databaseStatus(layout, { env = process.env } = {}) {
  const { connection, path: file } = databaseConfig(layout, env);
  const name = file ? shown(layout, file) : `the ${connection} database`;
  if (file && !existsSync(file)) {
    return [warn('database', `database ${name} not found`, 'npm run dev creates, migrates and seeds it')];
  }
  const result = artisan(layout, env, ['migrate:status', '--pending=1']);
  if (result.status === 0) return [ok('database', `database ${name} has no pending migrations`)];
  const pending = (result.stdout.match(/Pending/g) ?? []).length;
  if (pending > 0) {
    return [warn('database', `database ${name} has ${pending} pending migration(s)`, `npm run dev applies them (or: cd ${shown(layout, layout.backend.dir)} && php artisan migrate)`)];
  }
  return [fail('database', `could not read the migration status of ${name}: ${lastLines(result, 2)}`, `cd ${shown(layout, layout.backend.dir)} && php artisan migrate:status`)];
}

// Gallery images and the changes still waiting for the visual-search service, or null when
// the database cannot be read.
export function readGallery(layout, { env = process.env } = {}) {
  const script = [
    "require 'vendor/autoload.php';",
    "$app = require 'bootstrap/app.php';",
    '$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();',
    'echo json_encode([',
    "'productImages' => Illuminate\\Support\\Facades\\DB::table('product_images')->count(),",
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
