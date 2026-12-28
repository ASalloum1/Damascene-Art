import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import staff from './e2e.config.ts';

export default {
  tests: 'journeys/*.e2e.ts',
  workers: 1,
  agents: staff.agents,
  targets: [{
    engine: web(),
    app: {
      url: 'http://127.0.0.1:0',
      command: {
        executable: process.execPath,
        args: ['scripts/journey-stack.mjs'],
        env: {
          PORT: '{port}',
          E2E_DATABASE_PATH: process.env.E2E_DATABASE_PATH || '',
          JOURNEY_DIR: process.env.JOURNEY_DIR || '',
        },
        log: process.env.JOURNEY_LOG,
        startupTimeout: 120_000,
      },
    },
  }],
} satisfies E2EConfig;
