import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { storage } from './support/assistantBrowser.mjs';

globalThis.sessionStorage = storage();
after(close);
const { beginDraft, setDraft, failureOf } = await load('assistant/chat.ts');
const { ApiError } = await load('lib/answer.ts');
const typed = () => globalThis.sessionStorage.getItem('damascene.chatbot.draft') ?? '';

test('only an unavailable 503 skips the three attempts, and a customer limit stays a limit', () => {
  const failure = (status, code, before = 0) => failureOf(new ApiError(status, code, 'ignored', {}), before);
  assert.equal(failure(503, 'assistant_unavailable').status, 'down');
  for (const code of ['assistant_retry', null, 'unknown']) {
    assert.equal(failure(503, code).status, 'error');
    assert.equal(failure(503, code, 1).status, 'error');
    assert.equal(failure(503, code, 2).status, 'down');
  }
  assert.equal(failure(500, 'assistant_unavailable').status, 'error');
  assert.deepEqual(failure(429, 'rate_limited', 3), { kind: 'rate_limited', failures: 3, status: 'error' });
  assert.equal(failureOf(new TypeError(), 2).status, 'down');
});

test('the question about a product begins with its name, and goes again when nothing was added', () => {
  setDraft('');
  const takeBack = beginDraft('سؤال عن «صندوق»: ');
  assert.equal(typed(), 'سؤال عن «صندوق»: ');
  takeBack();
  assert.equal(typed(), '');
});
test('what the customer has typed stays', () => {
  setDraft('هل توصلون إلى حلب؟');
  assert.equal(beginDraft('سؤال عن «صندوق»: '), undefined);
  assert.equal(typed(), 'هل توصلون إلى حلب؟');
  setDraft('');
  const takeBack = beginDraft('سؤال عن «صندوق»: ');
  setDraft('سؤال عن «صندوق»: ما قياسه؟');
  takeBack();
  assert.equal(typed(), 'سؤال عن «صندوق»: ما قياسه؟');
});
