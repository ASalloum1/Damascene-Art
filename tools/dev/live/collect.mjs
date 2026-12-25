// Gathers what a round produced into its folder (outside the repository) and writes report.md
// from it: the services' logs and health, the dataset manifest, the staged inputs, the facts
// tests recorded, then a copy of e2e's own output. Text passes through `redact`; screenshots,
// videos and traces are copied as they are (they hold what the browser saw, and the services'
// keys stay on the servers).
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { codeDefaults } from '../checks/python.mjs';
import { readEnvFile } from '../env-file.mjs';
import { buildParts } from '../parts.mjs';
import { SETTING_NAMES, renderReport, roundRun } from './report.mjs';
import { gitCommit } from './dataset.mjs';
import { AI_PARTS } from './services.mjs';

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readLines(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

// The live tests' sources, which report.mjs searches for network stand-ins.
function testSources(testsDir) {
  return readdirSync(testsDir, { recursive: true })
    .map(String)
    .filter((file) => /\.(ts|mjs|js)$/.test(file))
    .map((file) => ({ file: `tests-live/${file}`, text: readFileSync(path.join(testsDir, file), 'utf8') }));
}

function hasUncommittedChanges(root) {
  return execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim() !== '';
}

// The defaults config/services.php gives its env() settings.
function laravelDefaults(file) {
  const defaults = {};
  for (const match of readFileSync(file, 'utf8').matchAll(/env\('([A-Z0-9_]+)',\s*'?([^)']*)'?\)/g)) defaults[match[1]] = match[2];
  return defaults;
}

// Each part's allowlisted settings as it resolves them: the round's environment (which the
// launcher passes on and which wins over .env in Laravel and pydantic), else its .env, else the
// default in its code. Only names in SETTING_NAMES are read.
function partSettings(layout, env) {
  const { chatbot, visualSearch, scene, mosaic } = layout.services;
  const sources = {
    backend: [layout.backend.envFile, () => laravelDefaults(path.join(layout.backend.dir, 'config/services.php'))],
    chatbot: [chatbot.envFile, () => codeDefaults(chatbot)],
    'visual-search': [visualSearch.envFile, () => codeDefaults(visualSearch)],
    'scene-generation': [scene.envFile, () => codeDefaults(scene)],
    'mosaic-restore': [mosaic.envFile, () => codeDefaults(mosaic)],
  };
  return Object.fromEntries(Object.entries(SETTING_NAMES).map(([part, names]) => {
    const [envFile, defaults] = sources[part];
    const fromFile = readEnvFile(envFile).values;
    const fromCode = defaults();
    return [part, Object.fromEntries(names.map((name) => [name, env[name] ?? fromFile.get(name) ?? fromCode[name]])
      .filter(([, value]) => value !== undefined && value !== ''))];
  }));
}

// Each AI service's own /health answer; report.mjs shows only allowlisted fields of it. The
// round asks while the stack is up, since the report is written after it stops.
export async function serviceHealth(layout) {
  const parts = buildParts(layout).filter((part) => AI_PARTS.includes(part.name));
  return Object.fromEntries(await Promise.all(parts.map(async (part) => {
    try {
      const response = await fetch(part.url, { signal: AbortSignal.timeout(5000) });
      return [part.name, await response.json()];
    } catch {
      return [part.name, null];
    }
  })));
}

const TEXT_FILE = /\.(json|jsonl|md|txt|log|html|xml|yaml|yml|csv)$/i;

// e2e's output folder, with every text file redacted on the way. Saved sign-in sessions (their
// cookies) are left out: they are credentials, not evidence.
function copyRedacted(from, to, redact) {
  for (const relative of readdirSync(from, { recursive: true }).map(String)) {
    const source = path.join(from, relative);
    const target = path.join(to, relative);
    if (relative.split(path.sep)[0] === 'sessions' || statSync(source).isDirectory()) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    if (TEXT_FILE.test(relative)) writeFileSync(target, redact(readFileSync(source, 'utf8')));
    else copyFileSync(source, target);
  }
}

// The AI services' logs of this round's run, redacted into the round folder. A log older than
// the round belongs to an earlier `npm run dev` and is left out, so it is not counted twice.
export function saveServiceLogs({ stateDir, dir, startedAt, redact }) {
  mkdirSync(path.join(dir, 'logs'), { recursive: true });
  return Object.fromEntries(AI_PARTS.map((name) => {
    const file = path.join(stateDir, 'logs', `${name}.log`);
    const ofThisRun = existsSync(file) && statSync(file).mtime >= new Date(startedAt);
    const text = ofThisRun ? redact(readFileSync(file, 'utf8')) : '';
    writeFileSync(path.join(dir, 'logs', `${name}.log`), text);
    return [name, text];
  }));
}

// The scene log of every round folder, `null` where none was saved.
export function sceneLogs(roundsDir) {
  return readdirSync(roundsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((round) => {
      const file = path.join(roundsDir, round, 'logs', 'scene-generation.log');
      return { round, log: existsSync(file) ? readFileSync(file, 'utf8') : null };
    });
}

// The e2e reports a --serve round's hand runs left: one folder per run under `serveDir` (the
// --output of the printed command), and `defaultDir` for a run made without it.
export function handRuns({ serveDir, defaultDir, startedAt }) {
  const named = existsSync(serveDir) ? readdirSync(serveDir).sort().map((name) => ({ name, dir: path.join(serveDir, name) })) : [];
  return [...named, { name: 'default output', dir: defaultDir }]
    .map((hand) => ({ ...hand, run: roundRun(readJson(path.join(hand.dir, 'report.json'))?.run ?? null, startedAt) }))
    .filter((hand) => hand.run);
}

// Where a --serve round's runs write their output, one folder per run, inside the customer app.
export const serveOutput = (stamp) => `.e2e/live-serve/${stamp}`;

export async function collectRound({ layout, live, round, env, inputs, services, serve, notRunReason, stoppedReason, redact }) {
  const appDir = path.join(layout.frontendDir, 'customer-guest');
  const e2eDir = path.join(appDir, '.e2e/live');
  const logs = saveServiceLogs({ stateDir: layout.stateDir, dir: round.dir, startedAt: round.startedAt, redact });

  const run = serve ? null : readJson(path.join(e2eDir, 'report.json'))?.run ?? null;
  const runs = serve
    ? handRuns({ serveDir: path.join(appDir, serveOutput(round.stamp)), defaultDir: e2eDir, startedAt: round.startedAt })
    : undefined;
  const facts = {
    round: round.stamp,
    startedAt: round.startedAt,
    commit: { sha: gitCommit(layout.root), dirty: hasUncommittedChanges(layout.root) },
    settings: partSettings(layout, env),
    services,
    base: readJson(live.base.manifest),
    inputs,
    logs,
    spend: sceneLogs(live.roundsDir),
    notes: readLines(path.join(round.dir, 'notes.jsonl')),
    testSources: testSources(path.join(layout.frontendDir, 'customer-guest/tests-live')),
    run,
    handRuns: runs,
    notRunReason,
    stoppedReason,
  };
  const report = path.join(round.dir, 'report.md');
  writeFileSync(report, redact(renderReport(facts)));

  // After the report, so a failed copy cannot cost it.
  const outputs = runs
    ? runs.map((hand) => ({ from: hand.dir, to: path.join(round.dir, 'e2e', hand.name) }))
    : roundRun(run, round.startedAt) ? [{ from: e2eDir, to: path.join(round.dir, 'e2e') }] : [];
  for (const { from, to } of outputs) {
    try {
      copyRedacted(from, to, redact);
    } catch (error) {
      console.error(`✗ collectRound: copying e2e's output failed (${error.message}); it is still in ${from}`);
    }
  }
  return report;
}
