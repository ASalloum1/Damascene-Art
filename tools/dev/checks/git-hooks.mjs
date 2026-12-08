// Preflight: the repository's pre-commit hook is enabled, so each commit runs the lint and
// dev-tools checks for the files it stages (tools/git-hooks/pre-commit).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ok, warn } from '../findings.mjs';

export const HOOKS_PATH = 'tools/git-hooks';

export function checkGitHooks(layout, { env = process.env } = {}) {
  const run = (...args) => spawnSync('git', args, { cwd: layout.root, env, encoding: 'utf8' });
  const top = run('rev-parse', '--show-toplevel');
  if (top.status !== 0) return [];

  // Git resolves a relative hooks path against the top of the working tree.
  const configured = run('config', '--get', 'core.hooksPath').stdout.trim();
  const root = top.stdout.trim();
  if (configured && path.resolve(root, configured) === path.join(root, HOOKS_PATH)) {
    return [ok('git', `the pre-commit hook in ${HOOKS_PATH} is enabled`)];
  }
  return [warn('git', `the pre-commit hook in ${HOOKS_PATH} is not enabled, so commits skip its lint and dev-tools checks`,
    `git config core.hooksPath ${HOOKS_PATH}`)];
}
