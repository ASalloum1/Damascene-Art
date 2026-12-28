import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { close, load } from './load.mjs';

// A wish for a picture of a product (#199): the conversation keeps what is to be made and says it with the next question,
// so that "bigger" is understood, and the shop hears which product's page is open beside the window.
const storage = () => { const kept = new Map(); return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) }; };
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
globalThis.window ??= globalThis;
globalThis.location = new URL('https://shop.test/');
globalThis.document ??= { documentElement: { lang: 'ar' }, cookie: 'XSRF-CUSTOMER=token' };
globalThis.matchMedia ??= () => ({ matches: true, addEventListener() {} });
globalThis.requestAnimationFrame ??= (step) => setTimeout(() => step(performance.now()), 1);
globalThis.cancelAnimationFrame ??= clearTimeout;
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

const tray = (id) => ({ id, name: `صينية ${id}`, english_name: null, price: 78, images: [], in_stock: true, reason: '' });
const CARD = { kind: 'writing', product: tray(47), text: 'ليان', hand: null, craft: 'shell', wish: '', ready: false };
const SAID = { response: 'بكل سرور. كيف تريد الاسم؟', session_id: 's', products: [], orders: null, also: '', asked: false, weak: false, sign_in: false, person: null, picture: CARD };
let answer = SAID;
const calls = [];
globalThis.fetch = async (address, options = {}) => {
  const { pathname } = new URL(String(address), 'https://shop.test');
  if (!pathname.endsWith('/chat')) return Response.json({}, { status: 404 });
  calls.push(JSON.parse(options.body));
  return Response.json(answer);
};
after(close);
const { send, clear, setPicture } = await load('assistant/chat.ts');
const kept = () => JSON.parse(globalThis.localStorage.getItem('damascene.chatbot.transcript') ?? '[]');
const until = async (is) => { for (let i = 0; i < 100 && !is(); i++) await wait(20); };
const ask = async (words) => {
  const before = calls.length;
  send(words);
  await until(() => calls.length > before && kept().at(-1)?.role === 'assistant' && kept().at(-1).content && kept().at(-2)?.content === words);
  return kept().at(-1);
};

beforeEach(() => { clear(); calls.length = 0; answer = SAID; globalThis.location = new URL('https://shop.test/'); });

test('the conversation keeps what the picture is of, and nothing of the product but its id', async () => {
  const said = await ask('اكتبلي ليان على الصينية بالصدف');
  assert.deepEqual(said.picture, { kind: 'writing', product: 47, text: 'ليان', hand: null, craft: 'shell', wish: '', ready: false });
  assert.doesNotMatch(JSON.stringify(kept()), /"price"|صينية 47/);
});

test('the next question says what the picture before was of, with what the customer chose on the card', async () => {
  const { id } = await ask('بدي اسم ليان بالصدف على هي الصينية');
  setPicture(id, { hand: 'ruqaa', text: 'ليان ورامي' });
  await ask('خليها أكبر');
  assert.deepEqual(calls[1].conversation_history.at(-1).picture, { kind: 'writing', product: 47, text: 'ليان ورامي', hand: 'ruqaa', craft: 'shell', wish: '' });
});

test('the finished picture stays with the conversation, and is not told to the assistant', async () => {
  const { id } = await ask('بدي اسم ليان بالصدف على هي الصينية');
  const made = { id: 12, address: '/api/customers/scene/customer-edits/12/image', asked: { text: 'ليان', hand: null, craft: 'shell', wish: '' } };
  setPicture(id, { made });
  await until(() => kept().at(-1).picture.made);
  assert.deepEqual(kept().at(-1).picture.made, made);
  await ask('خليها أكبر');
  assert.deepEqual(calls[1].conversation_history.at(-1).picture, { kind: 'writing', product: 47, text: 'ليان', hand: null, craft: 'shell', wish: '' });
});

test('between several products the customer chooses, and the choice is kept', async () => {
  answer = { ...SAID, response: 'على أي من هذه المنتجات تريد الكتابة؟', products: [tray(47), tray(48)], picture: { ...CARD, product: null } };
  const { id, picture } = await ask('بدي صينية مكتوب عليها ليان');
  assert.equal(picture.product, null);
  setPicture(id, { product: 48 });
  await until(() => kept().at(-1).picture.product === 48);
  assert.equal(kept().at(-1).picture.product, 48);
});

test('a choice on the card holds, also while the answer above it is still being written out', async () => {
  const { matchMedia } = globalThis, { randomUUID } = globalThis.crypto, ids = [];
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  globalThis.crypto.randomUUID = () => { ids.push(randomUUID.call(globalThis.crypto)); return ids.at(-1); };
  answer = { ...SAID, response: 'بكل سرور. '.repeat(40) }; // about 1.2 s to write out
  send('اكتبلي ليان بخط حلو');
  await wait(400);
  assert.notEqual(kept().at(-1)?.id, ids[0], 'the answer has been written out already');
  setPicture(ids[0], { hand: 'ruqaa' }); // the answer's id is made first
  await until(() => kept().at(-1)?.id === ids[0]);
  Object.assign(globalThis, { matchMedia });
  globalThis.crypto.randomUUID = randomUUID;
  assert.equal(kept().at(-1).picture.hand, 'ruqaa');
});

test('the shop hears which product is open beside the window', async () => {
  globalThis.location = new URL('https://shop.test/products/47?from=shop');
  await ask('فيك تكتبلي اسم ليان عليها؟');
  globalThis.location = new URL('https://shop.test/shop');
  await ask('شكراً');
  assert.deepEqual(calls.map(({ page_product: page }) => page), [47, undefined]);
});
