import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';

export default {
  tests: 'tests/in-store-return-refund-prototype.e2e.ts',
  output: '.e2e/return-refund-prototype',
  targets: [{ engine: web(), app: {
    url: 'http://127.0.0.1:0',
    command: { executable: 'python3', args: ['-m', 'http.server', '{port}', '--bind', '127.0.0.1'], log: '.e2e/logs/return-refund-prototype.log' },
  } }],
} satisfies E2EConfig;
