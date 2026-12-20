import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { finalOutput, passingAttempt } from '../../frontend/e2e-evidence.mjs';
import { createLayout } from './layout.mjs';

const { apps } = createLayout({ root: process.cwd() });
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function changedApps(commit) {
  const dirs = Object.values(apps).map(app => path.relative(process.cwd(), app.dir));
  const files = git('diff', '--name-only', '--no-renames', '-z', `origin/sandbox...${commit}`,
    '--', ...dirs.map(dir => `${dir}/src`)).split('\0');
  return dirs.filter(dir => files.some(file => file.startsWith(`${dir}/src/`)));
}

const cell = value => value.replaceAll('|', '\\|').replace(/[\x00-\x1f]/g, ' ');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
class EvidenceError extends Error {}

function modelEvents(run, result) {
  const attempt = passingAttempt(run, result);
  if (!attempt) return 0;
  return attempt.steps.filter(step => step.kind === 'agent')
    .flatMap(step => step.events).filter(event => event.kind === 'model').length;
}

function finalReports(dir) {
  const output = path.join(dir, finalOutput);
  if (path.resolve(dir) !== apps.store.dir) return [path.join(output, 'report.json')];
  // Only the groups reconciled by the latest live run. Old output may still exist.
  const { status, runs } = read(path.join(output, 'coverage.json'));
  if (status !== 'passed') throw new EvidenceError('manager live run failed or incomplete');
  return runs.map(({ name }) => {
    if (!/^\d+-[^/]+$/.test(name)) throw new EvidenceError('invalid manager group');
    return path.join(output, name, 'report.json');
  });
}

function checkedRun(file, commit) {
  const { run } = read(file);
  if (run.vcs?.commit !== commit) throw new EvidenceError('report commit does not match');
  if (run.vcs.dirty !== false) throw new EvidenceError('report is dirty or missing clean status');
  if (run.status !== 'passed' || run.exitCode !== 0) throw new EvidenceError('final run failed or incomplete');
  if (!Number.isSafeInteger(run.usage?.modelTokens) || run.usage.modelTokens < 0) throw new EvidenceError('invalid modelTokens');
  return run;
}

function evidence(dir, commit) {
  const names = [];
  let events = 0;
  let tokens = 0;
  for (const file of finalReports(dir)) {
    const run = checkedRun(file, commit);
    tokens += run.usage.modelTokens;
    for (const result of run.results) {
      if (result.kind !== 'test' || result.selected !== true || result.status !== 'passed' ||
          !Array.isArray(result.tags) || !result.tags.includes('live-model')) continue;
      const calls = modelEvents(run, result);
      if (calls) names.push(cell(result.titlePath.join(' › ')));
      events += calls;
    }
  }
  if (!events) throw new EvidenceError('zero model events in passing live-model tests');
  return `| ${path.basename(dir)} | ${names.join('<br>')} | ${events} | ${tokens} |`;
}

function check(branch, commit) {
  const dirs = changedApps(commit);
  if (!dirs.length) return;
  const exception = process.env.LIVE_MODEL_EXCEPTION ?? '';
  const reason = exception.slice(branch.length + 1).trim();
  if (branch && exception.startsWith(`${branch}:`) && reason && !/[\x00-\x1f]/.test(reason)) {
    console.log(`Include in the PR: owner-approved live-model exception for ${branch} (${commit}), ${reason}`);
    return;
  }
  const rows = [];
  for (const dir of dirs) {
    try {
      rows.push(evidence(dir, commit));
    } catch (error) {
      const reason = error instanceof EvidenceError ? error.message : 'missing or invalid final report';
      console.error(`pre-push: ${branch} (${commit}) ${dir}: ${reason}. Run npm --prefix ${dir} run test:e2e:final`);
      process.exitCode = 1;
    }
  }
  if (rows.length === dirs.length) {
    console.log(`### Live E2E evidence for ${branch} (${commit})\n\n| App | Live tests | model events | modelTokens |\n| --- | --- | ---: | ---: |`);
    console.log(rows.join('\n'));
  }
}

try {
  if (process.argv.includes('--pre-push')) {
    for (const line of readFileSync(0, 'utf8').trim().split('\n')) {
      const [, commit, remote] = line.split(' ');
      if (remote?.startsWith('refs/heads/') && !/^0+$/.test(commit)) {
        check(remote.slice('refs/heads/'.length), commit);
      }
    }
  } else {
    check(git('branch', '--show-current'), git('rev-parse', 'HEAD'));
  }
} catch {
  console.error('pre-push: cannot compare the pushed commit with origin/sandbox. Fetch origin/sandbox and retry.');
  process.exitCode = 1;
}
