import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { runDoctor } from '../doctor.mjs';
import { ok, warn } from '../findings.mjs';
import { checkHealth, formatHealth, waitForHealth } from '../health.mjs';
import { buildParts, healthOf } from '../parts.mjs';
import { processIdentity, writeState } from '../state.mjs';
import { collector, makeFixture } from './fixture.mjs';

const servers = [];
const listen = (server) => new Promise((resolve) => {
  servers.push(server);
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});
const answering = (status) => listen(http.createServer((request, response) => {
  response.writeHead(status, { 'content-type': 'text/plain' });
  response.end(String(status));
}));
// A port nothing listens on: taken from the system, then released.
const closedPort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

let healthyPort;
let failingPort;
let silentPort;
let hangingPort;

before(async () => {
  healthyPort = await answering(200);
  failingPort = await answering(500);
  silentPort = await closedPort();
  // Accepts the connection and never answers.
  hangingPort = await listen(net.createServer(() => {}));
});

after(() => {
  for (const server of servers) {
    server.closeAllConnections?.();
    server.close();
  }
});

const url = (port, pathname = '/up') => `http://127.0.0.1:${port}${pathname}`;
const part = (name, port, extra = {}) => ({ name, url: url(port), fix: `look at .dev/logs/${name}.log`, ...extra });

test('the health table gives each part its state, and a fix for each part that is down', async () => {
  const rows = await checkHealth([
    part('backend', healthyPort),
    part('chatbot', failingPort),
    part('reverb', silentPort),
    part('scene', hangingPort),
    { name: 'visual-search', skipped: 'started with --no-ai' },
  ], { timeoutMs: 500 });

  const byName = Object.fromEntries(rows.map((row) => [row.name, row]));
  assert.equal(byName.backend.state, 'up');
  assert.equal(byName.chatbot.state, 'down');
  assert.match(byName.chatbot.detail, /HTTP 500/);
  assert.equal(byName.chatbot.fix, 'look at .dev/logs/chatbot.log');
  assert.equal(byName.reverb.state, 'down');
  assert.match(byName.reverb.detail, /not listening/);
  assert.equal(byName.reverb.fix, 'look at .dev/logs/reverb.log');
  assert.equal(byName.scene.state, 'down');
  assert.match(byName.scene.detail, /no answer within/);
  assert.equal(byName['visual-search'].state, 'skipped');

  const out = collector();
  formatHealth(rows, out);
  const lines = out.text().split('\n');
  assert.match(lines.find((line) => line.includes('backend')), /\bup\b/);
  assert.match(lines.find((line) => line.includes('chatbot')), /\bdown\b.*HTTP 500/);
  assert.match(lines.find((line) => line.includes('visual-search')), /\bskipped\b.*--no-ai/);
  assert.match(out.text(), /fix: look at \.dev\/logs\/chatbot\.log/);
  assert.match(out.text(), /fix: look at \.dev\/logs\/reverb\.log/);
  assert.doesNotMatch(out.text(), /fix: look at \.dev\/logs\/backend\.log/);
});

