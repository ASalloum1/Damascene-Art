import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { checkKeys } from '../checks/keys.mjs';
import { readEnvFile } from '../env-file.mjs';
import { syncSecrets } from '../secrets.mjs';
import { assertNoSentinel, collector, makeFixture, SENTINELS, write } from './fixture.mjs';

function fixture() {
  const fx = makeFixture({
    'backend/.env.example': 'APP_KEY=\nCHATBOT_API_KEY=\n',
    'backend/.env': `APP_NAME="Damascene Art"\nCHATBOT_API_KEY=${SENTINELS.stale}\n# keep this comment\nSCENE_SERVICE_API_KEY=\n`,
    'ai-services/damascene-chatbot/.env.example': 'LLM_API_KEY=\nAPI_KEY=\nTOP_K=5\n',
    'ai-services/scene-generation/.env.example': 'GEMINI_API_KEY=your-google-ai-studio-key-here\nSCENE_SERVICE_API_KEY=change-me-shared-secret\n',
    'ai-services/scene-generation/.env': `GEMINI_API_KEY=${SENTINELS.gemini}\nSCENE_SERVICE_API_KEY=${SENTINELS.stale}\n`,
    'ai-services/visual-search/.env.example': 'VISUAL_SEARCH_API_KEY=change-me-shared-secret\n',
    'ai-services/visual-search/.env': 'VISUAL_SEARCH_MIN_SCORE=0.45\n',
    'ai-services/mosaic-restore/.env.example': 'MOSAIC_SERVICE_API_KEY=change-me-shared-secret\n',
  });
  write(fx.root, path.relative(fx.root, fx.secretsFile), [
    `GEMINI_API_KEY=${SENTINELS.gemini}`,
    `CHATBOT_API_KEY=${SENTINELS.chatbot}`,
    `SCENE_SERVICE_API_KEY=${SENTINELS.scene}`,
    `VISUAL_SEARCH_API_KEY=${SENTINELS.visualSearch}`,
    `MOSAIC_SERVICE_API_KEY=${SENTINELS.mosaic}`,
    '',
  ].join('\n'));
  return fx;
}

const value = (layout, file, key) => readEnvFile(path.join(layout.root, file)).values.get(key);

test('secrets:sync copies each shared key to both sides of its pair without printing it', () => {
  const { layout } = fixture();
  const out = collector();

  assert.equal(syncSecrets(layout, out), 0);

  assert.equal(value(layout, 'backend/.env', 'CHATBOT_API_KEY'), SENTINELS.chatbot);
  assert.equal(value(layout, 'ai-services/damascene-chatbot/.env', 'API_KEY'), SENTINELS.chatbot);
  assert.equal(value(layout, 'backend/.env', 'SCENE_SERVICE_API_KEY'), SENTINELS.scene);
  assert.equal(value(layout, 'ai-services/scene-generation/.env', 'SCENE_SERVICE_API_KEY'), SENTINELS.scene);
  assert.equal(value(layout, 'backend/.env', 'VISUAL_SEARCH_API_KEY'), SENTINELS.visualSearch);
  assert.equal(value(layout, 'ai-services/visual-search/.env', 'VISUAL_SEARCH_API_KEY'), SENTINELS.visualSearch);
  assert.equal(value(layout, 'backend/.env', 'MOSAIC_SERVICE_API_KEY'), SENTINELS.mosaic);
  assert.equal(value(layout, 'ai-services/mosaic-restore/.env', 'MOSAIC_SERVICE_API_KEY'), SENTINELS.mosaic);
  assertNoSentinel(assert, out.text());
  assert.match(out.text(), /ai-services\/damascene-chatbot\/\.env: created from \.env\.example/);
  assert.match(out.text(), /backend\/\.env: CHATBOT_API_KEY updated/);
});

