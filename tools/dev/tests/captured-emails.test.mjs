// The E2E stacks keep emails as files; tests in the runner's process read them back.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { makeFixture } from './fixture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const support = pathToFileURL(path.join(root, 'frontend/tests/support/capturedEmails.mjs')).href;
const { databaseNames, databasePathFor, emailFolderFor } = await import(pathToFileURL(path.join(root, 'frontend/e2e-database.mjs')).href);

test('no machine setting or app setting lets a stack reach Gmail, and its links open the storefront', (t) => {
  const { root: dir } = makeFixture({
    ...Object.fromEntries(['frontend/e2e-database.mjs', 'frontend/e2e-stack.mjs', 'tools/dev/env-file.mjs', 'tools/dev/layout.mjs', 'tools/dev/php-server.mjs', 'tools/dev/scene-themes.mjs']
      .map((file) => [file, readFileSync(path.join(root, file))])),
    'backend/vendor/autoload.php': '',
    'backend/artisan': '<?php exit(0);',
    'test.sqlite.emails/0-old.json': '{}',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const gmail = { MAIL_MAILER: 'gmail', GMAIL_ADDRESS: 'store@shop.internal', GMAIL_APP_PASSWORD: 'secret', STOREFRONT_URL: 'https://real.shop.internal', APP_CONFIG_CACHE: '/machine/config.php' };

  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { existsSync } from 'node:fs';
    import { createE2EStack } from './frontend/e2e-stack.mjs';
    const stack = await createE2EStack({ databaseName: 'unused.sqlite' });
    await stack.startBackend({ env: { MAIL_MAILER: 'gmail', GMAIL_APP_PASSWORD: 'secret' }, afterSeed(env) {
      const { MAIL_MAILER, GMAIL_ADDRESS, GMAIL_APP_PASSWORD, MAIL_CAPTURE_PATH, STOREFRONT_URL, APP_CONFIG_CACHE } = env;
      console.log(JSON.stringify({ MAIL_MAILER, GMAIL_ADDRESS, GMAIL_APP_PASSWORD, MAIL_CAPTURE_PATH, STOREFRONT_URL, APP_CONFIG_CACHE, stale: existsSync(MAIL_CAPTURE_PATH) }));
      process.exit(0);
    } });`], {
    cwd: dir,
    env: { ...process.env, ...gmail, PORT: '5999', E2E_DATABASE_PATH: path.join(dir, 'test.sqlite') },
    encoding: 'utf8',
    timeout: 30_000,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout.trim().split('\n').at(-1)), {
    MAIL_MAILER: 'capture',
    GMAIL_ADDRESS: '',
    GMAIL_APP_PASSWORD: '',
    MAIL_CAPTURE_PATH: path.join(dir, 'test.sqlite.emails'),
    STOREFRONT_URL: 'http://127.0.0.1:5999',
    APP_CONFIG_CACHE: '/dev/null/config.php', // No file can exist there.
    stale: false,
  });
});

test('a test finds the email it waits for, its links, and the latest of two', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'captured-emails-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const database = path.join(dir, 'run.sqlite');
  const folder = emailFolderFor(database);
  mkdirSync(folder);
  const put = (name, email) => writeFileSync(path.join(folder, name), JSON.stringify({ from_name: 'Damascene Art', ...email }));
  put('1.json', { to: ['other@example.com'], subject: 'Your order 1', html: '' });
  put('2.json', { to: ['customer1@example.com'], subject: 'Your order 1', html: '<a href="http://127.0.0.1:5999/orders/1?a=1&amp;b=2">x</a>' });
  put('3.json', { to: ['customer1@example.com'], subject: 'Your order 1', html: 'second' });
  writeFileSync(path.join(folder, '4.partial'), '{"to":');

  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { capturedEmails, waitForEmail } from ${JSON.stringify(support)};
    const wanted = { to: 'customer1@example.com', subject: 'order 1', timeoutMs: 200 };
    const missing = await waitForEmail({ ...wanted, count: 3 }).catch((error) => error.message);
    console.log(JSON.stringify({ total: capturedEmails().length, links: capturedEmails()[1].links, latest: (await waitForEmail({ ...wanted, count: 2 })).html, missing }));`], {
    cwd: path.join(root, 'frontend/customer-guest'),
    env: { ...process.env, E2E_DATABASE_PATH: database },
    encoding: 'utf8',
    timeout: 30_000,
  });

  assert.equal(result.status, 0, result.stderr);
  const { total, links, latest, missing } = JSON.parse(result.stdout);
  assert.equal(total, 3);
  assert.deepEqual(links, ['http://127.0.0.1:5999/orders/1?a=1&b=2']);
  assert.equal(latest, 'second');
  assert.match(missing, /2 of 3/);
});

test('without E2E_DATABASE_PATH every app keeps its emails beside its own database', () => {
  const explicit = process.env.E2E_DATABASE_PATH;
  delete process.env.E2E_DATABASE_PATH;
  try {
    const folders = Object.values(databaseNames).map((name) => emailFolderFor(databasePathFor(name)));
    assert.deepEqual(folders.map((folder) => path.relative(root, folder)), [
      'backend/database/e2e.sqlite.emails', 'backend/database/e2e-admin.sqlite.emails', 'backend/database/e2e-store.sqlite.emails',
    ]);
  } finally {
    if (explicit !== undefined) process.env.E2E_DATABASE_PATH = explicit;
  }
});
