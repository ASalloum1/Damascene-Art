import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { test } from 'node:test';
import { checkPorts } from '../checks/ports.mjs';
import { formatFindings } from '../findings.mjs';
import { collector } from './fixture.mjs';

async function listen(host) {
  const server = net.createServer().listen(0, host);
  await once(server, 'listening');
  return server;
}

async function freePort() {
  const server = await listen('127.0.0.1');
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test('a free port passes', async () => {
  const findings = await checkPorts([{ name: 'backend', port: await freePort() }]);
  assert.deepEqual(findings.map((finding) => finding.level), ['ok']);
});

test('a busy port names the port, the part and the process holding it', async (t) => {
  const server = await listen('127.0.0.1');
  t.after(() => server.close());
  const { port } = server.address();

  const findings = await checkPorts([{ name: 'backend', port }]);
  const out = collector();
  formatFindings(findings, out);

  assert.equal(findings[0].level, 'fail');
  assert.match(out.text(), new RegExp(`port ${port} \\(backend\\) is in use by node \\(pid ${process.pid}\\)`));
  assert.match(out.text(), /fix: /);
});

test('a port taken on ::1 only is busy too (Vite listens on localhost)', async (t) => {
  let server;
  try {
    server = await listen('::1');
  } catch {
    t.skip('no IPv6 loopback');
    return;
  }
  t.after(() => server.close());

  const findings = await checkPorts([{ name: 'customer', port: server.address().port }]);

  assert.equal(findings[0].level, 'fail');
});
