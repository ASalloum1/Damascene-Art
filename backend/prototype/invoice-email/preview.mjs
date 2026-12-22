// PROTOTYPE: the three invoice email designs side by side. See README.md beside this file.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { liveLayout } from '../../../tools/dev/live/dataset.mjs';

const here = import.meta.dirname;
const backend = path.resolve(here, '../..');
const { base } = liveLayout();
const temporary = mkdtempSync(path.join(tmpdir(), 'invoice-email-preview-'));
const out = path.join(temporary, 'emails');
const remove = () => rmSync(temporary, { recursive: true, force: true });
process.on('exit', remove);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));

for (const folder of ['emails', 'storage/app/public', 'storage/logs', 'storage/framework/views', 'storage/framework/cache/data', 'storage/framework/sessions']) {
  mkdirSync(path.join(temporary, folder), { recursive: true });
}
copyFileSync(base.database, path.join(temporary, 'database.sqlite'));

const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  APP_ENV: 'local',
  APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
  APP_URL: 'http://localhost:5173',
  APP_CONFIG_CACHE: '/dev/null/config.php',
  LARAVEL_STORAGE_PATH: path.join(temporary, 'storage'),
  DB_CONNECTION: 'sqlite',
  DB_DATABASE: path.join(temporary, 'database.sqlite'),
  MAIL_MAILER: 'array',
  MAIL_QUEUE_CONNECTION: 'sync',
  QUEUE_CONNECTION: 'database',
  CACHE_STORE: 'file',
  SESSION_DRIVER: 'array',
  BROADCAST_CONNECTION: 'null',
  PREVIEW_DIR: temporary,
  PREVIEW_PHOTOS: base.images,
  PREVIEW_OUT: out,
};
for (const args of [['artisan', 'migrate', '--force', '--no-interaction'], [path.join(here, 'render.php')]]) {
  const result = spawnSync('php', args, { cwd: backend, env, encoding: 'utf8' });
  // Laravel can print an exception and still exit with 0, so the finished list of emails decides.
  if (result.status !== 0 || (args.length === 1 && !existsSync(path.join(out, 'emails.json')))) {
    console.error(`${result.error ?? ''}${result.stdout}${result.stderr}`.trim());
    process.exit(1);
  }
}

const emails = JSON.parse(readFileSync(path.join(out, 'emails.json'), 'utf8'));
const page = readFileSync(path.join(here, 'index.html'), 'utf8').replace('/*EMAILS*/{}', () => JSON.stringify(emails));
const server = createServer((request, response) => {
  const name = new URL(request.url, 'http://localhost').pathname.slice(1).replace(/\.html$/, '');
  const known = Object.hasOwn(emails, name);
  response.writeHead(name && !known ? 404 : 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  response.end(known ? readFileSync(path.join(out, `${name}.html`)) : name ? '' : page);
});
server.on('error', (error) => { console.error(error.message); process.exit(1); });
server.listen(Number(process.env.PORT) || 5281, '127.0.0.1', () => {
  console.log(`Invoice email designs: http://127.0.0.1:${server.address().port}/  (Ctrl+C stops it and removes ${temporary})`);
});
