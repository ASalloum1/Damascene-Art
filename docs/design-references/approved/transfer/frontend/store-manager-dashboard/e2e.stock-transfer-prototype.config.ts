import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';

export default {
  tests: 'tests/stock-transfers-prototype.e2e.ts',
  workers: 1,
  targets: [{ engine: web(), app: {
    url: 'http://127.0.0.1:0',
    command: { executable: process.execPath, args: ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '{port}'], startupTimeout: 60_000, log: '.e2e/logs/stock-transfer-prototype.log' },
  } }],
} satisfies E2EConfig;
