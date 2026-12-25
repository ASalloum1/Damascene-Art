import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { checkAppUrl } from '../checks/backend.mjs';
import { checkKeys } from '../checks/keys.mjs';
import { formatFindings } from '../findings.mjs';
import { syncSecrets } from '../secrets.mjs';
import { assertNoSentinel, collector, makeFixture, SENTINELS, write } from './fixture.mjs';

const healthyFiles = () => ({
  'backend/.env': [
    'APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    'REVERB_APP_ID=damascene-local',
    'REVERB_APP_KEY=damascene-local-key',
    'REVERB_APP_SECRET=damascene-local-secret',
    `CHATBOT_API_KEY=${SENTINELS.chatbot}`,
    `SCENE_SERVICE_API_KEY=${SENTINELS.scene}`,
    `VISUAL_SEARCH_API_KEY=${SENTINELS.visualSearch}`,
    `MOSAIC_SERVICE_API_KEY=${SENTINELS.mosaic}`,
  ].join('\n'),
  'ai-services/damascene-chatbot/.env': `LLM_API_KEY=${SENTINELS.llm}\nAPI_KEY=${SENTINELS.chatbot}\n`,
  'ai-services/scene-generation/.env': `GEMINI_API_KEY=${SENTINELS.gemini}\nSCENE_SERVICE_API_KEY=${SENTINELS.scene}\n`,
  'ai-services/visual-search/.env': `VISUAL_SEARCH_API_KEY=${SENTINELS.visualSearch}\n`,
  'ai-services/mosaic-restore/.env': `MOSAIC_SERVICE_API_KEY=${SENTINELS.mosaic}\n`,
});

function run(files, options = { ai: true }) {
  const { layout, root, secretsFile } = makeFixture(files);
  const findings = checkKeys(layout, options);
  const out = collector();
  formatFindings(findings, out);
  return { findings, text: out.text(), layout, root, secretsFile };
}

const problems = (findings) => findings.filter((finding) => finding.level !== 'ok');

test('matching, non-empty keys pass', () => {
  const { findings, text } = run(healthyFiles());
  assert.deepEqual(problems(findings), []);
  assertNoSentinel(assert, text);
});

test('a missing key names the key, its file and the fix, without values', () => {
  const files = healthyFiles();
  files['ai-services/damascene-chatbot/.env'] = `API_KEY=${SENTINELS.chatbot}\n`;
  const { findings, text } = run(files);

  assert.equal(problems(findings).length, 1);
  assert.equal(problems(findings)[0].level, 'fail');
  assert.match(text, /LLM_API_KEY.*missing.*ai-services\/damascene-chatbot\/\.env/);
  assert.match(text, /fix: /);
  assertNoSentinel(assert, text);
});

test('a template placeholder counts as missing', () => {
  const files = healthyFiles();
  files['ai-services/scene-generation/.env'] = `GEMINI_API_KEY=your-google-ai-studio-key-here\nSCENE_SERVICE_API_KEY=${SENTINELS.scene}\n`;
  const { findings, text } = run(files);

  assert.equal(problems(findings).length, 1);
  assert.match(text, /GEMINI_API_KEY.*placeholder/);
  assert.ok(!text.includes('your-google-ai-studio-key-here'));
});

for (const [name, content] of [['a missing', undefined], ['an empty', 'MOSAIC_SERVICE_API_KEY=\n'], ['a template', 'MOSAIC_SERVICE_API_KEY=change-me-shared-secret\n']]) {
  test(`${name} mosaic-restore key is named with its file and the fix`, () => {
    const files = healthyFiles();
    files['ai-services/mosaic-restore/.env'] = content;
    const { findings, text } = run(files);

    assert.equal(problems(findings).length, 1);
    assert.equal(problems(findings)[0].part, 'mosaic-restore');
    assert.equal(problems(findings)[0].level, 'fail');
    assert.match(text, content === undefined ? /ai-services\/mosaic-restore\/\.env not found/ : /MOSAIC_SERVICE_API_KEY.* ai-services\/mosaic-restore\/\.env/);
    assert.match(text, /fix: npm run secrets:sync/);
    assertNoSentinel(assert, text);
  });
}

