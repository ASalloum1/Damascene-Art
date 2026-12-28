import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { setImmediate as turn } from 'node:timers/promises';
import { close, load } from './load.mjs';
import { standIn } from './support/customer.mjs';

// What a browser keeps for this tab.
const kept = new Map();
globalThis.sessionStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value); }, removeItem: (key) => { kept.delete(key); } };

after(close);
const { letGo, make, pictureOf: seen } = await load('picture/making.ts');
const { clearCustomer, confirmCustomer } = await load('lib/customer.ts');
const { ApiError } = await load('lib/answer.ts');
const { hasArabic, plain } = await load('picture/types.ts');
const { handOverWish, handOverScene, wishHandedOver, sceneHandedOver } = await load('requests/scene.ts');
const { leftToday, pictureError, written } = await load('picture/words.ts');

const asked = { text: 'محمد وسارة', hand: 'kufi', craft: 'shell', wish: 'أكبر قليلاً' }, wish = { product: 47, asked };
const picture = (id) => ({ id, image_url: `http://api.test/storage/${id}.jpg`, prompt: asked.wish, product_id: wish.product });
const left = (remaining) => ({ daily_limit: 5, remaining, resets_at: new Date(Date.now() + 3_600_000).toISOString() });
const fields = ({ body }) => Object.fromEntries(body.entries());
/** The answers that are on their way arrive. */
const settle = async () => { for (let i = 0; i < 12; i += 1) await turn(); };

/** The server: `list` is what it has made so far, and `post` answers a new request. */
function server(t, { list = [], remaining = 3, post }) {
  const state = { list, remaining };
  const { calls } = standIn(t, ({ method }) => (method === 'POST' ? post(state) : Response.json({ edits: state.list, allowance: left(state.remaining) })));
  return { state, sent: () => calls.filter(({ method }) => method === 'POST'), asked: () => calls.filter(({ method }) => method === 'GET').map(({ path }) => path) };
}
let customer = 0;
beforeEach(() => { kept.clear(); clearCustomer(); confirmCustomer({ id: customer += 1, first_name: 'ليان', last_name: 'ص' }); });

test('a picture left on the way to an order is for that customer only', () => {
  const scene = { product: 47, address: '/room.jpg' }, made = { ...wish, id: 8, address: '/wish.jpg' };
  handOverScene(scene);
  handOverWish(made);
  assert.deepEqual(sceneHandedOver(), scene);
  assert.deepEqual(wishHandedOver(), made);
  confirmCustomer({ id: customer + 1 });
  assert.deepEqual([sceneHandedOver(), wishHandedOver()], [null, null]);
});

