// Throwaway, isolated HTML prototype. No backend or live model.
import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
export default {
  tests: 'tests/in-store-return-prototype.e2e.ts',
  targets: [{ engine: web(), app: {
    url: 'http://127.0.0.1:0',
    command: { executable: 'python3', args: ['-m', 'http.server', '{port}', '--bind', '127.0.0.1'], log: '.e2e/logs/return-prototype.log' },
  } }],
} satisfies E2EConfig;
