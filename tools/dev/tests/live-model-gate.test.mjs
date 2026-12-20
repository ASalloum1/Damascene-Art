import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { finalOutput } from '../../../frontend/e2e-evidence.mjs';
import { makeFixture, write } from './fixture.mjs';

const hooks = path.resolve(import.meta.dirname, '../../git-hooks');

function branch(...files) {
  const { root } = makeFixture();
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !name.startsWith('GIT_') && name !== 'LIVE_MODEL_EXCEPTION'));
  Object.assign(env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });
  const git = (...args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'feature');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('init', '-q', '--bare', 'remote.git');
  git('commit', '-qm', 'base', '--allow-empty');
  git('update-ref', 'refs/remotes/origin/sandbox', 'HEAD');
  for (const file of files) write(root, file, 'change');
  git('add', '--', ...files);
  git('commit', '-qm', 'change');
  const commit = git('rev-parse', 'HEAD');
  function push(refs = ['feature'], exception = '') {
    const result = spawnSync('git', ['-c', `core.hooksPath=${hooks}`, 'push', 'remote.git', ...refs], {
      cwd: root, env: { ...env, LIVE_MODEL_EXCEPTION: exception }, encoding: 'utf8',
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }
  return { root, git, commit, push };
}

test('a push changing an app without evidence names the app and recovery command', () => {
  const { push } = branch('frontend/customer-guest/src/page.jsx');
  const blocked = push();
  assert.notEqual(blocked.status, 0, blocked.output);
  assert.match(blocked.output, /customer-guest.*npm .*test:e2e:final/);
});

test('an exception needs the exact destination branch and a printable reason for the PR', () => {
  const { push } = branch('frontend/customer-guest/src/page.jsx');
  for (const invalid of ['feature:   ', 'other:approved', 'approved']) {
    assert.notEqual(push(['feature'], invalid).status, 0);
  }
  const multiple = push(['feature', 'feature:another'], 'feature:owner approved outage');
  assert.notEqual(multiple.status, 0);
  assert.match(multiple.output, /another .*missing or invalid final report/);
  const approved = push(['feature'], 'feature:owner approved outage');
  assert.equal(approved.status, 0, approved.output);
  assert.match(approved.output, /PR.*feature.*owner approved outage/);
});

test('manager coverage counts only this final run and checks every isolated report', () => {
  const app = 'store-manager-dashboard';
  const { root, commit, push } = branch(`frontend/${app}/src/panel.jsx`);
  const runs = [{ name: '01-orders' }, { name: '02-stock' }];
  const first = report(commit);
  save(root, app, first, '01-orders/report.json');
  save(root, app, first, '03-old/report.json');
  save(root, app, { status: 'passed', runs }, 'coverage.json');
  assert.notEqual(push().status, 0);
  save(root, app, report('stale'), '02-stock/report.json');
  assert.notEqual(push().status, 0);
  save(root, app, first, '02-stock/report.json');
  save(root, app, { status: 'failed', runs }, 'coverage.json');
  assert.notEqual(push().status, 0);
  save(root, app, { status: 'passed', runs }, 'coverage.json');
  const result = push();
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /store-manager-dashboard .*\| 4 \| 2468/);
});

test('stale, dirty, incomplete and replay-only evidence cannot authorize a push', () => {
  const { root, commit, push, git } = branch('frontend/customer-guest/src/page.jsx');
  const data = report(commit);
  const { run } = data;
  const [live] = run.results;
  const replay = { ...live, attempts: [{ status: 'passed', steps: [live.attempts[0].steps[1]] }] };
  for (const [invalid, reason] of [
    [{ vcs: { commit: git('rev-parse', 'HEAD^'), dirty: false } }, /commit/],
    [{ vcs: { commit, dirty: true } }, /dirty/],
    [{ vcs: { commit } }, /dirty/],
    [{ status: 'failed', exitCode: 1 }, /failed/],
    [{ results: [replay, { ...live, tags: ['other'] }, { ...live, status: 'failed' }] }, /zero model events/],
  ]) {
    save(root, 'customer-guest', { run: { ...run, ...invalid } });
    const result = push();
    assert.notEqual(result.status, 0, result.output);
    assert.match(result.output, reason);
  }
  write(root, `frontend/customer-guest/${finalOutput}/report.json`, '{ "private text"');
  const broken = push();
  assert.notEqual(broken.status, 0);
  assert.doesNotMatch(broken.output, /private text/);
});

