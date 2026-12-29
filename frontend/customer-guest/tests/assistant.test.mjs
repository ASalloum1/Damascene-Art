import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { storage } from './support/assistantBrowser.mjs';

globalThis.sessionStorage = storage();
after(close);
const { beginDraft, setDraft } = await load('assistant/chat.ts');
const typed = () => globalThis.sessionStorage.getItem('damascene.chatbot.draft') ?? '';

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
