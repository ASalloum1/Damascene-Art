// Preflight checks the shared path for the commit and push hooks.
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
    return [ok('git', `Git uses ${HOOKS_PATH} for pre-commit and pre-push`)];
  }
  return [warn('git', `enable ${HOOKS_PATH} for pre-commit checks and the live E2E pre-push gate`,
    `git config core.hooksPath ${HOOKS_PATH}`)];
}
