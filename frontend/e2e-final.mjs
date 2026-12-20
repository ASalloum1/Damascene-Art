import { spawnSync } from 'node:child_process';
import { finalOutput } from './e2e-evidence.mjs';

const run = spawnSync('e2e', ['run', '--output', finalOutput, ...process.argv.slice(2)], { stdio: 'inherit' });
if (run.error) console.error(`e2e-final: ${run.error.message}`);
process.exitCode = run.status ?? 1;
