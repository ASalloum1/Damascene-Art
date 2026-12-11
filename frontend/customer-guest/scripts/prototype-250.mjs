// PROTOTYPE ONLY (#250): serves this branch with seeded data so the owner can compare
// the account-screen variants. `npm run prototype:250` from frontend/customer-guest.
//
// It runs the E2E stack (scripts/e2e-stack.js: Laravel on a fresh SQLite database,
// Reverb, the AI stand-ins and Vite) on a free port, or on PORT when given, with a
// new database file each time and the extra #250 rows for customer1
// (backend/database/seeders/Prototype250Seeder.php). Ctrl+C stops everything.
import { spawn } from 'node:child_process';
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
const databasePath = path.join(os.tmpdir(), `damascene-prototype-250-${Date.now()}-${process.pid}.sqlite`);
const base = `http://127.0.0.1:${port}`;

const stack = spawn(process.execPath, [path.join(appDir, 'scripts/e2e-stack.js')], {
  cwd: appDir,
  env: { ...process.env, PORT: String(port), E2E_DATABASE_PATH: databasePath, PROTOTYPE_250_SEED: '1' },
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (stack.exitCode === null) stack.kill('SIGTERM');
  });
}
stack.on('exit', (code, signal) => process.exit(code ?? (signal ? 0 : 1)));

async function waitForApp() {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    if (stack.exitCode !== null) return false;
    try {
      const response = await fetch(`${base}/api/customers/categories`);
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
    ['Sign in', '/login'],
    ['Register', '/register'],
    ['Account', '/account'],
    ['Addresses', '/addresses'],
    ['Wishlist', '/wishlist'],
    ['Orders', '/orders'],
  ];
  const lines = pages.flatMap(([name, route]) => ['A', 'B', 'C'].map((variant) => `  ${name.padEnd(10)} ${variant}  ${base}${route}?variant=${variant}`));
  console.log([
    '',
    '[prototype-250] ready. Sign in as customer1@example.com (password in backend/database/seeders/UserRoleSeeder.php).',
    '[prototype-250] An order detail is /orders/<id>?variant=B or C; open one from the orders list.',
    '[prototype-250] The black bar at the bottom switches variant, language, appearance and state.',
    ...lines,
    `[prototype-250] database: ${databasePath}`,
    '[prototype-250] Ctrl+C stops the stack.',
    '',
  ].join('\n'));
}
