// The three frontend apps alone (`npm run dev` in frontend/). The whole application,
// backend and AI services included, starts with `npm run dev` at the repository root
// (tools/dev/cli.mjs), which runs these same jobs through the same supervisor.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT } from '../tools/dev/layout.mjs';
import { frontendJobs } from '../tools/dev/parts.mjs';
import { runSupervised } from '../tools/dev/supervisor.mjs';

const mode = process.argv[2] || 'unified';
const frontendDir = path.dirname(fileURLToPath(import.meta.url));
const jobs = frontendJobs(mode);

if (!jobs) {
  console.error(`Unknown mode "${mode}". Use "unified" or "ports".`);
  process.exit(1);
}

process.exitCode = await runSupervised({
  jobs: jobs.map((job) => ({ ...job, cwd: frontendDir, essential: true })),
  // Its own state, so it never replaces the record of a full `npm run dev` at the root.
  stateDir: path.join(REPO_ROOT, '.dev', 'frontend'),
  logDir: path.join(REPO_ROOT, '.dev', 'logs', 'frontend'),
  stdin: 'inherit',
  // On shutdown: SIGTERM first, SIGKILL after the grace period, and give up after the deadline.
  killAfterMs: 1500,
  giveUpAfterMs: 3000,
});
