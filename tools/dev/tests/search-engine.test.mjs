import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { checkSearchEngine } from '../checks/search-engine.mjs';
import { readEnvFile } from '../env-file.mjs';
import { formatFindings, hasFailure } from '../findings.mjs';
import { buildParts, jobsOf } from '../parts.mjs';
import { installSearchEngine, searchEngineBinary, serveSearchEngine } from '../search-engine.mjs';
import { syncSecrets } from '../secrets.mjs';
import { waitFor } from '../wait.mjs';
import { collector, makeFixture, write } from './fixture.mjs';

const KEY = 'sentinel-search-engine-key-5b0c9e';

// An engine that only writes down how it was started and answers its health check.
const STAND_IN = `#!${process.execPath}
const { writeFileSync } = require('node:fs');
const http = require('node:http');
const args = process.argv.slice(2);
const valueOf = (flag) => args[args.indexOf(flag) + 1];
writeFileSync(valueOf('--db-path') + '.started.json', JSON.stringify({ args, key: process.env.MEILI_MASTER_KEY, other: process.env.MEILI_HTTP_ADDR ?? null }));
const [host, port] = valueOf('--http-addr').split(':');
http.createServer((request, response) => response.end('{"status":"available"}')).listen(Number(port), host);
`;

function installStandIn(layout) {
  const binary = searchEngineBinary(layout);
  mkdirSync(path.dirname(binary), { recursive: true });
  writeFileSync(binary, STAND_IN);
  chmodSync(binary, 0o755);
}

function text(findings) {
  const out = collector();
  formatFindings(findings, out);
  return out.text();
}

const enginePart = (layout, options) => buildParts(layout, options).find((part) => part.name === 'search-engine');

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

// ------------------------------------------------------------------ npm run dev and doctor

test('without the engine everything else starts, and doctor says how to install it', () => {
  const { layout } = makeFixture({ 'backend/.env': `MEILISEARCH_KEY=${KEY}\n` });

  const findings = checkSearchEngine(layout);

  assert.equal(hasFailure(findings), false);
  assert.equal(findings[0].level, 'warn');
  assert.match(text(findings), /npm run search:install/);
  assert.match(enginePart(layout).skipped, /not set up/);
  assert.ok(jobsOf(buildParts(layout)).some((job) => job.name === 'backend'));
});

test('without its key the engine is left out, and doctor names the key', () => {
  for (const line of ['', 'MEILISEARCH_KEY=\n', 'MEILISEARCH_KEY=too-short\n']) {
    const { layout } = makeFixture({ 'backend/.env': `APP_KEY=x\n${line}` });
    installStandIn(layout);

    const shown = text(checkSearchEngine(layout));

    assert.match(shown, /! .*MEILISEARCH_KEY/, line);
    assert.match(shown, /npm run secrets:sync/, line);
    assert.ok(!shown.includes('too-short'));
    assert.match(enginePart(layout).skipped, /not set up/, line);
  }
});

test('npm run dev starts the engine beside the others, with --no-ai too, and its command line has no key', () => {
  const { layout } = makeFixture({ 'backend/.env': `MEILISEARCH_KEY=${KEY}\n` });
  installStandIn(layout);

  assert.deepEqual(checkSearchEngine(layout).map((finding) => finding.level), ['ok']);
  for (const ai of [true, false]) {
    const part = enginePart(layout, { ai });
    assert.equal(part.skipped, undefined);
    assert.equal(part.essential, false);
    assert.equal(part.port, 7700);
    assert.equal(part.url, 'http://127.0.0.1:7700/health');
    assert.ok(!JSON.stringify(part).includes(KEY));
  }
});

