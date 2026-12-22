import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { redactStreams, secretValues } from '../redact.mjs';
import { assertNoSentinel, makeFixture, SENTINELS, write } from './fixture.mjs';

function fakeStream() {
  const chunks = [];
  return { chunks, write(chunk) { chunks.push(String(chunk)); return true; } };
}

test('what the launcher prints never shows a secret value, even inside a quoted subprocess error', () => {
  const stdout = fakeStream();
  const stderr = fakeStream();
  redactStreams([SENTINELS.chatbot, SENTINELS.gemini], [stdout, stderr]);

  stdout.write(`✗ prepareDatabase: "php artisan migrate" failed:\nSQLSTATE[HY000] password ${SENTINELS.chatbot} rejected\n`);
  stderr.write(Buffer.from(`✗ store: check_requirements.py: bad token ${SENTINELS.gemini}\n`));

  const text = [...stdout.chunks, ...stderr.chunks].join('');
  assertNoSentinel(assert, text);
  assert.match(text, /password \[redacted\] rejected/);
  assert.match(text, /bad token \[redacted\]/);
});

test('a Jev key that is not in backend/.env yet is hidden too', () => {
  const fx = makeFixture({});
  write(fx.root, path.relative(fx.root, fx.jevSecretsFile), `TYPESAFE_API_KEY=${SENTINELS.jev}\n`);

  assert.ok(secretValues(fx.layout).includes(SENTINELS.jev));
});
