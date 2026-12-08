import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redactStreams } from '../redact.mjs';
import { assertNoSentinel, SENTINELS } from './fixture.mjs';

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
