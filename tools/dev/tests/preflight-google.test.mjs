import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { checkGoogle } from '../checks/google.mjs';
import { formatFindings } from '../findings.mjs';
import { redactor, secretValues } from '../redact.mjs';
import { syncSecrets } from '../secrets.mjs';
import { assertNoSentinel, collector, makeFixture, SENTINELS, write } from './fixture.mjs';

const KEYS = `GOOGLE_CLIENT_ID=${SENTINELS.googleId}\nGOOGLE_CLIENT_SECRET=${SENTINELS.googleSecret}\n`;
const SITE = 'APP_URL=http://localhost:5173\n';
const SHARED = 'CHATBOT_API_KEY=a\nSCENE_SERVICE_API_KEY=b\nVISUAL_SEARCH_API_KEY=c\nMOSAIC_SERVICE_API_KEY=d\n';

function run(envFile, env = {}) {
  const { layout, googleSecretsFile } = makeFixture({ 'backend/.env': envFile });
  const findings = checkGoogle(layout, { env });
  const out = collector();
  formatFindings(findings, out);
  assertNoSentinel(assert, out.text());
  assert.equal(findings.length, 1);
  return { ...findings[0], text: out.text(), googleSecretsFile };
}

test('with both keys the check says that the button is on', () => {
  const finding = run(SITE + KEYS);
  assert.equal(finding.level, 'ok');
  assert.match(finding.message, /Google.*button is on/);
});

test('without the keys the site still starts, and the check says that the button is hidden and why', () => {
  for (const file of [SITE, `${SITE}GOOGLE_CLIENT_ID=\nGOOGLE_CLIENT_SECRET=\n`]) {
    const finding = run(file);
    assert.equal(finding.level, 'ok', file);
    assert.match(finding.message, /button is hidden.*GOOGLE_CLIENT_ID.*GOOGLE_CLIENT_SECRET.*backend\/\.env/);
  }
});

test('one key without the other is a warning that names the missing one, its file and the fix', () => {
  const finding = run(`${SITE}GOOGLE_CLIENT_ID=${SENTINELS.googleId}\nGOOGLE_CLIENT_SECRET=\n`);
  assert.equal(finding.level, 'warn');
  assert.match(finding.message, /GOOGLE_CLIENT_SECRET.*missing.*backend\/\.env/);
  assert.doesNotMatch(finding.message, /GOOGLE_CLIENT_ID/);
  assert.ok(finding.fix.includes(finding.googleSecretsFile));
  assert.match(finding.fix, /npm run secrets:sync/);
  assert.match(run(`${SITE}GOOGLE_CLIENT_SECRET=${SENTINELS.googleSecret}\n`).message, /GOOGLE_CLIENT_ID/);
});

test('a site address that is not the one npm run dev names is a warning: Google would send customers back elsewhere', () => {
  for (const site of ['APP_URL=http://127.0.0.1:5173\n', `${SITE}STOREFRONT_URL=https://shop.internal\n`, '']) {
    const finding = run(site + KEYS);
    assert.equal(finding.level, 'warn', site);
    assert.match(finding.fix, /http:\/\/localhost:5173/);
  }
  assert.equal(run(`APP_URL=http://127.0.0.1:5173\nSTOREFRONT_URL=http://localhost:5173/\n${KEYS}`).level, 'ok');
});

test('an environment variable wins over backend/.env, as in Laravel', () => {
  assert.match(run(SITE + KEYS, { GOOGLE_CLIENT_SECRET: '' }).message, /GOOGLE_CLIENT_SECRET/);
});

test('secrets:sync copies the Google keys to the backend and prints only their names', () => {
  const fx = makeFixture({ 'backend/.env': `${SITE}GOOGLE_CLIENT_ID=\n` });
  write(fx.root, path.relative(fx.root, fx.secretsFile), SHARED);
  write(fx.root, path.relative(fx.root, fx.googleSecretsFile), KEYS);
  const out = collector();

  assert.equal(syncSecrets(fx.layout, out), 0);

  assertNoSentinel(assert, out.text());
  assert.match(out.text(), /backend\/\.env: GOOGLE_CLIENT_ID updated/);
  assert.match(out.text(), /backend\/\.env: GOOGLE_CLIENT_SECRET updated/);
  assert.match(checkGoogle(fx.layout, { env: {} })[0].message, /button is on/);
});

test('secrets:sync names the missing Google keys and still succeeds', () => {
  const fx = makeFixture({ 'backend/.env': SITE });
  write(fx.root, path.relative(fx.root, fx.secretsFile), SHARED);
  const out = collector();

  assert.equal(syncSecrets(fx.layout, out), 0);

  assert.match(out.text(), /GOOGLE_CLIENT_ID/);
  assert.match(out.text(), /GOOGLE_CLIENT_SECRET/);
  assert.ok(out.text().includes(fx.googleSecretsFile));
});

test('both Google keys are hidden in everything the dev tools print', () => {
  const inBackend = makeFixture({ 'backend/.env': KEYS });
  const inSecrets = makeFixture({});
  write(inSecrets.root, path.relative(inSecrets.root, inSecrets.googleSecretsFile), KEYS);
  for (const { layout } of [inBackend, inSecrets]) {
    assertNoSentinel(assert, redactor(secretValues(layout))(`client ${SENTINELS.googleId} ${SENTINELS.googleSecret}`));
  }
});
