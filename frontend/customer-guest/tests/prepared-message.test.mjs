import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { close, load } from './load.mjs';

// The message to the store that the assistant prepared (#199): it waits in the form of the contact page, and the customer sends it.
const kept = new Map();
globalThis.sessionStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
globalThis.localStorage = globalThis.sessionStorage;
globalThis.document ??= { documentElement: { lang: 'ar' }, cookie: '' };

after(close);
const { prepareMessage } = await load('contact/prepared.ts');
const { keptDraft, keepDraft, forgetDraft } = await load('account/draft.ts');
const { confirmCustomer, clearCustomer } = await load('lib/customer.ts');

const BROKEN = { subject: 'منتج وصل متضرراً', message: 'وصلتني العلبة مكسورة.', order: 31 };
beforeEach(() => { confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' }); forgetDraft('message.order=31'); forgetDraft('message.'); });

test('a prepared message waits in the form about its order', () => {
  assert.equal(prepareMessage(BROKEN), '/contact?order=31&new');
  assert.deepEqual(keptDraft('message.order=31'), { subject: BROKEN.subject, message: BROKEN.message, about: 'order', record: '31', photo: null, prepared: true });
});

test('a message that is about no order is a general one', () => {
  assert.equal(prepareMessage({ ...BROKEN, order: null }), '/contact?new');
  assert.deepEqual(keptDraft('message.'), { subject: BROKEN.subject, message: BROKEN.message, about: '', record: '', photo: null, prepared: true });
});

test('what the customer typed there before stays, and the prepared words come under it once', () => {
  const typed = { subject: 'سؤال', message: 'مرحبا', about: 'order', record: '31', photo: null, chosen: null };
  keepDraft('message.order=31', typed);
  prepareMessage(BROKEN);
  prepareMessage(BROKEN);
  assert.deepEqual(keptDraft('message.order=31'), { ...typed, message: 'مرحبا\n\nوصلتني العلبة مكسورة.' });
});

test('a guest is sent to the same page, and nothing is kept for whoever signs in there', () => {
  clearCustomer();
  assert.equal(prepareMessage(BROKEN), '/contact?order=31&new');
  confirmCustomer({ id: 6, first_name: 'Sami', last_name: 'Ali' });
  assert.equal(keptDraft('message.order=31'), null);
});
