// Throwaway prototype: no backend, credentials, database or model required.
import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
export default {
  tests: 'tests/online-order-prototype.e2e.ts',
  targets: [{ engine: web(), app: {
    url: 'http://127.0.0.1:0',
    command: { executable: process.execPath, args: ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '{port}'], log: '.e2e/logs/prototype.log' },
  } }],
} satisfies E2EConfig;
