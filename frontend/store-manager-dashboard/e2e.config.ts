import type { E2EConfig } from 'e2e';
import { chatgpt } from 'e2e/oauth/chatgpt';
import { web } from '@e2e-dev/web';

export default {
  tests: 'tests/**/*.e2e.ts',
  // These workflows share one seeded database and mutate common fixtures.
  // Keep them serial so inventory, orders, and reports stay deterministic.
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
        readyUrl: 'http://127.0.0.1:{port}/__e2e/ready',
        // scripts/e2e-stack.js seeds a fresh SQLite database, then serves the
        // customer login at /, manager app at /store/, and Admin reviewer at
        // /admin/ on one same-origin stack.
        command: {
          executable: process.execPath,
          args: ['scripts/e2e-stack.js'],
          env: {
            PORT: '{port}',
            E2E_DATABASE_PATH: process.env.E2E_DATABASE_PATH || '',
            E2E_TREASURY_CROSS_PANEL: process.env.E2E_TREASURY_CROSS_PANEL || '',
            // PROTOTYPE ONLY (#265): the capture run sets it for the report variants' data.
            PROTOTYPE_265_SEED: process.env.PROTOTYPE_265_SEED || '',
          },
          startupTimeout: 120_000,
          log: '.e2e/logs/app.log',
        },
      },
    },
  ],
  credentials: {
    // The seeded customer owns the delivered multi-unit order used by the return workflow.
    customer: { username: 'customer1@example.com', password: 'password123' },
    admin: { username: 'admin@example.com', password: 'password123' },
    // The demo store manager from backend/database/seeders/UserRoleSeeder.php,
    // who runs "Damascene Art Downtown". Its password is public seed data;
    // E2E_USER_MANAGER_PASSWORD overrides it.
    manager: { username: 'manager1@example.com', password: 'password123' },
    manager2: { username: 'manager2@example.com', password: 'password123' },
    online: { username: 'online.manager@example.com', password: 'password123' },
  },
} satisfies E2EConfig;
