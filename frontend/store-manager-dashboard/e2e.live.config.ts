import type { E2EConfig } from 'e2e';
import manager from './e2e.config';

export default {
  ...manager,
  tests: ['tests/staff-sessions.setup.e2e.ts', 'tests-live/**/*.e2e.ts'],
} satisfies E2EConfig;
