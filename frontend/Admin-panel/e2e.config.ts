import type { E2EConfig } from 'e2e';
import { chatgpt } from 'e2e/oauth/chatgpt';
import { web } from '@e2e-dev/web';

export default {
  tests: 'tests/**/*.e2e.ts',
  // Tests share seeded fixture data and mutate common orders, inventory, and
  // stores, so keep them serial for deterministic business assertions.
  workers: 1,
  // No retries, also in CI (where the runner's default is 1): the stack seeds
  // once per run, so a retry reruns a test against the rows its first attempt
  // changed, fails earlier, and reports that error instead of the real one.
  retries: 0,
  agents: {
    default: { model: chatgpt('gpt-6-luna') },
  },
  targets: [
    {
      engine: web({ timezoneId: process.env.E2E_BROWSER_TIMEZONE }),
      app: {
        // Port 0: the runner picks a free port and passes it to the command as {port}.
        url: 'http://127.0.0.1:0',
        // scripts/e2e-stack.js seeds a fresh SQLite database, starts the Laravel
        // backend on its own free port, then serves this app against it.
        command: {
          executable: process.execPath,
          args: ['scripts/e2e-stack.js'],
          env: { PORT: '{port}', E2E_DATABASE_PATH: process.env.E2E_DATABASE_PATH || '' },
          startupTimeout: 120_000,
          log: '.e2e/logs/app.log',
        },
      },
    },
  ],
  credentials: {
    // Demo accounts from backend/database/seeders/UserRoleSeeder.php. Their
    // password is public seed data; E2E_USER_ADMIN_PASSWORD and
    // E2E_USER_CUSTOMER_PASSWORD override it.
    admin: { username: 'admin@example.com', password: 'password123' },
    manager: { username: 'manager1@example.com', password: 'password123' },
    coast: { username: 'manager2@example.com', password: 'password123' },
    customer: { username: 'customer1@example.com', password: 'password123' },
  },
} satisfies E2EConfig;
