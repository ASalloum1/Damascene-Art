// A throwaway copy of the repository's layout: the folders and .env files the dev
// tools read, without dependencies. Tests pass its layout to the functions they test.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLayout } from '../layout.mjs';

export function makeFixture(files = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'damascene-dev-fixture-'));
  for (const [file, content] of Object.entries(files)) {
    if (content === undefined) continue;
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  const secretsFile = path.join(root, 'home/.config/damascene-art/ai-secrets.env');
  const jevSecretsFile = path.join(root, 'home/.config/damascene-art/jev.env');
  const gmailSecretsFile = path.join(root, 'home/.config/damascene-art/gmail.env');
  const googleSecretsFile = path.join(root, 'home/.config/damascene-art/google.env');
  const secrets = { secretsFile, jevSecretsFile, gmailSecretsFile, googleSecretsFile };
  return { root, layout: createLayout({ root, ...secrets, searchEngineDir: path.join(root, 'home/meilisearch') }), ...secrets };
}

// A throwaway Laravel storage folder (LARAVEL_STORAGE_PATH), so tests that run the real
// backend write compiled views, logs and seeded files there instead of into the checkout.
export function scratchStorage() {
  const storage = mkdtempSync(path.join(tmpdir(), 'damascene-dev-storage-'));
  for (const dir of ['app/public', 'app/private', 'framework/cache/data', 'framework/sessions', 'framework/views', 'logs']) {
    mkdirSync(path.join(storage, dir), { recursive: true });
  }
  return storage;
}

export function write(root, file, content) {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), content);
}

// Values a test can search for in output: none of them may ever be printed.
export const SENTINELS = {
  chatbot: 'sentinel-chatbot-3f9a1c',
  scene: 'sentinel-scene-7b2e44',
  visualSearch: 'sentinel-visual-91d0aa',
  mosaic: 'sentinel-mosaic-4e8d15',
  gemini: 'sentinel-gemini-55c1de',
  llm: 'sentinel-llm-08e7f2',
  stale: 'sentinel-stale-c0ffee',
  jev: 'sentinel-jev-a17b3e',
  gmailAddress: 'sentinel-gmail-6d2f@shop.internal',
  gmailPassword: 'sentinel-gmail-e80b71',
  googleId: 'sentinel-google-41c7d0.apps.internal',
  googleSecret: 'sentinel-google-9be3f8',
};

export function collector() {
  const lines = [];
  const out = (line = '') => lines.push(String(line));
  out.text = () => lines.join('\n');
  return out;
}

export function assertNoSentinel(assert, text) {
  for (const value of Object.values(SENTINELS)) {
    assert.ok(!text.includes(value), `a secret value was printed: ${value}`);
  }
}
