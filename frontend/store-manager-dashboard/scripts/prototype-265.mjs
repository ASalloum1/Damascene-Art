// PROTOTYPE ONLY (#265): serves this branch with seeded data so the owner can compare
// the «المبيعات» and «المستحقّات» report variants for the branch manager, the online
// manager and the admin. `npm run prototype:265` from frontend/store-manager-dashboard.
//
// It runs this app's E2E stack (scripts/e2e-stack.js: Laravel on a fresh SQLite
// database, Reverb, the customer site with the staff login, this app at /store/ and the
// Admin panel at /admin/, all on one origin) on a free port, or on PORT when given.
// Each run gets a new database file under PROTOTYPE_265_DIR (default
// ~/.cache/damascene-art/spec157/tmp/265/) plus the #265 rows from
// backend/database/seeders/Prototype265Seeder.php. Ctrl+C stops everything.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const port = Number(process.env.PORT) || await freePort();
const databaseDir = process.env.PROTOTYPE_265_DIR || path.join(os.homedir(), '.cache', 'damascene-art', 'spec157', 'tmp', '265');
mkdirSync(databaseDir, { recursive: true });
const databasePath = path.join(databaseDir, `prototype-265-${Date.now()}-${process.pid}.sqlite`);
const base = `http://127.0.0.1:${port}`;

const stack = spawn(process.execPath, [path.join(appDir, 'scripts/e2e-stack.js')], {
  cwd: appDir,
  env: { ...process.env, PORT: String(port), E2E_DATABASE_PATH: databasePath, PROTOTYPE_265_SEED: '1' },
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (stack.exitCode === null) stack.kill('SIGTERM');
  });
}
stack.on('exit', (code, signal) => process.exit(code ?? (signal ? 0 : 1)));

async function waitForApp() {
  for (let attempt = 0; attempt < 360; attempt += 1) {
    if (stack.exitCode !== null) return false;
    try {
      const response = await fetch(`${base}/__e2e/ready`);
      await response.body?.cancel();
      if (response.ok) return true;
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

if (await waitForApp()) {
  const pages = [
    ['Branch / online «المبيعات»', '/store/reports?tab=sales'],
    ['Branch / online «المستحقّات»', '/store/reports?tab=settlements'],
    ['Admin «المبيعات»', '/admin/reports?tab=sales'],
    ['Admin «مستحقّات الفروع»', '/admin/reports?tab=settlements'],
  ];
  const lines = pages.flatMap(([name, url]) => ['A', 'B', 'C'].map((variant) => `  ${name.padEnd(30)} ${variant}  ${base}${url}&variant=${variant}`));
  console.log([
    '',
    `[prototype-265] ready. Sign in at ${base}/staff/login with a seeded staff account:`,
    '[prototype-265]   branch manager  manager1@example.com (Damascene Art Downtown), manager2@example.com (Coast)',
    '[prototype-265]   admin           admin@example.com',
    '[prototype-265]   (all three: backend/database/seeders/UserRoleSeeder.php)',
    '[prototype-265]   online manager  online.manager@example.com (backend/database/seeders/E2EOnlineManagerSeeder.php)',
    '[prototype-265] The role comes from the signed-in account; /store/ shows the branch or online view.',
    '[prototype-265] The black bar at the bottom switches variant, language, appearance and state.',
    ...lines,
    `[prototype-265] database: ${databasePath}`,
    '[prototype-265] Ctrl+C stops the stack.',
    '',
  ].join('\n'));
}
