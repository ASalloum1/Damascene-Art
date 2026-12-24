// Checks that the parts of one app's E2E suite ran every test exactly once, and prints
// what each part ran. CI runs it on the downloaded reports of the parts:
//
//   node frontend/e2e-parts-check.mjs Admin-panel <folder with the parts' reports>
//
// When the parts have become uneven, download a run's reports and add --save-times: it
// writes the seconds of each file to e2e-times.json, for you to commit.
//
//   gh run download <run id> --pattern 'e2e-Admin-panel-*' --dir <folder>
//   node frontend/e2e-parts-check.mjs Admin-panel <folder> --save-times
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkParts, partFile, partsTable, readTimes, timesFile } from './e2e-parts.mjs';

const [app, folder, option] = process.argv.slice(2);
const files = existsSync(folder) ? readdirSync(folder, { recursive: true }) : [];
const parts = files.filter((file) => path.basename(file) === path.basename(partFile))
  .map((file) => JSON.parse(readFileSync(path.join(folder, file), 'utf8')));

const table = partsTable(app, parts);
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n`);

const problems = checkParts(app, parts);
for (const problem of problems) console.error(`e2e-parts-check: ${problem}`);
if (problems.length) process.exitCode = 1;
else if (option === '--save-times') {
  const seconds = Object.entries(Object.assign({}, ...parts.map((entry) => entry.seconds))).sort(([a], [b]) => (a < b ? -1 : 1));
  writeFileSync(timesFile, `${JSON.stringify({ ...readTimes(), [app]: Object.fromEntries(seconds) }, null, 2)}\n`);
}
