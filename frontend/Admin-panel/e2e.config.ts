import type { E2EConfig } from 'e2e';
import { chatgpt } from 'e2e/oauth/chatgpt';
import { web } from '@e2e-dev/web';

export default {
  tests: process.env.E2E_STAFF_SESSION_PREVIEW === 'true'
    ? 'tests/**/*.e2e.ts'
    : ['tests/**/*.e2e.ts', '!tests/staff-session.e2e.ts'],
  // Every test signs in as the seeded admin, and each login revokes that
  // user's earlier tokens, so parallel tests would sign each other out.
  workers: 1,
  agents: {
    default: { model: chatgpt('gpt-6-luna') },
  },
  targets: [
    {
      engine: web(),
      app: {
        // Port 0: the runner picks a free port and passes it to the command as {port}.
        url: 'http://127.0.0.1:0',
        // scripts/e2e-stack.js seeds a fresh SQLite database, starts the Laravel
        // backend on its own free port, then serves this app against it.
        command: {
          executable: process.execPath,
          args: ['scripts/e2e-stack.js'],
          env: { PORT: '{port}', E2E_DATABASE_PATH: process.env.E2E_DATABASE_PATH || '', E2E_STAFF_SESSION_PREVIEW: process.env.E2E_STAFF_SESSION_PREVIEW || '' },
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
    customer: { username: 'customer1@example.com', password: 'password123' },
  },
} satisfies E2EConfig;
