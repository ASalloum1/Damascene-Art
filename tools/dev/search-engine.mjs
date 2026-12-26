// The product search engine, Meilisearch (ADR 0062): where it is installed, how it starts and
// how it is installed. It is optional: without it the shop's search reads the database.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { readEnvFile, setEnvValues } from './env-file.mjs';
import { probe } from './health.mjs';
import { displayPath, SEARCH_KEY } from './layout.mjs';
import { sleep } from './wait.mjs';

// The Community Edition (MIT); the Enterprise Edition is another file of the same release.
// A new version needs its own checksum, from the release's page on GitHub, and a run of
// `npm run test:search`.
export const VERSION = '1.60.2';
const RELEASE = {
  url: `https://github.com/meilisearch/meilisearch/releases/download/v${VERSION}/meilisearch-linux-amd64`,
  sha256: '81c44a22db2181fe85df5374ebf3869dc48fc2d04783fae3d170b25d1fab9f0d',
};

// The engine refuses a shorter key in production mode.
const KEY_BYTES = 16;

export const searchEngineBinary = (layout) => path.join(layout.searchEngineDir, VERSION, 'meilisearch');

const keyOf = (layout) => readEnvFile(layout.backend.envFile).values.get(SEARCH_KEY) ?? '';

// What keeps the engine from starting, with its fix, or null.
export function searchEngineProblem(layout) {
  if (!existsSync(searchEngineBinary(layout))) {
    return { message: `Meilisearch ${VERSION} is not installed`, fix: 'npm run search:install, then npm run secrets:sync' };
  }
  if (Buffer.byteLength(keyOf(layout)) < KEY_BYTES) {
    return {
      message: `${SEARCH_KEY} is missing or shorter than ${KEY_BYTES} characters in ${displayPath(layout, layout.backend.envFile)}`,
      fix: `npm run secrets:sync (npm run search:install writes the key into ${layout.secretsFile} when it is missing there)`,
    };
  }
  return null;
}

// Starts the engine on this machine only, without analytics and with a fixed share of the
// memory: left alone, its indexing may take two thirds of it.
export function startSearchEngine({ binary, port, key, dataDir, stdio = 'inherit' }) {
  if (Buffer.byteLength(key) < KEY_BYTES) throw new Error(`${SEARCH_KEY} is missing or shorter than ${KEY_BYTES} characters`);
  mkdirSync(dataDir, { recursive: true });
  // A MEILI_ setting of the shell must not reach it. The key goes through the environment: an
  // argument would show in the list of processes.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('MEILI_')));
  return spawn(binary, [
    '--env', 'production',
    '--http-addr', `127.0.0.1:${port}`,
    '--no-analytics',
    '--db-path', path.join(dataDir, 'data.ms'),
    '--dump-dir', path.join(dataDir, 'dumps'),
    '--snapshot-dir', path.join(dataDir, 'snapshots'),
    '--max-indexing-memory', '256MB',
    '--max-indexing-threads', '2',
    '--log-level', 'WARN',
  ], { stdio, env: { ...env, MEILI_MASTER_KEY: key } });
}

export async function waitUntilItAnswers(engine, port, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (engine.exitCode === null && engine.signalCode === null && Date.now() < deadline) {
    if ((await probe(`http://127.0.0.1:${port}/health`, { timeoutMs: 1000 })).up) return true;
    await sleep(100);
  }
  return false;
}

// The engine of `npm run dev`. Once it answers, its index is brought up to date with the
// database: it is empty at first, and may have missed changes while the engine was stopped.
export function serveSearchEngine(layout, { port, stdio = 'inherit' }) {
  const engine = startSearchEngine({
    binary: searchEngineBinary(layout),
    port,
    key: keyOf(layout),
    // Another version may not read this one's files, so each has its own.
    dataDir: path.join(layout.stateDir, 'search-engine', VERSION),
    stdio,
  });
  waitUntilItAnswers(engine, port).then((up) => {
    if (up) spawn('php', ['artisan', 'products:sync-search'], { cwd: layout.backend.dir, stdio }).on('error', (error) => console.error(`serveSearchEngine: could not start php: ${error.message}`));
  });
  return engine;
}

// `npm run search:install`: downloads the pinned release, keeps it only when its checksum is
// right, and writes a random key into the secrets file when that has none.
export async function installSearchEngine(layout, { release = RELEASE, out = console.log } = {}) {
  if (release === RELEASE && (process.platform !== 'linux' || process.arch !== 'x64')) {
    out(`✗ only the Linux x64 file of Meilisearch ${VERSION} is pinned (tools/dev/search-engine.mjs); this is ${process.platform} ${process.arch}. The search reads the database without it.`);
    return 1;
  }

  const binary = searchEngineBinary(layout);
  if (existsSync(binary)) {
    out(`✓ Meilisearch ${VERSION} is already installed: ${binary}`);
  } else {
    mkdirSync(path.dirname(binary), { recursive: true });
    const partial = `${binary}.${process.pid}.part`;
    try {
      out(`downloading Meilisearch ${VERSION} (about 356 MB)…`);
      const actual = await download(release.url, partial);
      if (actual !== release.sha256) throw new Error(`the checksum of the download is ${actual}, not ${release.sha256}`);
      renameSync(partial, binary);
    } catch (error) {
      rmSync(partial, { force: true });
      out(`✗ Meilisearch was not installed: ${error.message}`);
      return 1;
    }
    out(`✓ Meilisearch ${VERSION} installed, checksum verified: ${binary}`);
  }

  if (!readEnvFile(layout.secretsFile).values.get(SEARCH_KEY)) {
    mkdirSync(path.dirname(layout.secretsFile), { recursive: true });
    setEnvValues(layout.secretsFile, new Map([[SEARCH_KEY, randomBytes(32).toString('hex')]]));
    out(`✓ ${layout.secretsFile}: a new ${SEARCH_KEY}`);
  }
  out('Next: npm run secrets:sync, then restart npm run dev.');
  return 0;
}

// Saves the file, for its owner to run, and returns its SHA-256.
async function download(url, file) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const hash = createHash('sha256');
  const hashing = new Transform({
    transform(chunk, _, next) {
      hash.update(chunk);
      next(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body), hashing, createWriteStream(file, { mode: 0o755 }));
  return hash.digest('hex');
}
