import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { close, load } from './load.mjs';

// The products of an answer (#199): the conversation keeps which ones they were and why, never what they cost.
const storage = () => { const kept = new Map(); return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) }; };
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
globalThis.window ??= globalThis;
globalThis.document ??= { documentElement: { lang: 'ar' }, cookie: 'XSRF-CUSTOMER=token' };
globalThis.matchMedia ??= () => ({ matches: true, addEventListener() {} });
globalThis.requestAnimationFrame ??= (step) => setTimeout(() => step(performance.now()), 1);
globalThis.cancelAnimationFrame ??= clearTimeout;
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

const box = { id: 7, name: 'صندوق موزاييك', english_name: 'Mosaic box', details: null, details_en: null, image: null, images: ['/storage/product-images/7/0.jpg'], price: 95, old_price: 120, new_price: 95, in_stock: true, average_rate: 4.5, category: null, created_at: '2026-12-01' };
const asked = [];
let products = [{ ...box, reason: 'خشب ملوّن بنقش هندسي' }], more = { also: 'التوصيل يختلف حسب المدينة.', asked: true };
globalThis.fetch = async (address, options = {}) => {
  if (!String(address).includes('/api/chat')) return new Response('{}', { status: 404 });
  asked.push(JSON.parse(options.body));
  return new Response(JSON.stringify({ response: 'هذه هدية تناسبها.', session_id: 's', products, ...more }), { headers: { 'Content-Type': 'application/json' } });
};
after(close);
const { send } = await load('assistant/chat.ts');
const kept = () => JSON.parse(globalThis.localStorage.getItem('damascene.chatbot.transcript') ?? '[]');
const answered = async (count) => { for (let i = 0; i < 100 && kept().filter(({ role, content }) => role === 'assistant' && content).length < count; i++) await wait(20); };

test('the conversation keeps which products were shown and why, without their price', async () => {
  send('بدي هدية لأمي');
  await answered(1);
  const [, answer] = kept();
  assert.deepEqual(answer.products, [{ id: 7, reason: 'خشب ملوّن بنقش هندسي' }]);
  assert.equal(answer.also, 'التوصيل يختلف حسب المدينة.');
  // Without the random ids and the time, which can hold these digits by chance.
  assert.doesNotMatch(JSON.stringify(kept(), (key, value) => (key === 'id' || key === 'createdAt' ? undefined : value)), /95|120|price/);
});

test('a number in a reason is written in the digits of the site', async () => {
  const count = kept().filter(({ role }) => role === 'assistant').length;
  products = [{ ...box, reason: `خشب عمره ${String.fromCodePoint(0x663, 0x660)} سنة` }];
  send('وهذا؟');
  await answered(count + 1);
  assert.equal(kept().at(-1).products[0].reason, 'خشب عمره 30 سنة');
});

test('the next question says what was shown and asked, and an answer without products keeps none', async () => {
  products = [];
  more = { also: '', asked: false };
  send('في شي أرخص؟');
  await answered(3);
  assert.deepEqual(asked[2].conversation_history.slice(0, 2), [
    { role: 'user', content: 'بدي هدية لأمي' },
    { role: 'assistant', content: 'هذه هدية تناسبها.\n\nالتوصيل يختلف حسب المدينة.', products: [7], asked: true },
  ]);
  assert.deepEqual(['products', 'also', 'asked'].filter((name) => name in kept().at(-1)), []);
});
