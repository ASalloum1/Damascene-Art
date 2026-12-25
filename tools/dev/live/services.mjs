// Pausing an AI service of the running round, so Laravel meets a real unresponsive service
// (#146): SIGSTOP to the part's process group, SIGCONT to resume it. The part is found in the
// launcher's state file and only signalled while its recorded start time still matches.
import { signalGroup } from '../process-tree.mjs';
import { partRunning, readState } from '../state.mjs';

export const AI_PARTS = ['chatbot', 'visual-search', 'scene-generation', 'mosaic-restore'];

// The parts of the recorded run with their health addresses, those it left out marked as skipped.
export const startedParts = (stateDir) => readState(stateDir)?.parts ?? [];

function runningPart(stateDir, name) {
  const job = readState(stateDir)?.jobs?.find((candidate) => candidate.name === name);
  if (!job || !partRunning(job)) throw new Error(`runningPart: ${name} is not running in the launcher recorded in ${stateDir}`);
  return job;
}

export function pauseService(stateDir, name) {
  signalGroup(runningPart(stateDir, name).pid, 'SIGSTOP');
}

export function resumeService(stateDir, name) {
  signalGroup(runningPart(stateDir, name).pid, 'SIGCONT');
}

// After a round or an interrupted test: no AI part is left paused.
export function resumeAll(stateDir) {
  for (const job of readState(stateDir)?.jobs ?? []) {
    if (AI_PARTS.includes(job.name) && partRunning(job)) signalGroup(job.pid, 'SIGCONT');
  }
}