test('the engine listens on this machine only, sends no analytics, and fills the index once it answers', async () => {
  const { layout, root } = makeFixture({
    'backend/.env': `MEILISEARCH_KEY=${KEY}\n`,
    'backend/artisan': '<?php file_put_contents(__DIR__."/ran.txt", implode(" ", array_slice($argv, 1)));',
  });
  installStandIn(layout);
  const port = await freePort();
  process.env.MEILI_HTTP_ADDR = '0.0.0.0:1';

  const engine = serveSearchEngine(layout, { port, stdio: 'ignore' });
  delete process.env.MEILI_HTTP_ADDR;
  try {
    const ran = path.join(root, 'backend/ran.txt');
    assert.ok(await waitFor(() => existsSync(ran) && readFileSync(ran, 'utf8') !== '', 10_000));
    assert.equal(readFileSync(ran, 'utf8'), 'products:sync-search');
  } finally {
    engine.kill();
  }

  const folder = path.join(layout.stateDir, 'search-engine');
  const started = JSON.parse(readFileSync(path.join(folder, readdirSync(folder, { recursive: true }).find((name) => name.endsWith('.started.json'))), 'utf8'));
  assert.equal(started.args[started.args.indexOf('--http-addr') + 1], `127.0.0.1:${port}`);
  assert.equal(started.args[started.args.indexOf('--env') + 1], 'production');
  assert.ok(started.args.includes('--no-analytics'));
  assert.ok(!started.args.join(' ').includes(KEY));
  assert.equal(started.key, KEY);
  assert.equal(started.other, null, 'a MEILI_ setting of the shell reached the engine');
});

test('the engine does not start without a key', () => {
  const { layout } = makeFixture({ 'backend/.env': 'MEILISEARCH_KEY=\n' });
  installStandIn(layout);

  assert.throws(() => serveSearchEngine(layout, { port: 1, stdio: 'ignore' }), /MEILISEARCH_KEY/);
});

// ------------------------------------------------------------------ npm run secrets:sync

test('secrets:sync copies the key into backend/.env, and a missing one fails nothing', () => {
  const pairs = 'CHATBOT_API_KEY=a\nSCENE_SERVICE_API_KEY=b\nVISUAL_SEARCH_API_KEY=c\nMOSAIC_SERVICE_API_KEY=d\n';
  const { layout, root, secretsFile } = makeFixture({ 'backend/.env': 'APP_KEY=x\n' });
  const out = collector();

  write(root, path.relative(root, secretsFile), pairs);
  assert.equal(syncSecrets(layout, out), 0);
  assert.match(out.text(), /- MEILISEARCH_KEY is missing/);
  assert.equal(readEnvFile(layout.backend.envFile).values.has('MEILISEARCH_KEY'), false);

  write(root, path.relative(root, secretsFile), `${pairs}MEILISEARCH_KEY=${KEY}\n`);
  assert.equal(syncSecrets(layout, out), 0);
  assert.equal(readEnvFile(layout.backend.envFile).values.get('MEILISEARCH_KEY'), KEY);
  assert.ok(!out.text().includes(KEY));
});

// ------------------------------------------------------------------ npm run search:install

async function withDownload(content, run) {
  const server = createServer((request, response) => (request.url === '/engine' ? response.end(content) : response.writeHead(404).end()));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const sha256 = (content) => createHash('sha256').update(content).digest('hex');

test('search:install installs the engine when the download is the pinned file, and makes a key once', async () => {
  const { layout, root, secretsFile } = makeFixture({});
  write(root, path.relative(root, secretsFile), 'CHATBOT_API_KEY=a\n');

  await withDownload('the engine', async (host) => {
    const release = { url: `${host}/engine`, sha256: sha256('the engine') };
    const out = collector();
    assert.equal(await installSearchEngine(layout, { release, out }), 0);

    const binary = searchEngineBinary(layout);
    assert.equal(readFileSync(binary, 'utf8'), 'the engine');
    assert.ok(statSync(binary).mode & 0o100, 'not executable');
    const { values } = readEnvFile(secretsFile);
    assert.equal(values.get('CHATBOT_API_KEY'), 'a');
    assert.match(values.get('MEILISEARCH_KEY'), /^[0-9a-f]{64}$/);
    assert.ok(!out.text().includes(values.get('MEILISEARCH_KEY')));
    assert.match(out.text(), /npm run secrets:sync/);

    assert.equal(await installSearchEngine(layout, { release: { ...release, url: `${host}/gone` }, out }), 0, 'an installed engine is not downloaded again');
    assert.equal(readEnvFile(secretsFile).values.get('MEILISEARCH_KEY'), values.get('MEILISEARCH_KEY'));
  });
});

test('search:install installs nothing when the download is another file or fails', async () => {
  const { layout } = makeFixture({});

  await withDownload('something else', async (host) => {
    for (const [page, reason] of [['engine', /checksum/], ['gone', /404/]]) {
      const out = collector();
      assert.equal(await installSearchEngine(layout, { release: { url: `${host}/${page}`, sha256: sha256('the engine') }, out }), 1);
      assert.match(out.text(), reason);
      assert.deepEqual(readdirSync(path.dirname(searchEngineBinary(layout))), []);
    }
  });
});