test('secrets:sync copies only the shared keys and keeps every other line', () => {
  const { layout } = fixture();
  syncSecrets(layout, collector());

  const backend = readFileSync(path.join(layout.root, 'backend/.env'), 'utf8');
  assert.match(backend, /^APP_NAME="Damascene Art"$/m);
  assert.match(backend, /^# keep this comment$/m);
  // The Gemini key is not a Laravel-to-service pair, so it stays where it was put by hand.
  assert.equal(value(layout, 'ai-services/damascene-chatbot/.env', 'LLM_API_KEY'), '');
  assert.ok(!backend.includes(SENTINELS.gemini));
  assert.equal(value(layout, 'ai-services/damascene-chatbot/.env', 'TOP_K'), '5');
  assert.equal(value(layout, 'ai-services/visual-search/.env', 'VISUAL_SEARCH_MIN_SCORE'), '0.45');
});

test('a second secrets:sync changes nothing', () => {
  const { layout } = fixture();
  syncSecrets(layout, collector());
  const files = ['backend/.env', 'ai-services/damascene-chatbot/.env', 'ai-services/scene-generation/.env', 'ai-services/visual-search/.env', 'ai-services/mosaic-restore/.env'];
  const before = files.map((file) => readFileSync(path.join(layout.root, file), 'utf8'));
  const out = collector();

  assert.equal(syncSecrets(layout, out), 0);

  assert.deepEqual(files.map((file) => readFileSync(path.join(layout.root, file), 'utf8')), before);
  assert.doesNotMatch(out.text(), /updated|created/);
});

test('secrets:sync fails with the path when the secrets file is missing', () => {
  const { layout, secretsFile } = makeFixture({ 'backend/.env': 'CHATBOT_API_KEY=\n' });
  const out = collector();

  assert.equal(syncSecrets(layout, out), 1);

  assert.ok(out.text().includes(secretsFile));
});

test('secrets:sync reports a shared key missing from the secrets file and leaves its pair alone', () => {
  const fx = fixture();
  write(fx.root, path.relative(fx.root, fx.secretsFile), `CHATBOT_API_KEY=${SENTINELS.chatbot}\nSCENE_SERVICE_API_KEY=\n`);
  const out = collector();

  assert.equal(syncSecrets(fx.layout, out), 1);

  assert.match(out.text(), /SCENE_SERVICE_API_KEY.*(missing|empty)/);
  assert.match(out.text(), /VISUAL_SEARCH_API_KEY.*(missing|empty)/);
  assert.match(out.text(), /MOSAIC_SERVICE_API_KEY.*(missing|empty)/);
  assert.equal(value(fx.layout, 'ai-services/scene-generation/.env', 'SCENE_SERVICE_API_KEY'), SENTINELS.stale);
  assertNoSentinel(assert, out.text());
});

test('secrets:sync gives every frontend the Reverb key of backend/.env, so doctor finds no mismatch', () => {
  const { layout, root } = fixture();
  const reverbKey = 'sentinel-reverb-5d1e0b';
  write(root, 'backend/.env', `APP_KEY=base64:AAAA\nREVERB_APP_ID=local\nREVERB_APP_SECRET=local-secret\nREVERB_APP_KEY=${reverbKey}\n`);
  // One app already overrides the key in its winning file; the others rely on the built-in default.
  write(root, 'frontend/Admin-panel/.env.local', `VITE_REVERB_APP_KEY=${SENTINELS.stale}\nVITE_OTHER=kept\n`);
  const env = {};
  const mismatches = () => checkKeys(layout, { ai: false, env }).filter((finding) => /does not match/.test(finding.message));
  assert.equal(mismatches().length, 3);

  const out = collector();
  assert.equal(syncSecrets(layout, out), 0);

  assert.deepEqual(mismatches(), []);
  assert.equal(value(layout, 'frontend/Admin-panel/.env.local', 'VITE_OTHER'), 'kept');
  assert.match(out.text(), /frontend\/customer-guest\/\.env\.local: VITE_REVERB_APP_KEY updated/);
  assertNoSentinel(assert, out.text());
  assert.ok(!out.text().includes(reverbKey));
});

test('secrets:sync gives backend/.env the Jev key from its own secrets file without printing it', () => {
  const fx = fixture();
  write(fx.root, path.relative(fx.root, fx.jevSecretsFile), `TYPESAFE_API_KEY=${SENTINELS.jev}\n`);
  const out = collector();

  assert.equal(syncSecrets(fx.layout, out), 0);

  assert.equal(value(fx.layout, 'backend/.env', 'TYPESAFE_API_KEY'), SENTINELS.jev);
  // Only Laravel calls Jev, so no service .env receives it.
  for (const file of ['ai-services/damascene-chatbot/.env', 'ai-services/scene-generation/.env', 'ai-services/visual-search/.env', 'ai-services/mosaic-restore/.env']) {
    assert.ok(!readFileSync(path.join(fx.root, file), 'utf8').includes(SENTINELS.jev), file);
  }
  assert.match(out.text(), /backend\/\.env: TYPESAFE_API_KEY updated/);
  assertNoSentinel(assert, out.text());
});

for (const [name, content] of [['a missing', undefined], ['an empty', 'TYPESAFE_API_KEY=\n']]) {
  test(`secrets:sync notes ${name} Jev key by name and still succeeds`, () => {
    const fx = fixture();
    if (content !== undefined) write(fx.root, path.relative(fx.root, fx.jevSecretsFile), content);
    const out = collector();

    assert.equal(syncSecrets(fx.layout, out), 0);

    assert.match(out.text(), /TYPESAFE_API_KEY/);
    assert.ok(out.text().includes(fx.jevSecretsFile));
    assert.equal(value(fx.layout, 'backend/.env', 'TYPESAFE_API_KEY'), undefined);
  });
}
