import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';

export default {
  tests: 'tests/product-multi-images-prototype.e2e.ts',
  targets: [{
    engine: web(),
    app: {
      url: 'http://127.0.0.1:0',
      command: {
        executable: process.execPath,
        args: ['node_modules/vite/bin/vite.js', '--configLoader', 'runner', '--host', '127.0.0.1', '--port', '{port}'],
        log: '.e2e/logs/multi-images-prototype.log',
      },
    },
  }],
} satisfies E2EConfig;
