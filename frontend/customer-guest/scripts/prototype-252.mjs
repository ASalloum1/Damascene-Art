// PROTOTYPE ONLY (#252): serves this branch with seeded data so the owner can compare the
// visual search, chatbot and scene editor designs the owner chose. `npm run prototype:252` from frontend/customer-guest.
//
// It runs the E2E stack (scripts/e2e-stack.js: Laravel on a fresh SQLite database, Reverb,
// the AI stand-ins and Vite) on a free port, or on PORT when given, with a new database
// file each time and customer1's saved scene generations
// (backend/database/seeders/Prototype252Seeder.php). The stack's stand-ins answer every
// visual search, chat message and scene generation locally: nothing reaches a paid service.
// Ctrl+C stops everything.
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
// /tmp is a shared RAM disk on the development laptop; the database goes under ~/.cache.
const databaseDir = path.join(os.homedir(), '.cache/damascene-art/prototype-252');
mkdirSync(databaseDir, { recursive: true });
const databasePath = path.join(databaseDir, `run-${Date.now()}-${process.pid}.sqlite`);
const base = `http://127.0.0.1:${port}`;

const stack = spawn(process.execPath, [path.join(appDir, 'scripts/e2e-stack.js')], {
  cwd: appDir,
  env: { ...process.env, PORT: String(port), E2E_DATABASE_PATH: databasePath, PROTOTYPE_252_SEED: '1' },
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
  const lines = [
    `  Visual search  ${base}/visual-search`,
    `  Chatbot        ${base}/?chat=open`,
    `  Scene editor   ${base}/scene-editor`,
  ];
  console.log([
    '',
    '[prototype-252] ready. The scene editor needs a customer: sign in as customer1@example.com',
    '[prototype-252] (password in backend/database/seeders/UserRoleSeeder.php); it has 4 saved generations.',
    '[prototype-252] Visual search matches only catalog photos, e.g. tests/fixtures/reference.png; other photos find no match,',
    '[prototype-252] and tests/fixtures/visual-search-unavailable.png answers 503. Chat: "[markdown]" gives a formatted reply,',
    '[prototype-252] "[provider-down]" fails (the third failure shows the unavailable toast) and "[slow]" answers after 11 s.',
    '[prototype-252] A scene prompt with "[slow]" takes 3 s. ?state=loading|slow|empty|unavailable|limit|error forces a state',
    '[prototype-252] on visual search and the scene editor; language and appearance follow the site settings.',
    ...lines,
    `[prototype-252] database: ${databasePath}`,
    '[prototype-252] Ctrl+C stops the stack.',
    '',
  ].join('\n'));
}
