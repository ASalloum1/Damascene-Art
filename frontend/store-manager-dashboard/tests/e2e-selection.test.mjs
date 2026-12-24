import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { finalOutput } from '../../e2e-evidence.mjs';
import { checkParts } from '../../e2e-parts.mjs';

const app = path.resolve(import.meta.dirname, '..');

test('manager CI and laptop select disjoint tests with separate database paths', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'manager-selection-'));
  const cwd = path.join(root, 'manager');
  mkdirSync(cwd);
  for (const file of ['e2e-evidence.mjs', 'e2e-parts.mjs', 'e2e-times.json']) copyFileSync(path.join(app, '..', file), path.join(root, file));
  for (const dir of ['scripts', 'tests', 'tests-live']) mkdirSync(path.join(cwd, dir));
  symlinkSync(path.join(app, 'node_modules'), path.join(cwd, 'node_modules'), 'dir');
  for (const file of ['package.json', 'scripts/e2e-isolated.js', 'e2e.live.config.ts']) {
    copyFileSync(path.join(app, file), path.join(cwd, file));
  }
  const write = (file, content) => writeFileSync(path.join(cwd, file), content);
  const read = file => JSON.parse(readFileSync(path.join(cwd, file), 'utf8'));
  // A tools-only target (e2e docs/reference/config.mdx) needs no app or model here.
  write('e2e.config.ts', "export default { tests: 'tests/**/*.e2e.ts', targets: [{ platform: 'web' }] };");
  write('tests/staff-sessions.setup.e2e.ts', "import { test } from 'e2e';");
  write('tests/security.e2e.ts', `
    import { test } from 'e2e';
    test('ordinary', async () => {});
    test('revoked and logged-out authenticated WebSockets receive zero future private deliveries', async () => {});
    test('excluded in CI', { tags: ['live-model'] }, async () => { throw Error('CI ran live test'); });
  `);
  const empty = spawnSync('npm', ['run', 'test:e2e:final'], { cwd, encoding: 'utf8' });
  assert.notEqual(empty.status, 0);
  assert.match(empty.stderr, /add a live-model test in tests-live/);
  for (const name of ['orders', 'stock']) {
    write(`tests-live/${name}.e2e.ts`, `
      import { describe, test } from 'e2e';
      describe('workflow', { serial: true, tags: ['live-model'] }, () => {
        test('${name}', async () => {});
        test('finish ${name}', async () => {});
      });
      test('untagged', async () => { throw Error('missing tag filter'); });
    `);
  }
  const run = (script, output = 'ci', ...args) => execFileSync('npm', ['run', script, '--', ...args], {
    cwd, env: { ...process.env, E2E_ISOLATED_OUTPUT: output }, encoding: 'utf8',
  });
  run('test:e2e:ci');
  const ci = read('ci/coverage.json');
  assert.equal(ci.executedBusinessTests, 2);
  assert.equal(ci.runs.length, 2);
  // CI runs the same groups in parts: each on one machine, with its own database.
  const parts = [1, 2].map(part => {
    run('test:e2e:ci', `ci-${part}`, '--part', `${part}/2`);
    assert.equal(read(`ci-${part}/coverage.json`).status, 'passed');
    return read('.e2e/part.json');
  });
  assert.deepEqual(parts.map(part => part.tests.length), [1, 1]);
  assert.deepEqual(checkParts('manager', parts), []);
  assert.notDeepEqual(checkParts('manager', [parts[0], { ...parts[1], tests: [] }]), []);
  run('test:e2e:final');
  const final = read(path.join(finalOutput, 'coverage.json'));
  assert.deepEqual(final.business.map(row => row.title.at(-1)), ['orders', 'finish orders', 'stock', 'finish stock']);
  const plan = [...read('ci/plan.json'), ...read(path.join(finalOutput, 'plan.json'))];
  assert.equal(new Set(plan.map(group => group.database)).size, 4);
});