test('a mismatched pair names both keys and files and points to secrets:sync', () => {
  const files = healthyFiles();
  files['ai-services/damascene-chatbot/.env'] = `LLM_API_KEY=${SENTINELS.llm}\nAPI_KEY=${SENTINELS.stale}\n`;
  const { findings, text } = run(files);

  assert.equal(problems(findings).length, 1);
  assert.match(text, /CHATBOT_API_KEY in backend\/\.env does not match API_KEY in ai-services\/damascene-chatbot\/\.env/);
  assert.match(text, /npm run secrets:sync/);
  assertNoSentinel(assert, text);
});

test('after secrets:sync no pair is reported as mismatched', () => {
  const files = healthyFiles();
  files['backend/.env'] = files['backend/.env'].replace(SENTINELS.visualSearch, SENTINELS.stale);
  files['ai-services/damascene-chatbot/.env'] = `LLM_API_KEY=${SENTINELS.llm}\nAPI_KEY=${SENTINELS.stale}\n`;
  const fx = makeFixture(files);
  write(fx.root, path.relative(fx.root, fx.secretsFile), [
    `CHATBOT_API_KEY=${SENTINELS.chatbot}`,
    `SCENE_SERVICE_API_KEY=${SENTINELS.scene}`,
    `VISUAL_SEARCH_API_KEY=${SENTINELS.visualSearch}`,
    `MOSAIC_SERVICE_API_KEY=${SENTINELS.mosaic}`,
  ].join('\n'));
  assert.equal(problems(checkKeys(fx.layout, { ai: true })).length, 2);

  syncSecrets(fx.layout, collector());

  assert.deepEqual(problems(checkKeys(fx.layout, { ai: true })), []);
});

test('the Reverb key must match what each frontend app sends', () => {
  const files = healthyFiles();
  files['frontend/Admin-panel/.env.local'] = 'VITE_REVERB_APP_KEY=another-key\n';
  const { findings, text } = run(files);

  assert.equal(problems(findings).length, 1);
  assert.match(text, /REVERB_APP_KEY in backend\/\.env does not match VITE_REVERB_APP_KEY .*frontend\/Admin-panel/);
});

test('apps without VITE_REVERB_APP_KEY use the built-in damascene-local-key', () => {
  const files = healthyFiles();
  files['backend/.env'] = files['backend/.env'].replace('REVERB_APP_KEY=damascene-local-key', 'REVERB_APP_KEY=custom-key');
  const { findings, text } = run(files);

  assert.equal(problems(findings).length, 3);
  assert.match(text, /frontend\/customer-guest/);
  assert.match(text, /frontend\/store-manager-dashboard/);
});

test('--no-ai skips the AI service keys', () => {
  const files = healthyFiles();
  delete files['ai-services/damascene-chatbot/.env'];
  delete files['ai-services/scene-generation/.env'];
  delete files['ai-services/mosaic-restore/.env'];
  const { findings } = run(files, { ai: false });
  assert.deepEqual(problems(findings), []);
});

test('a missing backend/.env and APP_KEY are reported with their fixes', () => {
  const files = healthyFiles();
  delete files['backend/.env'];
  const { findings, text } = run(files, { ai: false });

  assert.ok(problems(findings).length >= 1);
  assert.match(text, /backend\/\.env.*not found/);
  assert.match(text, /\.env\.example/);
});

test('an APP_URL away from the gateway is reported, since image and link URLs point there', () => {
  for (const [value, expected] of [
    ['http://localhost', 'warn'],
    ['http://127.0.0.1:8000', 'warn'],
    ['http://localhost:5173', 'ok'],
    ['http://127.0.0.1:5173/', 'ok'],
  ]) {
    const files = healthyFiles();
    files['backend/.env'] += `\nAPP_URL=${value}\n`;
    const { layout } = makeFixture(files);
    const [finding] = checkAppUrl(layout);
    assert.equal(finding.level, expected, value);
    if (expected === 'warn') {
      assert.match(finding.message, /APP_URL in backend\/\.env/);
      assert.ok(!finding.message.replace('http://localhost:5173', '').includes(value), 'the message names the key, not its value');
      assert.match(finding.fix, /APP_URL=http:\/\/localhost:5173/);
    }
  }
});
