import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { stopRecorded } from '../state.mjs';
import { collector, SENTINELS } from './fixture.mjs';

const harness = path.join(path.dirname(fileURLToPath(import.meta.url)), 'supervise-harness.mjs');
const node = process.execPath;
const idle = 'setInterval(() => {}, 1000)';
// Like `npm run dev`: a wrapper whose child (Vite) keeps the port.
const withGrandchild = `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(idle)}], { stdio: 'inherit' }); console.log('wrapper up'); ${idle}`;

function job(name, script, extra = {}) {
  return { name, cmd: node, args: ['-e', script], essential: true, ...extra };
}

function start(jobs, extra = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'damascene-supervisor-'));
  const options = { jobs, stateDir: dir, logDir: path.join(dir, 'logs'), killAfterMs: 1000, giveUpAfterMs: 3000, ...extra };
  const child = spawn(node, [harness, JSON.stringify(options)], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  return {
    child,
    dir,
    output: () => output,
    state: () => JSON.parse(readFileSync(path.join(dir, 'state.json'), 'utf8')),
    async waitFor(pattern, timeoutMs = 10_000) {
      const deadline = Date.now() + timeoutMs;
      while (!pattern.test(output)) {
        assert.ok(Date.now() < deadline, `timed out waiting for ${pattern}; output:\n${output}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    },
    async exit() {
      if (child.exitCode === null && child.signalCode === null) await once(child, 'exit');
      return child.exitCode;
    },
  };
}

// Every live (non-zombie) process in one of the given process groups.
function liveMembers(groups) {
  const members = [];
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    let stat;
    try {
      stat = readFileSync(`/proc/${entry}/stat`, 'utf8');
    } catch {
      continue;
    }
    const [state, , pgrp] = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    if (groups.includes(Number(pgrp)) && state !== 'Z') members.push(Number(entry));
  }
  return members;
}

async function waitUntilGone(groups, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (liveMembers(groups).length && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
  return liveMembers(groups);
}

const linuxOnly = { skip: process.platform !== 'linux', timeout: 30_000 };

test('an essential part that stops takes everything down and is named', linuxOnly, async () => {
  const run = start([
    job('backend', withGrandchild),
    job('queue', `console.log('queue up'); setTimeout(() => process.exit(7), 800)`),
  ]);
  await run.waitFor(/all jobs started/);
  const groups = run.state().jobs.map((entry) => entry.pid);

  assert.equal(await run.exit(), 1);

  assert.match(run.output(), /queue stopped \(exit code 7\); stopping everything/);
  assert.deepEqual(await waitUntilGone(groups), []);
  assert.equal(existsSync(path.join(run.dir, 'state.json')), false);
});

test('an optional part that stops leaves the rest running with a warning', linuxOnly, async () => {
  const run = start([
    job('backend', idle),
    job('chatbot', `console.log('chatbot up'); setTimeout(() => process.exit(3), 500)`, { essential: false }),
  ]);
  await run.waitFor(/chatbot stopped \(exit code 3\); the rest keeps running/);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(run.child.exitCode, null, 'the launcher kept running');
  const groups = run.state().jobs.map((entry) => entry.pid);

  run.child.kill('SIGINT');

  assert.equal(await run.exit(), 0);
  assert.deepEqual(await waitUntilGone(groups), []);
});

test('each part writes its own log file, and known secret values never reach the screen or the logs', linuxOnly, async () => {
  const run = start([
    job('backend', `console.log('backend line one'); console.error('token ${SENTINELS.chatbot} leaked'); ${idle}`),
    job('reverb', `console.log('reverb line'); ${idle}`),
  ], { secrets: [SENTINELS.chatbot] });
  await run.waitFor(/reverb line/);
  await run.waitFor(/leaked/);
  run.child.kill('SIGTERM');
  await run.exit();

  const backendLog = readFileSync(path.join(run.dir, 'logs', 'backend.log'), 'utf8');
  assert.match(backendLog, /backend line one/);
  assert.match(backendLog, /token \[redacted\] leaked/);
  assert.doesNotMatch(backendLog, /reverb line/);
  assert.match(readFileSync(path.join(run.dir, 'logs', 'reverb.log'), 'utf8'), /reverb line/);
  assert.match(run.output(), /\[backend\].*backend line one/);
  assert.ok(!run.output().includes(SENTINELS.chatbot));
  assert.ok(!backendLog.includes(SENTINELS.chatbot));
});

test('stop ends every process of a launcher that was killed abruptly, grandchildren included', linuxOnly, async () => {
  const run = start([job('customer', withGrandchild), job('admin', withGrandchild)]);
  await run.waitFor(/\[customer\] wrapper up/);
  await run.waitFor(/\[admin\] wrapper up/);
  const state = run.state();
  const groups = state.jobs.map((entry) => entry.pid);
  run.child.kill('SIGKILL');
  await run.exit();
  assert.ok(liveMembers(groups).length >= 4, 'the parts outlive a killed launcher');

  const out = collector();
  const code = await stopRecorded(run.dir, { out, killAfterMs: 1000 });

  assert.equal(code, 0);
  assert.deepEqual(await waitUntilGone(groups), []);
  assert.match(out.text(), /stopped customer/);
  assert.equal(existsSync(path.join(run.dir, 'state.json')), false);
});

test('stop never signals a process that only reuses a recorded pid', linuxOnly, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'damascene-supervisor-'));
  writeFileSync(path.join(dir, 'state.json'), JSON.stringify({
    launcher: { pid: process.pid, start: 'not-this-process' },
    jobs: [{ name: 'backend', pid: process.pid, start: 'not-this-process' }],
  }));
  const out = collector();

  const code = await stopRecorded(dir, { out, killAfterMs: 500 });

  assert.equal(code, 0);
  assert.match(out.text(), /backend.*already stopped/);
});

test('stop with nothing recorded says so', async () => {
  const out = collector();
  assert.equal(await stopRecorded(mkdtempSync(path.join(tmpdir(), 'damascene-supervisor-')), { out }), 0);
  assert.match(out.text(), /nothing to stop/);
});
