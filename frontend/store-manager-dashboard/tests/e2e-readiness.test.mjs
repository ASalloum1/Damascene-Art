import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { prepareStaffStorefront } from '../../e2e-stack.mjs';
import { ManagedProcess } from '../node_modules/e2e/dist/run/managed-process.js';

const root = fileURLToPath(new URL('../', import.meta.url));
function request(url) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers: { connection: 'close' } }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString(), location: response.headers.location }));
      response.on('error', reject);
    }).on('error', reject);
  });
}

for (const standalone of [false, true]) {
  test(`real runner probes bodyless readiness before Vite fallback (standalone=${standalone})`, { timeout: 120_000 }, async () => {
    const portProbe = net.createServer();
    portProbe.listen(0, '127.0.0.1');
    await once(portProbe, 'listening');
    const port = portProbe.address().port;
    await new Promise((resolve) => portProbe.close(resolve));
    const origin = `http://127.0.0.1:${port}`;
    await assert.rejects(request(`${origin}/__e2e/ready`), { code: 'ECONNREFUSED' });
    const managed = new ManagedProcess('readiness regression', {
      executable: process.execPath,
      args: ['scripts/e2e-stack.js'],
      env: { PORT: String(port), E2E_DATABASE_PATH: join(tmpdir(), `ci150-ready-${randomUUID()}.sqlite`), E2E_STANDALONE: String(standalone) },
      startupTimeout: 90_000,
      log: `.e2e/logs/readiness-${standalone}.log`,
    }, root, { readyUrl: `${origin}/__e2e/ready` }, { ci: true });
    try {
      await managed.start();
      const ready = await request(`${origin}/__e2e/ready`);
      assert.equal(ready.status, 204);
      assert.equal(ready.body, '');
      assert.equal(ready.location, undefined);
      const page = await request(`${origin}${standalone ? '/' : '/store/'}`);
      assert.equal(page.status, 200);
      assert.match(page.body, /<html/);
      assert.match(page.body, /<div id="root"><\/div>/);
      if (!standalone) {
        const reviewer = await request(`${origin}/admin/`);
        assert.equal(reviewer.status, 200);
        assert.match(reviewer.body, /<html/);
        assert.match(reviewer.body, /<div id="root"><\/div>/);
      }
    } finally {
      await managed.stop();
    }
  });
}

test('failed database prerequisite never exposes a ready manager port', { timeout: 30_000 }, async () => {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const database = join(tmpdir(), `ci150-ready-existing-${randomUUID()}.sqlite`);
  await writeFile(database, 'preserve existing database');
  const url = `http://127.0.0.1:${port}/__e2e/ready`;
  const managed = new ManagedProcess('failed prerequisite', {
    executable: process.execPath,
    args: ['scripts/e2e-stack.js'],
    env: { PORT: String(port), E2E_DATABASE_PATH: database },
    startupTimeout: 15_000,
    log: '.e2e/logs/readiness-failed-prerequisite.log',
  }, root, { readyUrl: url }, { ci: true });
  try {
    await assert.rejects(managed.start(), /refusing to replace existing test database/);
    await assert.rejects(request(url), { code: 'ECONNREFUSED' });
  } finally {
    await managed.stop();
  }
});

test('a failed listen closes Vite only after its dependency scan settles', async () => {
  const cleanups = [];
  const storefront = await prepareStaffStorefront({
    freePort: () => 5173,
    onStop: (cleanup) => cleanups.push(cleanup),
  }, { standalone: false });
  const events = [];
  const optimizer = {};
  await assert.rejects(storefront.start(() => ({
    environments: { client: { depsOptimizer: optimizer } },
    async listen() {
      optimizer.scanProcessing = new Promise((resolve) => setImmediate(() => {
        events.push('scan finished');
        resolve();
      }));
      throw new Error('Port 5173 is already in use');
    },
    close() { events.push('close'); },
  })), /already in use/);
  await Promise.all(cleanups.map((cleanup) => cleanup()));
  await optimizer.scanProcessing;
  assert.deepEqual(events, ['scan finished', 'close']);
});

test('a manager port that is already taken stops the whole stack', { timeout: 120_000 }, async () => {
  const occupant = net.createServer((socket) => socket.end());
  occupant.listen(0, '127.0.0.1');
  await once(occupant, 'listening');
  const port = occupant.address().port;
  const stack = spawn(process.execPath, ['scripts/e2e-stack.js'], {
    cwd: root,
    detached: true,
    env: { ...process.env, PORT: String(port), E2E_DATABASE_PATH: join(tmpdir(), `ci-port-taken-${randomUUID()}.sqlite`) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  stack.stdout.on('data', (chunk) => { output += chunk; });
  stack.stderr.on('data', (chunk) => { output += chunk; });
  try {
    const [code] = await once(stack, 'exit');
    assert.equal(code, 1, output);
    assert.match(output, /Port \d+ is already in use/);
    const backendPort = Number(output.match(/backend ready at http:\/\/127\.0\.0\.1:(\d+)/)?.[1]);
    assert.ok(backendPort, output);
    assert.notEqual(backendPort, port);
    // The PHP servers must not outlive the stack and keep answering requests.
    const deadline = Date.now() + 10_000;
    let backendClosed = false;
    while (!backendClosed && Date.now() < deadline) {
      backendClosed = await request(`http://127.0.0.1:${backendPort}/up`).then(() => false, (error) => error.code === 'ECONNREFUSED');
      if (!backendClosed) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(backendClosed, `backend on ${backendPort} still answers after the stack exited`);
  } finally {
    try { process.kill(-stack.pid, 'SIGKILL'); } catch { /* Already gone. */ }
    await new Promise((resolve) => occupant.close(resolve));
  }
});
