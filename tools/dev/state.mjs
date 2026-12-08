// The state file `npm run dev` writes (.dev/state.json): which processes it started, so
// `npm run stop` can end them after an abrupt close or a run in the background. Each
// process is recorded with its start time and only signalled while that still matches,
// so a PID the system has since given to another program is never touched.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { groupRunning, processAlive, processStartToken, signalGroup } from './process-tree.mjs';

const stateFile = (stateDir) => path.join(stateDir, 'state.json');

export function writeState(stateDir, state) {
  mkdirSync(stateDir, { recursive: true });
  const temporary = `${stateFile(stateDir)}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(temporary, stateFile(stateDir));
}

export function readState(stateDir) {
  if (!existsSync(stateFile(stateDir))) return null;
  return JSON.parse(readFileSync(stateFile(stateDir), 'utf8'));
}

export function removeState(stateDir) {
  rmSync(stateFile(stateDir), { force: true });
}

export function describe(pid) {
  return { pid, start: processStartToken(pid) };
}

// Whether the recorded process is still the one that was started.
function sameProcess({ pid, start }) {
  return processAlive(pid) && processStartToken(pid) === start;
}

// Whether a recorded part still has processes running. A live leader must be the recorded
// one. Once the leader has exited, its PID cannot be reused while its group has members, so
// any live member belongs to the part (an orphaned `vite` under a dead `npm`).
export function partRunning(job) {
  if (processAlive(job.pid)) return sameProcess(job) && groupRunning(job.pid);
  return groupRunning(job.pid);
}

// A running `npm run dev`, or null.
export function runningLauncher(stateDir) {
  const state = readState(stateDir);
  return state?.launcher && sameProcess(state.launcher) ? state.launcher : null;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(condition, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() >= deadline) return false;
    await sleep(100);
  }
  return true;
}

export async function stopRecorded(stateDir, { out = console.log, killAfterMs = 10_000, giveUpAfterMs = 15_000 } = {}) {
  const state = readState(stateDir);
  if (!state) {
    out(`nothing to stop: no npm run dev state in ${stateFile(stateDir)}`);
    return 0;
  }

  // A launcher that is still running stops its own parts, as on Ctrl+C.
  if (state.launcher && sameProcess(state.launcher)) {
    out(`asking npm run dev (pid ${state.launcher.pid}) to stop`);
    process.kill(state.launcher.pid, 'SIGTERM');
    if (!(await waitFor(() => !processAlive(state.launcher.pid), giveUpAfterMs))) {
      process.kill(state.launcher.pid, 'SIGKILL');
    }
  }

  // Whatever is left, such as the parts of a launcher that was killed.
  const jobs = state.jobs ?? [];
  const left = jobs.filter(partRunning);
  for (const job of jobs) {
    if (!left.includes(job)) out(`✓ ${job.name} already stopped`);
  }
  for (const job of left) signalGroup(job.pid, 'SIGTERM');
  if (!(await waitFor(() => !left.some(partRunning), killAfterMs))) {
    for (const job of left.filter(partRunning)) signalGroup(job.pid, 'SIGKILL');
    await waitFor(() => !left.some(partRunning), giveUpAfterMs - killAfterMs);
  }

  let status = 0;
  for (const job of left) {
    if (partRunning(job)) {
      out(`✗ ${job.name} is still running (process group ${job.pid})`);
      status = 1;
    } else {
      out(`✓ stopped ${job.name}`);
    }
  }
  if (status === 0) removeState(stateDir);
  return status;
}
