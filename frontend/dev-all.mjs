// The three frontend apps alone (`npm run dev` in frontend/). The whole application,
// backend and AI services included, starts with `npm run dev` at the repository root
// (tools/dev/cli.mjs), which runs these same jobs through the same supervisor.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT } from '../tools/dev/layout.mjs';
import { runSupervised } from '../tools/dev/supervisor.mjs';

const mode = process.argv[2] || 'unified';
const frontendDir = path.dirname(fileURLToPath(import.meta.url));
const standalonePorts = {
  customer: process.env.CUSTOMER_PORT || '5173',
  admin: process.env.ADMIN_PORT || '5174',
  store: process.env.STORE_PORT || '5175',
};
const standaloneEnv = {
  VITE_STANDALONE_CUSTOMER_PORT: standalonePorts.customer,
  VITE_STANDALONE_ADMIN_PORT: standalonePorts.admin,
  VITE_STANDALONE_STORE_PORT: standalonePorts.store,
};

const jobsByMode = {
  unified: [
    {
      name: 'gateway',
      color: '\x1b[33m',
      cmd: 'node',
      args: ['dev-gateway.mjs'],
      env: {},
    },
    {
      name: 'customer',
      color: '\x1b[34m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'customer-guest'],
      env: { PORT: '5176' },
    },
    {
      name: 'admin',
      color: '\x1b[32m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'Admin-panel'],
      env: { PORT: '5177', APP_BASE_PATH: '/admin/' },
    },
    {
      name: 'store',
      color: '\x1b[35m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'store-manager-dashboard'],
      env: { PORT: '5178', APP_BASE_PATH: '/store/' },
    },
  ],
  ports: [
    {
      name: 'customer',
      color: '\x1b[34m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'customer-guest'],
      env: { ...standaloneEnv, PORT: standalonePorts.customer },
    },
    {
      name: 'admin',
      color: '\x1b[32m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'Admin-panel'],
      env: { ...standaloneEnv, PORT: standalonePorts.admin },
    },
    {
      name: 'store',
      color: '\x1b[35m',
      cmd: 'npm',
      args: ['run', 'dev', '--prefix', 'store-manager-dashboard'],
      env: { ...standaloneEnv, PORT: standalonePorts.store },
    },
  ],
};

const jobs = jobsByMode[mode];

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
