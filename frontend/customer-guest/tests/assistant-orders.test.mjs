import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { close, load } from './load.mjs';

// Questions about the customer's own orders (#199): who is signed in is asked at another address, and what an answer said
// about their orders is for them only, also on a computer that somebody else uses after them.
const storage = () => { const kept = new Map(); return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) }; };
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
globalThis.window ??= globalThis;
globalThis.location ??= new URL('https://shop.test/');
globalThis.document ??= { documentElement: { lang: 'ar' }, cookie: 'XSRF-CUSTOMER=token' };
globalThis.matchMedia ??= () => ({ matches: true, addEventListener() {} });
globalThis.requestAnimationFrame ??= (step) => setTimeout(() => step(performance.now()), 1);
globalThis.cancelAnimationFrame ??= clearTimeout;
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

const ORDER = { id: 31, order_number: 'ORD-20261226-0031', status: 'shipped', placed_at: '2026-12-26T08:00:00Z' };
const SAID = { response: 'طلبك في الطريق إليك.', session_id: 's', products: [], orders: [ORDER], also: '', asked: false, weak: false, sign_in: false, person: null };
let answer = SAID, expired = false;
const calls = [];
globalThis.fetch = async (address, options = {}) => {
  const { pathname } = new URL(String(address), 'https://shop.test');
  if (!pathname.endsWith('/chat')) return Response.json({}, { status: expired ? 401 : 404 });
  calls.push({ pathname, ...JSON.parse(options.body) });
  return expired && pathname === '/api/customers/chat' ? Response.json({}, { status: 401 }) : Response.json(answer);
};
after(close);
const { send, clear, messagesFor } = await load('assistant/chat.ts');
const { confirmCustomer, clearCustomer } = await load('lib/customer.ts');
const kept = () => JSON.parse(globalThis.localStorage.getItem('damascene.chatbot.transcript') ?? '[]');
const ask = async (words) => {
  const before = calls.length;
  send(words);
  for (let i = 0; i < 100 && !(calls.length > before && kept().at(-1)?.role === 'assistant' && kept().at(-1).content && kept().at(-2)?.content === words); i++) await wait(20);
  return kept().at(-1);
};

beforeEach(() => { clear(); calls.length = 0; expired = false; answer = SAID; });

test('a guest asks at the public address, and a signed-in customer at their own', async () => {
  clearCustomer();
  await ask('مرحبا');
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  await ask('وين صار طلبي؟');

  assert.deepEqual(calls.map(({ pathname }) => pathname), ['/api/chat', '/api/customers/chat']);
});

test('the conversation keeps which orders were meant, and says so with the next question', async () => {
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  const said = await ask('وين صار طلبي؟');
  assert.deepEqual([said.orders, said.owner], [[31], 5]);
  assert.doesNotMatch(JSON.stringify(kept()), /ORD-|shipped/);

  await ask('ولإيمت فيني رجّعه؟');
  assert.deepEqual(calls[1].conversation_history, [{ role: 'user', content: 'وين صار طلبي؟' }, { role: 'assistant', content: 'طلبك في الطريق إليك.', orders: [31] }]);
});

test('what was said about orders is neither shown nor told to somebody else', async () => {
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  await ask('وين صار طلبي؟');

  assert.deepEqual(messagesFor(kept(), 5).map(({ content }) => content), ['وين صار طلبي؟', 'طلبك في الطريق إليك.']);
  for (const other of [undefined, 6]) assert.deepEqual(messagesFor(kept(), other).map(({ content }) => content), ['وين صار طلبي؟']);
  confirmCustomer({ id: 6, first_name: 'Sami', last_name: 'Ali' });
  await ask('مرحبا');
  assert.deepEqual(calls[1].conversation_history, [{ role: 'user', content: 'وين صار طلبي؟' }]);
});

test('when the session has ended meanwhile, the question is asked as a guest', async () => {
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  expired = true;
  answer = { ...SAID, response: 'لأرى طلباتك أحتاج أن تسجّل الدخول أولاً.', orders: [], sign_in: true };
  const said = await ask('وين صار طلبي؟');

  assert.deepEqual(calls.map(({ pathname }) => pathname), ['/api/customers/chat', '/api/chat']);
  assert.deepEqual([said.signIn, said.owner], [true, undefined]);
});

test('a message to the team that is ready is kept, and an answer that did not help is marked', async () => {
  confirmCustomer({ id: 5, first_name: 'Rama', last_name: 'Ali' });
  answer = { ...SAID, response: 'يؤسفني ذلك.', orders: [], weak: true, person: { subject: 'منتج وصل متضرراً', message: 'وصلتني العلبة مكسورة.', order_id: 31 } };
  const said = await ask('وصلتني العلبة مكسورة');
  assert.deepEqual([said.person, said.owner], [{ subject: 'منتج وصل متضرراً', message: 'وصلتني العلبة مكسورة.', order: 31 }, 5]);

  await ask('شكراً');
  assert.equal(calls[1].conversation_history[1].weak, true);
});
