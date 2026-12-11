// PROTOTYPE ONLY (#251): serves this branch with seeded data so the owner can compare
// the «تواصل معنا» and «آراء زبائننا» variants. `npm run prototype:251` from frontend/customer-guest.
//
// It runs the E2E stack (scripts/e2e-stack.js: Laravel on a fresh SQLite database,
// Reverb, the AI stand-ins and Vite) on a free port, or on PORT when given, with a
// new database file each time and the extra #251 rows: published store ratings and
// customer1's support conversations (backend/database/seeders/Prototype251Seeder.php).
// Ctrl+C stops everything.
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
const databasePath = path.join(os.tmpdir(), `damascene-prototype-251-${Date.now()}-${process.pid}.sqlite`);
const base = `http://127.0.0.1:${port}`;

const stack = spawn(process.execPath, [path.join(appDir, 'scripts/e2e-stack.js')], {
  cwd: appDir,
  env: { ...process.env, PORT: String(port), E2E_DATABASE_PATH: databasePath, PROTOTYPE_251_SEED: '1' },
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
  const lines = ['A', 'B', 'C'].flatMap((variant) => [
    `  Contact     ${variant}  ${base}/contact?variant=${variant}`,
    `  Home        ${variant}  ${base}/?variant=${variant}`,
  ]);
  console.log([
    '',
    '[prototype-251] ready. «تواصل معنا» signed out shows the visitor path; sign in as customer1@example.com',
    '[prototype-251] (password in backend/database/seeders/UserRoleSeeder.php) for the support conversations.',
    '[prototype-251] On the home page, ?variant= picks the «آراء زبائننا» variant; the section is near the bottom.',
    '[prototype-251] The black bar at the bottom switches variant, language, appearance and state.',
    ...lines,
    `[prototype-251] database: ${databasePath}`,
    '[prototype-251] Ctrl+C stops the stack.',
    '',
  ].join('\n'));
}
