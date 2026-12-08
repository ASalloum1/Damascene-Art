// `npm run doctor`: the preflight checks, then the health of each part when `npm run dev`
// is running, or a check that its fixed ports are free when it is not. It starts nothing
// and exits non-zero on any problem, warnings included.
import { checkPorts } from './checks/ports.mjs';
import { formatFindings, hasProblem } from './findings.mjs';
import { anyDown, checkHealth, formatHealth } from './health.mjs';
import { partRunning, readState, runningLauncher } from './state.mjs';

export async function runDoctor({ stateDir, parts, preflight, out = console.log, timeoutMs = 5000 }) {
  const findings = await preflight();
  const launcher = runningLauncher(stateDir);
  if (!launcher) findings.push(...(await checkPorts(parts)));
  formatFindings(findings, out);

  let rows = [];
  if (launcher) {
    const state = readState(stateDir);
    const jobs = new Map((state.jobs ?? []).map((job) => [job.name, job]));
    out('');
    out(`npm run dev is running (pid ${launcher.pid}); health of its parts:`);
    rows = await checkHealth(state.parts ?? [], {
      timeoutMs,
      isRunning: (name) => jobs.has(name) && partRunning(jobs.get(name)),
    });
    formatHealth(rows, out);
  } else {
    out('');
    out('npm run dev is not running, so the health of its parts was not checked.');
  }

  const problem = hasProblem(findings) || anyDown(rows);
  out('');
  out(problem ? '✗ doctor found problems; see the fixes above.' : '✓ doctor found no problems.');
  return problem ? 1 : 0;
}
