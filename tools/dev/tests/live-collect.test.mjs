import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { waitForHealth } from '../health.mjs';
import { handRuns, saveServiceLogs, sceneLogs } from '../live/collect.mjs';
import { startedParts } from '../live/services.mjs';
import { processIdentity, writeState } from '../state.mjs';

const folders = [];
function folder() {
  folders.push(mkdtempSync(path.join(tmpdir(), 'live-collect-')));
  return folders.at(-1);
}
afterEach(() => folders.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function put(root, relative, text) {
  mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  writeFileSync(path.join(root, relative), text);
  return path.join(root, relative);
}

test('a round waits for the parts its launcher started: one it left out is skipped, not down', async () => {
  const stateDir = folder();
  const reason = 'not set up; npm run doctor names what is missing';
  writeState(stateDir, { launcher: processIdentity(process.pid), jobs: [], parts: [{ name: 'mosaic-restore', skipped: reason }] });

  const rows = await waitForHealth(startedParts(stateDir), { deadlineMs: 0 });

  assert.deepEqual(rows, [{ name: 'mosaic-restore', state: 'skipped', detail: reason }]);
});

test('a round keeps only the service logs its own run wrote, redacted', () => {
  const stateDir = folder();
  const dir = folder();
  put(stateDir, 'logs/scene-generation.log', 'key=hush\n');
  put(stateDir, 'logs/mosaic-restore.log', 'a restoration\n');
  const stale = put(stateDir, 'logs/chatbot.log', 'an earlier run\n');
  utimesSync(stale, new Date('2026-12-01'), new Date('2026-12-01'));

  const logs = saveServiceLogs({ stateDir, dir, startedAt: '2026-12-09T13:41:38.212Z', redact: (text) => text.replace('hush', '[redacted]') });

  assert.equal(logs['scene-generation'], 'key=[redacted]\n');
  assert.equal(logs.chatbot, '');
  assert.equal(logs['mosaic-restore'], 'a restoration\n');
  assert.equal(readFileSync(path.join(dir, 'logs/scene-generation.log'), 'utf8'), 'key=[redacted]\n');
});

test('the generation record reads every round folder, and tells a missing log from an empty one', () => {
  const rounds = folder();
  put(rounds, '2026-12-09T13-00-00-000Z/logs/scene-generation.log', 'one');
  put(rounds, '2026-12-09T14-00-00-000Z/logs/scene-generation.log', '');
  put(rounds, '2026-12-09T15-00-00-000Z/launcher.log', 'never started');

  assert.deepEqual(sceneLogs(rounds), [
    { round: '2026-12-09T13-00-00-000Z', log: 'one' },
    { round: '2026-12-09T14-00-00-000Z', log: '' },
    { round: '2026-12-09T15-00-00-000Z', log: null },
  ]);
});

test('hand runs are every report of this round under the --serve folder and the default output', () => {
  const root = folder();
  const report = (startedAt) => JSON.stringify({ run: { startedAt, results: [] } });
  put(root, 'serve/102000/report.json', report('2026-12-09T13:50:00.000Z'));
  put(root, 'serve/101500/report.json', report('2026-12-09T13:45:00.000Z'));
  put(root, 'serve/empty/results/x', '');
  put(root, 'serve/090000/report.json', report('2026-12-01T00:00:00.000Z'));
  put(root, 'live/report.json', report('2026-12-09T13:55:00.000Z'));

  const runs = handRuns({ serveDir: path.join(root, 'serve'), defaultDir: path.join(root, 'live'), startedAt: '2026-12-09T13:41:38.212Z' });

  assert.deepEqual(runs.map((run) => [run.name, run.dir]), [
    ['101500', path.join(root, 'serve/101500')],
    ['102000', path.join(root, 'serve/102000')],
    ['default output', path.join(root, 'live')],
  ]);
});
