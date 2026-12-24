import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { list } from 'e2e/runner';
import { finalOutput, passingAttempt } from '../../e2e-evidence.mjs';
import { parsePart, readTimes, savePart, splitByTime } from '../../e2e-parts.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(appDir, 'node_modules/e2e/dist/cli/bin.js');
// --plan shows the selection and starts nothing. --part 1/3 runs the first of three parts,
// the way CI splits the suite over several machines (../../e2e-parts.mjs).
const { live, plan: planOnly, part: partText } = parseArgs({
  options: { live: { type: 'boolean' }, plan: { type: 'boolean' }, part: { type: 'string' } },
}).values;
assert.ok(!live || partText === undefined, 'the live tests run on one laptop, so --live takes no --part');
const part = partText === undefined ? undefined : parsePart(partText);
const selection = live ? ['--config', 'e2e.live.config.ts', '--tag', 'live-model'] : ['--exclude-tag', 'live-model'];
const listOptions = live ? { config: 'e2e.live.config.ts', tags: ['live-model'] } : { excludeTags: ['live-model'] };
const runId = randomUUID();
const finalRun = live && !planOnly;
const output = path.resolve(appDir, finalRun ? finalOutput : process.env.E2E_ISOLATED_OUTPUT || `.e2e/ci-isolated/${runId}`);
if (!finalRun) assert.ok(!existsSync(output), `refusing to replace existing run artifacts: ${output}`);
mkdirSync(output, { recursive: true });
const save = (name, value) => writeFileSync(path.join(output, name), `${JSON.stringify(value, null, 2)}\n`);
if (finalRun) save('coverage.json', { status: 'running' });
// What `e2e list` prints for these selectors, without a new process for each group.
async function collect([file, flag, pattern] = []) {
  const { pairs } = await list({
    cwd: appDir, ...listOptions, passWithNoTests: Boolean(live && !file), ...(file && { files: [file] }),
    ...(flag && { [flag === '--grep' ? 'grep' : 'grepInvert']: [new RegExp(pattern)] }),
  });
  return pairs.filter(pair => pair.disposition !== 'filtered');
}
const inventory = await collect();
save('inventory.json', inventory);
const business = inventory.filter(pair => pair.kind === 'test');
if (live && !business.length) {
  console.error('[manager-isolated] add a live-model test in tests-live/ before running final checks');
  process.exit(1);
}
assert.ok(business.length > 0, 'business test inventory must not be empty');
assert.ok(business.every(pair => pair.disposition === 'run'), 'the full inventory must not filter out tests');
const revocationTitle = 'revoked and logged-out authenticated WebSockets receive zero future private deliveries';
let revocationFile;
if (!live) {
  const revocation = business.filter(pair => pair.title === revocationTitle);
  assert.equal(revocation.length, 1, 'the credential-mutating revocation test must be isolated');
  revocationFile = revocation[0].file;
}
const escapedTitle = `^${revocationTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
const groups = [];
for (const file of [...new Set(business.map(pair => pair.file))].sort()) {
  const selectors = file === revocationFile ? [file, '--grep-invert', escapedTitle] : [file];
  groups.push({ selectors });
}
if (revocationFile) groups.push({ selectors: [revocationFile, '--grep', escapedTitle] });
const planned = new Map();
for (const [index, group] of groups.entries()) {
  group.name = `${String(index + 1).padStart(2, '0')}-${path.basename(group.selectors[0], '.e2e.ts')}`;
  group.expected = (await collect(group.selectors)).filter(pair => pair.kind === 'test');
  assert.ok(group.expected.length > 0, `empty invocation: ${group.name}`);
  for (const pair of group.expected) {
    assert.equal(pair.disposition, 'run');
    assert.ok(!planned.has(pair.id), `duplicate planned test: ${pair.file} / ${pair.title}`);
    planned.set(pair.id, pair);
  }
  group.database = path.join(tmpdir(), `damascene-manager-${runId}-${index + 1}.sqlite`);
  group.output = path.join(output, group.name);
}
assert.deepEqual([...planned.keys()].sort(), business.map(pair => pair.id).sort(), 'isolated plan must cover every business test exactly once');
const times = readTimes()['store-manager-dashboard'];
const ownGroups = part ? splitByTime(groups, part.total, group => times[group.selectors[0]])[part.part - 1] : groups;
const ownTests = ownGroups.flatMap(group => group.expected);
save('plan.json', ownGroups);
console.log(`Isolated manager plan: ${business.length} business tests in ${groups.length} fresh-database invocations; ${output}`);
if (part) console.log(`Part ${partText}: ${ownTests.length} of these tests in ${ownGroups.length} invocations: ${ownGroups.map(group => group.name).join(', ')}`);
if (planOnly) process.exit(0);

let failed = false;
const executed = new Map();
const runs = [];
const reports = [];
for (const group of ownGroups) {
  console.log(`\n[manager-isolated] ${group.name}: ${group.expected.length} business tests, database ${group.database}`);
  const result = spawnSync(process.execPath, [cli, 'run', ...group.selectors, ...selection,
    ...(live ? [] : ['--strict-cache']), '--retries', '0', '--reporter', 'list,junit', '--output', group.output], {
    cwd: appDir,
    env: { ...process.env, E2E_DATABASE_PATH: group.database },
    stdio: 'inherit',
  });
  const entry = { name: group.name, exitCode: result.status, signal: result.signal, error: result.error?.message, report: path.join(group.output, 'report.json') };
  runs.push(entry);
  if (result.status !== 0) failed = true;
  try {
    const report = JSON.parse(readFileSync(entry.report, 'utf8')).run;
    reports.push(report);
    entry.vcs = report.vcs;
    entry.usage = report.usage;
    entry.setupExecutions = report.results.filter(test => test.selected && test.kind === 'setup').map(test => ({ id: test.id, status: test.status }));
    const selected = report.results.filter(test => test.selected && test.kind === 'test');
    assert.deepEqual(selected.map(test => test.id).sort(), group.expected.map(test => test.id).sort(), `executed selection differs: ${group.name}`);
    for (const test of selected) {
      assert.ok(!executed.has(test.id), `duplicate execution: ${test.testId}`);
      executed.set(test.id, { id: test.id, file: test.file, title: test.titlePath, status: test.status, report: entry.report });
      if (test.status !== 'passed' || !passingAttempt(report, test)) failed = true;
    }
    if (entry.setupExecutions.some(test => test.status !== 'passed')) failed = true;
  } catch (error) {
    entry.verificationError = error.message;
    failed = true;
  }
  const appLog = path.join(appDir, '.e2e/logs/app.log');
  if (existsSync(appLog) && existsSync(group.output)) copyFileSync(appLog, path.join(group.output, 'app.log'));
  save('runs.json', runs);
}
const missing = ownTests.filter(pair => !executed.has(pair.id)).map(pair => ({ id: pair.id, file: pair.file, title: pair.title }));
if (missing.length > 0) failed = true;
const summary = {
  status: failed ? 'failed' : 'passed', part: partText, expectedBusinessTests: ownTests.length,
  executedBusinessTests: executed.size, missing, business: [...executed.values()], runs,
};
save('coverage.json', summary);
if (part) savePart(appDir, { ...part, inventory: business, reports });
console.log(`\n[manager-isolated] ${summary.status}: ${executed.size}/${ownTests.length} unique business tests; coverage ${path.join(output, 'coverage.json')}`);
process.exit(failed ? 1 : 0);
