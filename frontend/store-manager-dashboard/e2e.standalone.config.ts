import type { E2EConfig } from 'e2e';
import { chatgpt } from 'e2e/oauth/chatgpt';
import { web } from '@e2e-dev/web';

export default {
  tests: 'standalone-tests/**/*.e2e.ts',
  output: '.e2e/standalone',
  workers: 1,
  agents: {
    default: { model: chatgpt('gpt-6-luna') },
  },
  targets: [
    {
      engine: web(),
      app: {
        url: 'http://127.0.0.1:0',
        readyUrl: 'http://127.0.0.1:{port}/__e2e/ready',
        command: {
          executable: process.execPath,
          args: ['scripts/e2e-stack.js'],
          env: {
            PORT: '{port}',
            E2E_DATABASE_PATH: process.env.E2E_DATABASE_PATH || '',
            E2E_STANDALONE: 'true',
          },
          startupTimeout: 120_000,
          log: '.e2e/logs/standalone-app.log',
        },
      },
    },
  ],
  credentials: {
    admin: { username: 'admin@example.com', password: 'password123' },
  },
} satisfies E2EConfig;
