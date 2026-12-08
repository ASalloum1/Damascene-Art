// Runs runSupervised with the jobs a test passes as JSON, the way tools/dev/cli.mjs runs
// the real parts. Usage: node supervise-harness.mjs '<json options>'
import { runSupervised } from '../supervisor.mjs';

const options = JSON.parse(process.argv[2]);
process.exitCode = await runSupervised({
  ...options,
  onStarted: () => console.log('[harness] all jobs started'),
});
