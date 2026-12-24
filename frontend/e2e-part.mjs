// Runs one part of an app's E2E suite, the way CI splits it over several machines
// (e2e-parts.mjs). From frontend/Admin-panel or frontend/customer-guest:
//
//   npm run test:e2e:part -- 1/4          runs the first of four parts
//   npm run test:e2e:part -- 1/4 --plan   prints its files and starts nothing
//
// All files of a part share one seeded database, so a test must not count on what
// another file left behind. The store manager's runner has its own --part, because it
// gives every file a fresh database (store-manager-dashboard/scripts/e2e-isolated.js).
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { parsePart, partFile, readTimes, savePart, splitByTime } from './e2e-parts.mjs';

const appDir = process.cwd();
const cli = path.join(appDir, 'node_modules/e2e/dist/cli/bin.js');
const reportFile = path.join(appDir, '.e2e/report.json');
// Tests tagged live-model need the model login, which is on the owner's laptop (ADR 0027).
const selection = ['--exclude-tag', 'live-model'];

const [text, option, ...rest] = process.argv.slice(2);
if (rest.length || (option && option !== '--plan')) throw new Error('e2e-part: usage: e2e-part.mjs 1/4 [--plan]');
const { part, total } = parsePart(text);

const list = spawnSync(process.execPath, [cli, 'list', ...selection, '--reporter', 'json'], { encoding: 'utf8' });
if (list.status !== 0) throw new Error(`e2e-part: cannot list the tests: ${list.stderr}`);
const inventory = JSON.parse(list.stdout).pairs.filter((pair) => pair.kind === 'test' && pair.disposition === 'run');

const times = readTimes()[path.basename(appDir)] ?? {};
const files = splitByTime([...new Set(inventory.map((test) => test.file))], total, (file) => times[file])[part - 1];
console.log(`Part ${part} of ${total}: ${files.length} files\n${files.join('\n')}`);

if (!option) {
  // An earlier run's files must not stand in for this one's when it stops early.
  for (const file of [reportFile, path.join(appDir, partFile)]) rmSync(file, { force: true });
  const run = spawnSync(process.execPath, [cli, 'run', ...files, ...selection, '--reporter', 'list,junit'], { stdio: 'inherit' });
  process.exitCode = run.status ?? 1;
  savePart(appDir, { part, total, inventory, reports: [JSON.parse(readFileSync(reportFile, 'utf8')).run] });
}
