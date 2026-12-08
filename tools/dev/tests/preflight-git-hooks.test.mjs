import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkGitHooks } from '../checks/git-hooks.mjs';
import { makeFixture } from './fixture.mjs';

// Each fixture is its own repository. Git exports GIT_DIR and friends to hooks, and a test
// run from the pre-commit hook would otherwise init and configure the real repository; the
// user's global Git settings stay out too.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
Object.assign(env, { GIT_CONFIG_GLOBAL: path.join(mkdtempSync(path.join(tmpdir(), 'damascene-git-')), 'none'), GIT_CONFIG_NOSYSTEM: '1' });
const git = (root, ...args) => execFileSync('git', args, { cwd: root, env, encoding: 'utf8' });

test('a checkout without the pre-commit hook enabled is reported, with the command that enables it', () => {
  const { root, layout } = makeFixture();
  git(root, 'init', '-q');

  const [finding] = checkGitHooks(layout, { env });

  assert.equal(finding.level, 'warn');
  assert.match(finding.message, /tools\/git-hooks/);
  assert.equal(finding.fix, 'git config core.hooksPath tools/git-hooks');
});

test('a checkout whose hooks path is tools/git-hooks passes', () => {
  const { root, layout } = makeFixture();
  git(root, 'init', '-q');
  git(root, 'config', 'core.hooksPath', 'tools/git-hooks');

  assert.deepEqual(checkGitHooks(layout, { env }).map((finding) => finding.level), ['ok']);
});

test('a hooks path pointing elsewhere is reported', () => {
  const { root, layout } = makeFixture();
  git(root, 'init', '-q');
  git(root, 'config', 'core.hooksPath', '.githooks');

  assert.equal(checkGitHooks(layout, { env })[0].level, 'warn');
});

test('a copy of the files outside a Git checkout has no hook to check', () => {
  const { layout } = makeFixture();

  assert.deepEqual(checkGitHooks(layout, { env }), []);
});