test('each changed app needs evidence for the actual outgoing ref, including non-HEAD pushes', () => {
  const { root, commit, git, push } = branch('frontend/customer-guest/src/a.js', 'frontend/Admin-panel/src/b.js');
  save(root, 'customer-guest', report(commit));
  const partial = push();
  assert.notEqual(partial.status, 0);
  assert.match(partial.output, /Admin-panel/);
  assert.doesNotMatch(partial.output, /customer-guest/);
  git('switch', '-qc', 'docs', 'origin/sandbox');
  write(root, 'frontend/Admin-panel/src-other/example', 'outside src');
  git('add', 'frontend/Admin-panel/src-other');
  git('commit', '-qm', 'non-ui');
  const docs = push(['docs']);
  assert.equal(docs.status, 0, docs.output);
  save(root, 'Admin-panel', report(git('rev-parse', 'HEAD')));
  const wrong = push(['feature']);
  assert.notEqual(wrong.status, 0, wrong.output);
  save(root, 'Admin-panel', report(commit));
  const correct = push(['feature']);
  assert.equal(correct.status, 0, correct.output);
  assert.match(correct.output, /customer-guest/);
  assert.match(correct.output, /Admin-panel/);
});

test('serial tests count only the matching member of the passing group', () => {
  const { root, commit, push } = branch('frontend/Admin-panel/src/page.jsx');
  const data = report(commit);
  const [live] = data.run.results;
  const [attempt] = live.attempts;
  Object.assign(live, { serialGroupId: 'group', testId: 'photo', attempts: [] });
  data.run.serialGroups = [{ id: 'group', attempts: [{ status: 'passed', members: [
    { status: 'passed', steps: [], testId: 'other' }, { ...attempt, testId: 'photo' },
  ] }] }];
  save(root, 'Admin-panel', data);
  const result = push();
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /\| 2 \| 1234/);
});

function report(commit) {
  return { run: {
    status: 'passed', exitCode: 0, vcs: { commit, dirty: false }, usage: { modelTokens: 1234 },
    results: [{
      kind: 'test', selected: true, titlePath: ['Catalog', 'photo | visible'], tags: ['live-model'], status: 'passed',
      attempts: [{ status: 'passed', steps: [
        { kind: 'agent', events: [{ kind: 'model' }, { kind: 'observation' }, { kind: 'model' }] },
        { kind: 'agent', api: 'agent.act', cache: { mode: 'self-finalized' }, events: [] },
        { kind: 'action', events: [{ kind: 'model' }] },
      ] }],
    }],
  } };
}

function save(root, app, data, file = 'report.json') {
  write(root, `frontend/${app}/${finalOutput}/${file}`, JSON.stringify(data));
}

test('clean evidence prints only live test names and agent model events, with run tokens', () => {
  const { root, commit, push } = branch('frontend/Admin-panel/src/page.jsx');
  const data = report(commit);
  const [live] = data.run.results;
  for (const other of [{ tags: [] }, { selected: false }, { status: 'skipped' }, { kind: 'setup' }]) {
    data.run.results.push({ ...live, titlePath: ['excluded'], ...other });
  }
  save(root, 'Admin-panel', data);
  const result = push();
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /model events.*modelTokens/);
  assert.match(result.output, /Admin-panel .*Catalog.*photo \\\| visible \| 2 \| 1234/);
  assert.doesNotMatch(result.output, /excluded/);
});
