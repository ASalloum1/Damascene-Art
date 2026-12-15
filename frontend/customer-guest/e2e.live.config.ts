import type { E2EConfig } from 'e2e';
import { chatgpt } from 'e2e/oauth/chatgpt';
import { web } from '@e2e-dev/web';
import { PORTS } from '../../tools/dev/layout.mjs';

// The live AI round (#146): `npm run live:ai` at the repository root starts the whole
// application with the #200 launcher on a copy of the owner-photo dataset, then runs these
// tests against it through the gateway, which serves the storefront at `/`, the Admin panel
// at `/admin/` and the store-manager dashboard at `/store/`. No stand-ins: every AI request
// reaches the real service. Run it through `npm run live:ai`, not on its own.
export default {
  tests: 'tests-live/**/*.e2e.ts',
  // One worker, no retries: the round shares one database and one PHP worker, and a retry
  // would bill another image generation.
  workers: 1,
  retries: 0,
  // Scene generation answers in up to 180 s (SCENE_SERVICE_TIMEOUT).
  timeout: 300_000,
  // Results stay inside the app's git-ignored .e2e folder; `npm run live:ai` copies the
  // report into the round folder outside the repository. The round runs with --no-cache, and
  // its cache folder is apart from the committed .e2e/cache in any case.
  output: '.e2e/live',
  cache: { dir: '.e2e/live-cache' },
  agents: {
    default: {
      model: chatgpt('gpt-6-luna'),
      // A judgment reads the test title too. Here each judgment checks one moment of a longer
      // journey, so without this the judge waits for later steps and answers inconclusive.
      context: [
        'Each judgment in these tests checks one moment of a longer journey.',
        'The test title names steps that run after the judgment, such as opening a page, downloading, ordering, saving or approving; the screen is not expected to show them yet.',
        'Judge only the instruction against the current screen, and never answer inconclusive because a later step of the title is not visible.',
      ].join(' '),
    },
  },
  targets: [
    {
      engine: web(),
      // The launcher's gateway, which is APP_URL as well.
      app: { url: `http://localhost:${PORTS.gateway}` },
    },
  ],
  credentials: {
    // Demo accounts from backend/database/seeders/UserRoleSeeder.php, seeded into the round
    // dataset; their password is public seed data.
    customer: { username: 'customer1@example.com', password: 'password123' },
    admin: { username: 'admin@example.com', password: 'password123' },
    manager: { username: 'manager1@example.com', password: 'password123' },
  },
} satisfies E2EConfig;
