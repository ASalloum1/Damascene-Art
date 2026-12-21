import { DatabaseSync } from 'node:sqlite';

export function openCartDatabase() {
  const db = new DatabaseSync(process.env.E2E_DATABASE_PATH || '../../backend/database/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}