test('an app behind the gateway shows the gateway address to open, not the port it is probed on', async () => {
  const [row] = await checkHealth([part('store', healthyPort, { url: url(healthyPort, '/store/'), opensAt: 'http://localhost:5173/store/' })]);
  assert.equal(row.state, 'up');
  assert.match(row.detail, /open http:\/\/localhost:5173\/store\//);
  assert.doesNotMatch(row.detail, new RegExp(`:${healthyPort}`));

  const [down] = await checkHealth([part('store', silentPort, { url: url(silentPort, '/store/'), opensAt: 'http://localhost:5173/store/' })]);
  assert.equal(down.state, 'down');
  assert.match(down.detail, new RegExp(`not listening on .*:${silentPort}`));
});

test('npm run dev probes each app on its own Vite port and names the gateway address for it', () => {
  const { layout } = makeFixture();
  const rows = Object.fromEntries(healthOf(buildParts(layout)).map((row) => [row.name, row]));
  assert.equal(rows.store.opensAt, 'http://localhost:5173/store/');
  assert.equal(rows.admin.opensAt, 'http://localhost:5173/admin/');
  assert.equal(rows.customer.opensAt, 'http://localhost:5173/');
  assert.notEqual(rows.store.url, rows.store.opensAt);
  assert.equal(rows.backend.opensAt, undefined);

  const ports = Object.fromEntries(healthOf(buildParts(layout, { mode: 'ports' })).map((row) => [row.name, row]));
  assert.equal(ports.store.opensAt, undefined);
});

test('a part with no health address is up while its processes run', async () => {
  const rows = await checkHealth([{ name: 'queue', fix: 'look at .dev/logs/queue.log' }], {
    isRunning: (name) => name !== 'queue',
  });
  assert.equal(rows[0].state, 'down');
  assert.equal(rows[0].fix, 'look at .dev/logs/queue.log');

  const [running] = await checkHealth([{ name: 'queue' }], { isRunning: () => true });
  assert.equal(running.state, 'up');
});

test('after a start, health waits for a slow part to answer and stops waiting for a part that exited', async () => {
  const latePort = await closedPort();
  const late = http.createServer((request, response) => response.end('ok'));
  servers.push(late);
  setTimeout(() => late.listen(latePort, '127.0.0.1'), 400);

  const started = Date.now();
  const rows = await waitForHealth([part('chatbot', latePort), part('scene', silentPort)], {
    timeoutMs: 200,
    intervalMs: 100,
    deadlineMs: 5000,
    hasExited: (name) => name === 'scene',
  });
  const byName = Object.fromEntries(rows.map((row) => [row.name, row]));
  assert.equal(byName.chatbot.state, 'up');
  assert.equal(byName.scene.state, 'down');
  assert.match(byName.scene.detail, /not listening/);
  assert.ok(Date.now() - started < 4000, 'it did not wait until the deadline');
});

test('health stops waiting once it is told the run is stopping', async () => {
  const started = Date.now();
  let stopping = false;
  setTimeout(() => { stopping = true; }, 200);
  const rows = await waitForHealth([part('reverb', silentPort)], {
    timeoutMs: 100,
    intervalMs: 50,
    deadlineMs: 10_000,
    isStopping: () => stopping,
  });
  assert.equal(rows[0].state, 'down');
  assert.ok(Date.now() - started < 3000);
});

// A state file whose launcher is this test process, so doctor sees `npm run dev` running.
function runningState(parts) {
  const stateDir = mkdtempSync(path.join(tmpdir(), 'damascene-doctor-'));
  writeState(stateDir, { launcher: processIdentity(process.pid), jobs: [], parts });
  return stateDir;
}

const doctor = (stateDir, findings, extra = {}) => {
  const out = collector();
  return runDoctor({ stateDir, parts: [], preflight: async () => findings, out, timeoutMs: 500, ...extra })
    .then((code) => ({ code, text: out.text() }));
};

test('doctor exits 0 when every check passes and every running part is up', async () => {
  const stateDir = runningState([part('backend', healthyPort), { name: 'chatbot', skipped: 'started with --no-ai' }]);
  const { code, text } = await doctor(stateDir, [ok('keys', 'keys are set')]);
  assert.equal(code, 0);
  assert.match(text, /backend.*\bup\b/);
});

test('doctor exits non-zero when a running part is down', async () => {
  const stateDir = runningState([part('backend', healthyPort), part('chatbot', failingPort)]);
  const { code, text } = await doctor(stateDir, [ok('keys', 'keys are set')]);
  assert.notEqual(code, 0);
  assert.match(text, /chatbot.*\bdown\b/);
});

test('doctor exits non-zero on a preflight warning even when every part is up', async () => {
  const stateDir = runningState([part('backend', healthyPort)]);
  const { code, text } = await doctor(stateDir, [warn('chatbot', 'the chatbot index is older than its knowledge base', 'rebuild it')]);
  assert.notEqual(code, 0);
  assert.match(text, /fix: rebuild it/);
});

test('doctor without npm run dev running checks that the ports are free and starts nothing', async () => {
  const stateDir = mkdtempSync(path.join(tmpdir(), 'damascene-doctor-'));
  const free = await doctor(stateDir, [], { parts: [{ name: 'backend', port: silentPort }] });
  assert.equal(free.code, 0);
  assert.match(free.text, /not running/);

  const busy = await doctor(stateDir, [], { parts: [{ name: 'backend', port: healthyPort }] });
  assert.notEqual(busy.code, 0);
  assert.match(busy.text, new RegExp(`port ${healthyPort} \\(backend\\) is in use`));
});