test('a wish goes to the server with the words as text, and the picture waits for whoever asked for it', async (t) => {
  const { sent, asked: lists } = server(t, { list: [picture(4)], post: () => Response.json(picture(5)) });
  const made = make('one', wish);
  assert.deepEqual(seen('one').going.asked, asked);
  assert.equal(seen('two').elsewhere, true);
  await make('two', wish); // one at a time: nothing happens
  await made;
  assert.equal(lists()[0], '/api/customers/scene/customer-edits?purpose=wish&product=47');
  assert.deepEqual(sent().map(fields), [{ source_type: 'catalog', source_product_id: '47', prompt: 'أكبر قليلاً', text: 'محمد وسارة', hand: 'kufi', craft: 'shell' }]);
  assert.deepEqual(seen('one'), { going: null, elsewhere: false, failed: null, made: { id: 5, address: '/storage/5.jpg', product: 47, asked } });
  letGo('one');
  assert.equal(seen('one').made, null);
  assert.equal(kept.size, 0);
});
test('what the customer did not choose is not sent', async (t) => {
  const { sent } = server(t, { post: () => Response.json(picture(5)) });
  await make('one', { product: 47, asked: { text: '', hand: null, craft: null, wish: 'لون أغمق' } });
  assert.deepEqual(sent().map(fields), [{ source_type: 'catalog', source_product_id: '47', prompt: 'لون أغمق' }]);
});
test('a room goes with its photo, and is looked for among the rooms', async (t) => {
  const place = new File(['room'], 'room.jpg', { type: 'image/jpeg' });
  const { sent, asked: lists } = server(t, { post: () => Response.json(picture(5)) });
  await make('one', { product: 47, asked: { text: '', hand: null, craft: null, wish: 'على الطاولة' }, place });
  assert.equal(lists()[0], '/api/customers/scene/customer-edits?purpose=scene&product=47');
  const { place: photo, ...rest } = fields(sent()[0]);
  assert.equal(await photo.text(), 'room');
  assert.deepEqual(rest, { source_type: 'catalog', source_product_id: '47', prompt: 'على الطاولة' });
});
test('nothing is sent when the day is full, or when the server cannot be reached', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { sent, state } = server(t, { remaining: 0, post: () => Response.json(picture(5)) });
  await make('one', wish);
  assert.equal(pictureError(seen('one').failed, 'ar'), 'وصلت إلى الحد اليومي، وهو 5 صور. تستطيع صنع صورة جديدة بعد ساعة واحدة.');
  Object.defineProperty(state, 'list', { get() { throw new TypeError('offline'); } });
  await make('one', wish);
  assert.equal(seen('one').failed.sent, false);
  assert.doesNotMatch(pictureError(seen('one').failed, 'ar'), /فستظهر الصورة/);
  assert.equal(sent().length, 0);
});
for (const [name, lost] of [['the connection breaks', () => { throw new TypeError('gone'); }], ['the same picture is being made already', () => Response.json({ error_code: 'scene.in_progress', message: 'x' }, { status: 409 })]]) {
  test(`when ${name}, the paid picture is looked for, and an older one is never taken for it`, async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.timers.enable({ apis: ['setInterval'] });
    const { state, sent } = server(t, { list: [picture(4)], post: lost });
    await make('one', wish);
    t.mock.timers.tick(5000); await settle();
    assert.ok(seen('one').going, 'still being made');
    state.list = [{ ...picture(10), prompt: 'تغيير آخر من نافذة ثانية' }, picture(9), picture(4)];
    t.mock.timers.tick(5000); await settle();
    assert.deepEqual(seen('one').made, { id: 9, address: '/storage/9.jpg', product: 47, asked });
    assert.equal(sent().length, 1);
  });
}
test('a picture that never comes is given up after three minutes', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() });
  server(t, { post: () => { throw new TypeError('gone'); } });
  await make('one', wish);
  t.mock.timers.tick(175_000); await settle();
  assert.ok(seen('one').going);
  t.mock.timers.tick(10_000); await settle();
  assert.equal(seen('one').going, null);
  assert.equal(pictureError(seen('one').failed, 'ar'), 'لم تُصنع الصورة. ما اخترته وكتبته باقٍ، أعد المحاولة.');
});
test('a reload finds the picture that was being made, and asks for nothing that was never sent', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { state, sent } = server(t, { list: [picture(4)], post: () => new Promise(() => {}) });
  void make('one', wish);
  const early = [...kept];
  await settle();
  const { pictureOf: after } = await load('picture/making.ts?reloaded');
  assert.deepEqual(after('one').going.asked, asked);
  await settle();
  assert.equal(after('one').made, null);
  state.list = [picture(5), picture(4)];
  t.mock.timers.tick(5000); await settle();
  assert.equal(after('one').made.id, 5);
  assert.equal(sent().length, 1);
  // Before the list was here nothing had been sent, so there is nothing to wait for.
  assert.match(early[0][1], /"before":null/);
  kept.set(...early[0]);
  assert.equal((await load('picture/making.ts?early')).pictureOf('one').going, null);
});
test('a picture belongs to the customer who asked for it', async (t) => {
  server(t, { post: () => Response.json(picture(5)) });
  await make('one', wish);
  const first = customer;
  confirmCustomer({ id: customer += 1, first_name: 'سامر', last_name: 'ح' });
  assert.equal(seen('one').made, null);
  confirmCustomer({ id: first, first_name: 'ليان', last_name: 'ص' });
  assert.equal(seen('one').made.id, 5);
});

test('how many pictures are left is said in good Arabic', () => {
  assert.deepEqual([1, 2, 4].map((n) => leftToday(n, 'ar')), ['بقيت لك صورة واحدة اليوم.', 'بقيت لك صورتان اليوم.', 'بقيت لك 4 صور اليوم.']);
  assert.deepEqual([1, 4].map((n) => leftToday(n, 'en')), ['You have 1 picture left today.', 'You have 4 pictures left today.']);
});
test('what is written on the product is said again as text', () => {
  assert.equal(written(asked, 'ar'), '«محمد وسارة»، كوفي، صدف');
  assert.equal(written({ text: 'Sara', hand: null, craft: 'laser' }, 'en'), '“Sara”, Laser engraving');
  assert.equal(written({ text: '', hand: null, craft: 'laser' }, 'ar'), '');
  assert.deepEqual([hasArabic('Sara'), hasArabic('Sara وليان'), plain('  محمد \n وسارة ')], [false, true, 'محمد وسارة']);
});
test('a refusal says what it is about, and never speaks of a room to somebody who sent none', () => {
  const refused = (errors) => ({ error: new ApiError(422, 'validation', 'no', { errors }), sent: true });
  assert.equal(pictureError(refused({ source_product_id: ['x'] }), 'ar'), 'لا نستطيع صنع صورة لهذا المنتج الآن.');
  assert.match(pictureError(refused({ prompt: ['x'] }), 'ar'), /1000 حرف/);
  assert.match(pictureError(refused({ place: ['x'] }), 'ar'), /اختر صورة أخرى/);
  assert.doesNotMatch(pictureError(refused({ text: ['x'] }), 'ar'), /المكان/);
  assert.match(pictureError({ error: new ApiError(503, 'scene.unavailable', '', {}), sent: true }, 'ar'), /بعد قليل/);
});
