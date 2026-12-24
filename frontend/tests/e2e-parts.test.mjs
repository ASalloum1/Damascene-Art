// CI splits each E2E suite over several machines (e2e-parts.mjs). A required check may
// be green only when the parts together ran every test once and all of them passed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { checkParts, parsePart, splitByTime } from '../e2e-parts.mjs';

const frontend = path.resolve(import.meta.dirname, '..');
const root = mkdtempSync(path.join(tmpdir(), 'e2e-parts-'));
after(() => rmSync(root, { recursive: true, force: true }));

test('the parts take every file once and end at about the same time', () => {
  const seconds = { a: 5, b: 661, c: 200, d: 215, e: 300, f: 280, g: 330, h: 60 };
  const files = Object.keys(seconds);
  const parts = splitByTime(files, 3, (file) => seconds[file]);
  assert.deepEqual(parts.flat().sort(), files);
  assert.deepEqual(parts.map((part) => part.reduce((sum, file) => sum + seconds[file], 0)), [661, 745, 645]);
});

test('a file without a time gets a part, and moves no other file', () => {
  const seconds = { b: 40, c: 30, d: 20, e: 10 };
  const before = splitByTime(['b', 'c', 'd', 'e'], 2, (file) => seconds[file]);
  const now = splitByTime(['a-new', 'b', 'c', 'd', 'e'], 2, (file) => seconds[file]);
  assert.deepEqual(now.map((part) => part.filter((file) => file !== 'a-new')), before);
  assert.equal(now.flat().filter((file) => file === 'a-new').length, 1);
});

test('a part that would have nothing to run is an error', () => {
  assert.throws(() => splitByTime(['a'], 2, () => 1), /1 files cannot fill 2 parts/);
  for (const text of [undefined, '', '0/3', '4/3', '1', '1/3x']) assert.throws(() => parsePart(text), /like 1\/3/);
});

const entry = (part, ids, statuses = {}) => ({
  app: 'Admin-panel', part, total: 2, minutes: 1, seconds: {},
  inventory: ['one', 'two', 'three'].map((id) => ({ id, file: `tests/${id}.e2e.ts`, title: id })),
  tests: ids.map((id) => ({ id, file: `tests/${id}.e2e.ts`, title: id, status: statuses[id] ?? 'passed' })),
});

test('the check passes only when every test ran on one part and passed', () => {
  const check = (...parts) => checkParts('Admin-panel', parts).join('\n');
  assert.equal(check(entry(2, ['three']), entry(1, ['one', 'two'])), '');
  assert.match(check(entry(1, ['one']), entry(2, ['three'])), /two\.e2e\.ts › two: ran 0 times/);
  assert.match(check(entry(1, ['one', 'two']), entry(2, ['two', 'three'])), /two\.e2e\.ts › two: ran 2 times/);
  assert.match(check(entry(1, ['one', 'two'], { two: 'failed' }), entry(2, ['three'])), /two\.e2e\.ts › two: failed/);
  assert.match(check(entry(1, ['one', 'two', 'three'])), /expected the parts Admin-panel 1\/2, Admin-panel 2\/2, got Admin-panel 1\/2/);
  assert.match(check(), /got none/);
  assert.match(checkParts('customer-guest', [entry(1, ['one', 'two']), entry(2, ['three'])]).join('\n'), /expected the parts customer-guest 1\/2/);
  // A file that only one machine sees still has to run.
  const wider = entry(2, ['three']);
  wider.inventory.push({ id: 'four', file: 'tests/four.e2e.ts', title: 'four' });
  assert.match(check(entry(1, ['one', 'two']), wider), /four\.e2e\.ts › four: ran 0 times/);
});

test('the real runner splits a suite, and the check reads what its parts left', () => {
  const app = path.join(root, 'frontend/customer-guest');
  mkdirSync(path.join(app, 'tests'), { recursive: true });
  for (const file of ['e2e-parts.mjs', 'e2e-part.mjs', 'e2e-parts-check.mjs']) {
    copyFileSync(path.join(frontend, file), path.join(root, 'frontend', file));
  }
  writeFileSync(path.join(root, 'frontend/e2e-times.json'), JSON.stringify({ 'customer-guest': { 'tests/slow.e2e.ts': 90, 'tests/a.e2e.ts': 40, 'tests/b.e2e.ts': 40 } }));
  symlinkSync(path.join(frontend, 'Admin-panel/node_modules'), path.join(app, 'node_modules'), 'dir');
  writeFileSync(path.join(app, 'package.json'), '{"type":"module"}');
  writeFileSync(path.join(app, 'e2e.config.ts'), "export default { tests: 'tests/**/*.e2e.ts', retries: 0, targets: [{ platform: 'web' }] };");
  const write = (name, body = '') => writeFileSync(path.join(app, `tests/${name}.e2e.ts`),
    `import { test } from 'e2e';\ntest('${name} works', async () => {${body}});\n`);
  for (const name of ['slow', 'a', 'b', 'added-later']) write(name);
  writeFileSync(path.join(app, 'tests/live.e2e.ts'), "import { test } from 'e2e';\ntest('live', { tags: ['live-model'] }, async () => { throw Error('CI ran a live test'); });\n");

  const reports = path.join(root, 'reports');
  const runPart = (part) => {
    const run = spawnSync(process.execPath, ['../e2e-part.mjs', `${part}/2`], { cwd: app, encoding: 'utf8' });
    mkdirSync(path.join(reports, `part-${part}`), { recursive: true });
    copyFileSync(path.join(app, '.e2e/part.json'), path.join(reports, `part-${part}/part.json`));
    return run;
  };
  const check = (...options) => spawnSync(process.execPath, ['frontend/e2e-parts-check.mjs', 'customer-guest', reports, ...options], { cwd: root, encoding: 'utf8' });

  const first = runPart(1);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(check().status, 1, 'one part of two is not the suite');
  const second = runPart(2);
  assert.equal(second.status, 0, second.stderr);
  const files = [1, 2].map((part) => JSON.parse(readFileSync(path.join(reports, `part-${part}/part.json`), 'utf8')).tests.map((ran) => ran.file).sort());
  assert.deepEqual(files, [['tests/slow.e2e.ts'], ['tests/a.e2e.ts', 'tests/added-later.e2e.ts', 'tests/b.e2e.ts']].map((names) => names.sort()));

  const passed = check();
  assert.equal(passed.status, 0, passed.stderr);
  assert.match(passed.stdout, /customer-guest: 4 tests in 2 parts/);

  const savedTimes = () => Object.keys(JSON.parse(readFileSync(path.join(root, 'frontend/e2e-times.json'), 'utf8'))['customer-guest']).sort();
  write('a', " throw Error('broken on purpose'); ");
  assert.notEqual(runPart(2).status, 0);
  const failed = check('--save-times');
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /tests\/a\.e2e\.ts › a works: failed/);
  assert.equal(savedTimes().length, 3, 'a red run saves no times');

  write('a');
  assert.equal(runPart(2).status, 0);
  assert.equal(check('--save-times').status, 0);
  assert.deepEqual(savedTimes(), ['tests/a.e2e.ts', 'tests/added-later.e2e.ts', 'tests/b.e2e.ts', 'tests/slow.e2e.ts']);
});
