import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { checkMail } from '../checks/mail.mjs';
import { formatFindings } from '../findings.mjs';
import { redactor, secretValues } from '../redact.mjs';
import { syncSecrets } from '../secrets.mjs';
import { assertNoSentinel, collector, makeFixture, SENTINELS, write } from './fixture.mjs';

const CREDENTIALS = `GMAIL_ADDRESS=${SENTINELS.gmailAddress}\nGMAIL_APP_PASSWORD=${SENTINELS.gmailPassword}\n`;

function run(envFile, env = {}) {
  const { layout, gmailSecretsFile } = makeFixture({ 'backend/.env': envFile });
  const findings = checkMail(layout, { env });
  const out = collector();
  formatFindings(findings, out);
  assertNoSentinel(assert, out.text());
  assert.equal(findings.length, 1);
  return { ...findings[0], text: out.text(), gmailSecretsFile };
}

test('the check says that emails stay in the local log, also when the credentials are there', () => {
  for (const file of ['MAIL_MAILER=log\n', 'APP_NAME=x\n', 'MAIL_MAILER=\n', `MAIL_MAILER=log\n${CREDENTIALS}`]) {
    const finding = run(file);
    assert.equal(finding.level, 'ok', file);
    assert.match(finding.message, /local log.*nothing is sent/);
  }
});

test('the check says that Gmail sends real emails', () => {
  const finding = run(`MAIL_MAILER=gmail\n${CREDENTIALS}`);
  assert.equal(finding.level, 'ok');
  assert.match(finding.message, /Gmail.*real emails/);
});

test('Gmail with a missing setting stops the start and names the setting, its file and the fix', () => {
  const finding = run(`MAIL_MAILER=gmail\nGMAIL_ADDRESS=${SENTINELS.gmailAddress}\nGMAIL_APP_PASSWORD=\n`);
  assert.equal(finding.level, 'fail');
  assert.match(finding.message, /GMAIL_APP_PASSWORD.*missing.*backend\/\.env/);
  assert.doesNotMatch(finding.message, /GMAIL_ADDRESS/);
  assert.ok(finding.fix.includes(finding.gmailSecretsFile));
  assert.match(finding.fix, /npm run secrets:sync/);
  assert.match(finding.fix, /MAIL_MAILER=log/);
  assert.match(run('MAIL_MAILER=gmail\n').message, /GMAIL_ADDRESS, GMAIL_APP_PASSWORD/);
});

test('a mode the application does not have is a failure', () => {
  const finding = run('MAIL_MAILER=smtp\n');
  assert.equal(finding.level, 'fail');
  assert.match(finding.fix, /MAIL_MAILER=log.*MAIL_MAILER=gmail/);
});

test('an environment variable wins over backend/.env, as in Laravel', () => {
  assert.match(run('MAIL_MAILER=gmail\n', { MAIL_MAILER: 'log' }).message, /nothing is sent/);
});

test('secrets:sync copies the Gmail credentials without printing them or turning sending on', () => {
  const fx = makeFixture({ 'backend/.env': 'MAIL_MAILER=log\nGMAIL_ADDRESS=\n' });
  write(fx.root, path.relative(fx.root, fx.secretsFile), 'CHATBOT_API_KEY=a\nSCENE_SERVICE_API_KEY=b\nVISUAL_SEARCH_API_KEY=c\nMOSAIC_SERVICE_API_KEY=d\n');
  write(fx.root, path.relative(fx.root, fx.gmailSecretsFile), `MAIL_MAILER=gmail\n${CREDENTIALS}`);
  const out = collector();

  assert.equal(syncSecrets(fx.layout, out), 0);

  assertNoSentinel(assert, out.text());
  assert.match(out.text(), /backend\/\.env: GMAIL_APP_PASSWORD updated/);
  assert.match(checkMail(fx.layout, { env: {} })[0].message, /nothing is sent/);
  assert.match(checkMail(fx.layout, { env: { MAIL_MAILER: 'gmail' } })[0].message, /real emails/);
});

test('secrets:sync names the missing Gmail credentials and still succeeds', () => {
  const fx = makeFixture({ 'backend/.env': 'MAIL_MAILER=log\n' });
  write(fx.root, path.relative(fx.root, fx.secretsFile), 'CHATBOT_API_KEY=a\nSCENE_SERVICE_API_KEY=b\nVISUAL_SEARCH_API_KEY=c\nMOSAIC_SERVICE_API_KEY=d\n');
  const out = collector();

  assert.equal(syncSecrets(fx.layout, out), 0);

  assert.match(out.text(), /GMAIL_ADDRESS/);
  assert.match(out.text(), /GMAIL_APP_PASSWORD/);
  assert.ok(out.text().includes(fx.gmailSecretsFile));
});

test('the Gmail address and password are hidden in everything the dev tools print', () => {
  const inBackend = makeFixture({ 'backend/.env': CREDENTIALS });
  const inSecrets = makeFixture({});
  write(inSecrets.root, path.relative(inSecrets.root, inSecrets.gmailSecretsFile), CREDENTIALS);
  for (const { layout } of [inBackend, inSecrets]) {
    assertNoSentinel(assert, redactor(secretValues(layout))(`login ${SENTINELS.gmailAddress} ${SENTINELS.gmailPassword}`));
  }
});
