// Gathers what a round produced into its folder (outside the repository) and writes report.md
// from it: e2e's own report and traces, the services' logs and health, the dataset manifest,
// the staged inputs, and the facts tests recorded. Everything written passes through `redact`.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildParts } from '../parts.mjs';
import { renderReport } from './report.mjs';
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

// Lines in the live tests that would answer a request in place of the real stack.
const STAND_IN = /\b(browser\.route|\.fulfill|browser\.unroute)\s*\(/;

function findStandIns(testsDir) {
  return readdirSync(testsDir, { recursive: true })
    .map(String)
    .filter((file) => /\.(ts|mjs|js)$/.test(file))
    .flatMap((file) => readFileSync(path.join(testsDir, file), 'utf8').split('\n')
      .map((text, index) => ({ file: `tests-live/${file}`, line: index + 1, text }))
      .filter((hit) => STAND_IN.test(hit.text)));
}

function git(layout, args) {
  return execFileSync('git', args, { cwd: layout.root, encoding: 'utf8' }).trim();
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

function agentModel(results) {
  for (const result of results ?? []) {
    for (const attempt of result.attempts ?? []) {
      const step = (attempt.steps ?? []).find((candidate) => candidate.model?.provider);
      if (step) return `${step.model.provider}/${step.model.model}`;
    }
  }
  return null;
}

export async function collectRound({ layout, live, round, inputs, notRun, redact }) {
  const e2eDir = path.join(layout.frontendDir, 'customer-guest/.e2e/live');

  const logs = {};
  mkdirSync(path.join(round.dir, 'logs'), { recursive: true });
  for (const name of AI_PARTS) {
    const file = path.join(layout.stateDir, 'logs', `${name}.log`);
    logs[name] = existsSync(file) ? redact(readFileSync(file, 'utf8')) : '';
    writeFileSync(path.join(round.dir, 'logs', `${name}.log`), logs[name]);
  }

  // A report.json older than the round is an earlier run's: this round's tests wrote none.
  const run = readJson(path.join(e2eDir, 'report.json'))?.run;
  const fresh = run && new Date(run.startedAt) >= new Date(round.startedAt);
  if (!notRun && !fresh) notRun = 'e2e wrote no report for this round (see e2e.log)';
  const results = notRun ? [] : run.results;
  if (fresh) cpSync(e2eDir, path.join(round.dir, 'e2e'), { recursive: true });
  const facts = {
    round: round.stamp,
    commit: { sha: git(layout, ['rev-parse', 'HEAD']), dirty: git(layout, ['status', '--porcelain']) !== '' },
    services: await serviceHealth(layout),
    agentModel: agentModel(results),
    base: readJson(live.base.manifest),
    inputs,
    logs,
    notes: readLines(path.join(round.dir, 'notes.jsonl')),
    standIns: findStandIns(path.join(layout.frontendDir, 'customer-guest/tests-live')),
    results,
    notRun,
  };
  const report = path.join(round.dir, 'report.md');
  writeFileSync(report, redact(renderReport(facts)));
  return report;
}
