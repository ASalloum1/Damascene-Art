import type { E2EConfig } from 'e2e';
import { chatgpt } from 'e2e/oauth/chatgpt';
import { web } from '@e2e-dev/web';

export default {
  tests: 'tests/**/*.e2e.ts',
  // Tests sign in with fixed fixture accounts, so keep them sequential to
  // avoid changing shared database state at the same time.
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
      engine: web({ timezoneId: process.env.E2E_BROWSER_TIMEZONE ?? 'Asia/Damascus' }),
      app: {
        // Port 0: the runner picks a free port and passes it to the command as {port}.
        url: 'http://127.0.0.1:0',
        // scripts/e2e-stack.js seeds a fresh SQLite database, starts the Laravel
        // backend on its own free port, then serves this app against it.
        command: {
          executable: process.execPath,
          args: ['scripts/e2e-stack.js'],
          env: {
            PORT: '{port}',
            E2E_DATABASE_PATH: process.env.E2E_DATABASE_PATH || '',
            E2E_BUILT_DIR: process.env.E2E_BUILT_DIR || '',
          },
          startupTimeout: 120_000,
          log: '.e2e/logs/app.log',
        },
      },
    },
  ],
  credentials: {
    // The demo customer from backend/database/seeders/UserRoleSeeder.php. Its
    // password is public seed data; E2E_USER_CUSTOMER_PASSWORD overrides it.
    customer: { username: 'customer1@example.com', password: 'password123' },
    delivery: { username: 'customer3@example.com', password: 'password123' },
    branch: { username: 'manager1@example.com', password: 'password123' },
    online: { username: 'online.manager@example.com', password: 'password123' },
    stockCheckout: { username: 'checkout-stock@example.com', password: 'password123' },
    // A second seeded customer for support uploads: customer1's support inbox must start empty.
    supportUploads: { username: 'customer2@example.com', password: 'password123' },
    reviewEdit: { username: 'review-edit@example.com', password: 'password123' },
    // backend/database/seeders/E2ECustomerReviewSeeder.php
    reviewStates: { username: 'review-states@example.com', password: 'password123' },
    storeFeedback: { username: 'store-feedback@example.com', password: 'password123' },
    // backend/database/seeders/E2ESpecialOrderStatesSeeder.php (#261)
    specialRequests: { username: 'special-requests@example.com', password: 'password123' },
    // backend/database/seeders/E2EReturnWindowSeeder.php (#297): one order past its return window, one inside it.
    returnWindow: { username: 'return-window@example.com', password: 'password123' },
    assistantOrders: { username: 'assistant-orders@example.com', password: 'password123' },
    // backend/database/seeders/E2ERefusedOrderSeeder.php (#301): one order refused at delivery.
    refusedOrder: { username: 'refused-order@example.com', password: 'password123' },
    refusalCount: { username: 'refusal-count@example.com', password: 'password123' },
    admin: { username: 'admin@example.com', password: 'password123' },
  },
} satisfies E2EConfig;
