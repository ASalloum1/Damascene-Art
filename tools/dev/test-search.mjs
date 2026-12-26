// `npm run test:search`: the shop's search through the real engine (ADR 0062). It starts the
// installed Meilisearch on a free port with a random key and a temporary folder, runs
// backend/tests/Feature/customers/ProductSearchLiveTest.php against it, and stops it. The
// engine of `npm run dev` and its index are not touched.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLayout } from './layout.mjs';
import { searchEngineBinary, startSearchEngine, VERSION, waitUntilItAnswers } from './search-engine.mjs';

const layout = createLayout();
const binary = searchEngineBinary(layout);
if (!existsSync(binary)) {
  console.error(`✗ Meilisearch ${VERSION} is not installed: npm run search:install`);
  process.exit(1);
}

const port = await new Promise((resolve, reject) => {
  const server = net.createServer().once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const free = server.address().port;
    server.close(() => resolve(free));
  });
});
const key = randomBytes(32).toString('hex');
const dataDir = mkdtempSync(path.join(tmpdir(), 'damascene-search-test-'));
const engine = startSearchEngine({ binary, port, key, dataDir, stdio: 'ignore' });
try {
  if (!(await waitUntilItAnswers(engine, port))) throw new Error('Meilisearch did not start');
  const { status } = spawnSync('php', ['artisan', 'test', 'tests/Feature/customers/ProductSearchLiveTest.php'], {
    cwd: layout.backend.dir,
    stdio: 'inherit',
    env: { ...process.env, SEARCH_CHECK_URL: `http://127.0.0.1:${port}`, SEARCH_CHECK_KEY: key, SEARCH_CHECK_PID: String(engine.pid) },
  });
  process.exitCode = status ?? 1;
} catch (error) {
  console.error(`✗ test-search: ${error.message}`);
  process.exitCode = 1;
} finally {
  const stopped = new Promise((resolve) => engine.once('exit', resolve));
  if (engine.exitCode === null && engine.kill()) await stopped;
  rmSync(dataDir, { recursive: true, force: true });
}
