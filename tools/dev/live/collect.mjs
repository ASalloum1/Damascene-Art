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
  const { chatbot, visualSearch, scene } = layout.services;
  const sources = {
    backend: [layout.backend.envFile, () => laravelDefaults(path.join(layout.backend.dir, 'config/services.php'))],
    chatbot: [chatbot.envFile, () => codeDefaults(chatbot)],
    'visual-search': [visualSearch.envFile, () => codeDefaults(visualSearch)],
    'scene-generation': [scene.envFile, () => codeDefaults(scene)],
  };
  return Object.fromEntries(Object.entries(SETTING_NAMES).map(([part, names]) => {
    const [envFile, defaults] = sources[part];
    const fromFile = readEnvFile(envFile).values;
    const fromCode = defaults();
    return [part, Object.fromEntries(names.map((name) => [name, env[name] ?? fromFile.get(name) ?? fromCode[name]])
      .filter(([, value]) => value !== undefined && value !== ''))];
  }));
}

// Each AI service's own /health answer; report.mjs shows only allowlisted fields of it.
async function serviceHealth(layout) {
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

export async function collectRound({ layout, live, round, env, inputs, notRunReason, stoppedReason, redact }) {
  const e2eDir = path.join(layout.frontendDir, 'customer-guest/.e2e/live');

  const logs = {};
  mkdirSync(path.join(round.dir, 'logs'), { recursive: true });
  for (const name of AI_PARTS) {
    const file = path.join(layout.stateDir, 'logs', `${name}.log`);
    logs[name] = existsSync(file) ? redact(readFileSync(file, 'utf8')) : '';
    writeFileSync(path.join(round.dir, 'logs', `${name}.log`), logs[name]);
  }

  const run = readJson(path.join(e2eDir, 'report.json'))?.run ?? null;
  const facts = {
    round: round.stamp,
    startedAt: round.startedAt,
    commit: { sha: gitCommit(layout.root), dirty: hasUncommittedChanges(layout.root) },
    settings: partSettings(layout, env),
    services: await serviceHealth(layout),
    base: readJson(live.base.manifest),
    inputs,
    logs,
    notes: readLines(path.join(round.dir, 'notes.jsonl')),
    testSources: testSources(path.join(layout.frontendDir, 'customer-guest/tests-live')),
    run,
    notRunReason,
    stoppedReason,
  };
  const report = path.join(round.dir, 'report.md');
  writeFileSync(report, redact(renderReport(facts)));

  // After the report, so a failed copy cannot cost it.
  if (roundRun(run, round.startedAt)) {
    try {
      copyRedacted(e2eDir, path.join(round.dir, 'e2e'), redact);
    } catch (error) {
      console.error(`✗ collectRound: copying e2e's output failed (${error.message}); it is still in ${e2eDir}`);
    }
  }
  return report;
}
