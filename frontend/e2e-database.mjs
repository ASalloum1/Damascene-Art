// Where one E2E run keeps its data: the seeded database, and the folder of the emails its
// backend sent. The stack (e2e-stack.mjs) writes there; a test in the runner's own process finds
// the emails through the same functions (tests/support/capturedEmails.mjs).
import path from 'node:path';

// By app folder. Each app recreates its own file unless E2E_DATABASE_PATH names a fresh one.
export const databaseNames = {
  'customer-guest': 'e2e.sqlite',
  'Admin-panel': 'e2e-admin.sqlite',
  'store-manager-dashboard': 'e2e-store.sqlite',
};

export const databasePathFor = (databaseName) => process.env.E2E_DATABASE_PATH
  || path.resolve(import.meta.dirname, '../backend/database', databaseName);

export const emailFolderFor = (databasePath) => path.resolve(`${databasePath}.emails`);
