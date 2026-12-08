// Process-group handling for the dev launchers, moved here from frontend/dev-all.mjs.
// Each part runs as the leader of its own process group (spawned with `detached` on
// POSIX), so signalling -pid reaches the whole tree: the `npm` wrapper and the `vite`
// it started, or `php artisan serve` and its `php -S`.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { waitFor } from './wait.mjs';

export const isWindows = process.platform === 'win32';

export function hasExited(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

export function signalGroup(pid, signal) {
  if (pid === undefined) return;
  if (isWindows) {
    // Windows has no process groups or graceful signals: end the tree by parent PID.
    if (signal === 'SIGTERM') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {
    // ESRCH: the group is already gone.
  }
}

// Signals a child's whole tree. On Windows the tree is only reachable while the shell at
// its root is alive, and taskkill /F is already final.
export function signalTree(child, signal) {
  if (isWindows && hasExited(child)) return;
  signalGroup(child.pid, signal);
}

function linuxStat(pid) {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    // After the ")" that closes the command name: state, ppid, pgrp, ...
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  } catch {
    return null;
  }
}

// Linux only: whether the group has a member that is not a zombie. When `npm` exits before
// its `vite`, the orphaned `vite` is reaped by PID 1, and a slow init (some containers) can
// leave it a zombie for seconds. A zombie holds no port but still counts for kill(-pgid, 0).
export function linuxGroupHasLiveMember(pgid) {
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    const fields = linuxStat(entry);
    if (fields && Number(fields[2]) === pgid && fields[0] !== 'Z') return true;
  }
  return false;
}

export function groupRunning(pgid) {
  if (pgid === undefined) return false;
  if (isWindows) return processAlive(pgid);
  try {
    process.kill(-pgid, 0);
  } catch (error) {
    return error.code !== 'ESRCH';
  }
  return process.platform === 'linux' ? linuxGroupHasLiveMember(pgid) : true;
}

export function isTreeRunning(child) {
  if (child.pid === undefined) return false;
  if (!hasExited(child)) return true;
  // On Windows, taskkill already ran synchronously, so the child's exit is the whole tree's exit.
  if (isWindows) return false;
  return groupRunning(child.pid);
}

export function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

// The one way the dev tools stop processes: SIGTERM to every target, SIGKILL to those still
// running after killAfterMs, then a wait until giveUpAfterMs. Returns the targets still running.
export async function terminate(targets, { signal, isRunning, killAfterMs, giveUpAfterMs }) {
  for (const target of targets) signal(target, 'SIGTERM');
  if (!(await waitFor(() => !targets.some(isRunning), killAfterMs))) {
    for (const target of targets.filter(isRunning)) signal(target, 'SIGKILL');
    await waitFor(() => !targets.some(isRunning), giveUpAfterMs - killAfterMs);
  }
  return targets.filter(isRunning);
}

// Identifies one process instance across PID reuse: its start time.
export function processStartToken(pid) {
  if (process.platform === 'linux') {
    const fields = linuxStat(pid);
    return fields ? `linux:${fields[19]}` : null;
  }
  const result = spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' });
  const started = result.stdout?.trim();
  return started ? `ps:${started}` : null;
}
