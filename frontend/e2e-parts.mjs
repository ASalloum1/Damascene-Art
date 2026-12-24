// CI runs each app's E2E suite in parts, one GitHub machine per part. This file
// says which files a part runs, and checks afterwards that the parts together ran
// every test exactly once.
//
// The files are shared out by the seconds they took in an earlier CI run
// (e2e-times.json, refreshed by e2e-parts-check.mjs). Old times only make the parts
// uneven: a test file without a time still gets a part.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// What a part leaves for the check, in the app's folder.
export const partFile = '.e2e/part.json';
export const timesFile = path.join(import.meta.dirname, 'e2e-times.json');
export const readTimes = () => JSON.parse(readFileSync(timesFile, 'utf8'));

// "2/4" is the second of four parts.
export function parsePart(text) {
  const [, part, total] = /^(\d+)\/(\d+)$/.exec(text)?.map(Number) ?? [];
  if (!(part >= 1 && part <= total)) throw new Error(`parsePart: name the part like 1/3, not ${text}`);
  return { part, total };
}

// Every machine calls this with the same list and gets the same parts. The longest
// goes first, each to the part with the least time so far. What has no time yet comes
// last, so a new test file moves no other file to another part.
export function splitByTime(items, total, secondsOf) {
  const timed = items.filter((item) => secondsOf(item)).sort((a, b) => secondsOf(b) - secondsOf(a));
  const average = timed.reduce((sum, item) => sum + secondsOf(item), 0) / timed.length || 1;
  const parts = Array.from({ length: total }, () => ({ seconds: 0, items: new Set() }));
  for (const item of [...timed, ...items.filter((entry) => !secondsOf(entry))]) {
    const lightest = parts.reduce((a, b) => (b.seconds < a.seconds ? b : a));
    lightest.items.add(item);
    lightest.seconds += secondsOf(item) || average;
  }
  if (parts.some((part) => !part.items.size)) throw new Error(`splitByTime: ${items.length} files cannot fill ${total} parts`);
  return parts.map((part) => items.filter((item) => part.items.has(item)));
}

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);
const span = (run) => Date.parse(run.finishedAt) - Date.parse(run.startedAt);

// `inventory` is every test of the suite, `reports` the report.json runs of this part.
export function savePart(appDir, { part, total, inventory, reports }) {
  const seconds = {};
  const tests = [];
  for (const run of reports) {
    const ran = run.results.filter((test) => test.selected && test.kind === 'test');
    tests.push(...ran);
    const files = new Set(ran.map((test) => test.file));
    for (const file of files) {
      // A run of one file, the store manager's way, costs its own stack start too.
      const ms = files.size === 1 ? span(run)
        : sum(ran.filter((test) => test.file === file).flatMap((test) => test.attempts).map((attempt) => attempt.durationMs));
      seconds[file] = (seconds[file] ?? 0) + Math.ceil(ms / 1000);
    }
  }
  mkdirSync(path.join(appDir, path.dirname(partFile)), { recursive: true });
  writeFileSync(path.join(appDir, partFile), JSON.stringify({
    app: path.basename(appDir),
    part,
    total,
    minutes: sum(reports.map(span)) / 60_000,
    seconds,
    inventory: inventory.map(({ id, file, title }) => ({ id, file, title })),
    tests: tests.map(({ id, file, titlePath, status }) => ({ id, file, title: titlePath.at(-1), status })),
  }));
}

// `parts` are the part files of one app. Returns what is wrong, empty when every test
// that any machine listed ran on exactly one of them and passed.
export function checkParts(app, parts) {
  const problems = [];
  const total = parts[0]?.total ?? 0;
  const present = parts.map((entry) => `${entry.app} ${entry.part}/${entry.total}`).sort();
  const expected = Array.from({ length: total }, (_, index) => `${app} ${index + 1}/${total}`).sort();
  if (!total || present.join() !== expected.join()) {
    problems.push(`expected the parts ${expected.join(', ') || `of ${app}`}, got ${present.join(', ') || 'none'}`);
  }
  const listed = new Map(parts.flatMap((entry) => entry.inventory).map((test) => [test.id, test]));
  const ran = Map.groupBy(parts.flatMap((entry) => entry.tests), (test) => test.id);
  if (!listed.size) problems.push('no part listed a test');
  for (const [id, { file, title }] of new Map([...listed, ...[...ran].map(([key, [test]]) => [key, test])])) {
    const runs = ran.get(id) ?? [];
    if (!listed.has(id)) problems.push(`${file} › ${title}: ran, but no part listed it`);
    else if (runs.length !== 1) problems.push(`${file} › ${title}: ran ${runs.length} times`);
    else if (runs[0].status !== 'passed') problems.push(`${file} › ${title}: ${runs[0].status}`);
  }
  return problems;
}

export function partsTable(app, parts) {
  const row = (name, entries) => `| ${name} | ${sum(entries.map((entry) => new Set(entry.tests.map((test) => test.file)).size))} `
    + `| ${sum(entries.map((entry) => entry.tests.length))} | ${sum(entries.map((entry) => entry.minutes)).toFixed(1)} |`;
  return [
    `### ${app}: ${new Set(parts.flatMap((entry) => entry.inventory).map((test) => test.id)).size} tests in ${parts.length} parts`,
    '',
    '| Part | Files | Tests | Minutes |',
    '| --- | ---: | ---: | ---: |',
    ...[...parts].sort((a, b) => a.part - b.part).map((entry) => row(`${entry.part} of ${entry.total}`, [entry])),
    row('All', parts),
    '',
  ].join('\n');
}
