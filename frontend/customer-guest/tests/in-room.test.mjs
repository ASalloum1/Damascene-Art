import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { standIn } from './support/customer.mjs';

after(close);
const { makeScene, missing, photoProblem, refusedAt, sceneError, sceneName } = await load('room/scenes.ts');
const { EMPTY, fromKept, toKeep } = await load('room/draft.ts');
const { ApiError } = await load('lib/answer.ts');
const { SCENE } = await load('room/words.ts');

const box = { id: 7, name: 'صندوق مربّع', english_name: 'Square box' };
const room = new File(['room'], 'room.jpg', { type: 'image/jpeg' });
const refused = (errors) => new ApiError(422, 'validation', 'no', { errors });

test('a product and a photo of the place are needed, and the text is not', () => {
  assert.deepEqual(missing({ ...EMPTY, piece: box, place: room }), {});
  assert.deepEqual(missing({ ...EMPTY, piece: box, place: room, description: '   ' }), {});
  assert.deepEqual(missing({ ...EMPTY, description: 'على الطاولة' }), { product: 'productMissing', place: 'placeMissing' });
  assert.deepEqual(missing({ ...EMPTY, piece: box }), { place: 'placeMissing' });
  assert.deepEqual(missing({ ...EMPTY, piece: box, place: room, description: 'س'.repeat(1001) }), { description: 'descriptionTooLong' });
});
test('a photo of the place is JPEG, PNG or WebP, up to 10 MB', () => {
  const sized = (type, size) => ({ type, size });
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) assert.equal(photoProblem(sized(type, 10 * 1024 * 1024)), null);
  assert.equal(photoProblem(sized('image/jpeg', 10 * 1024 * 1024 + 1)), 'photoSize');
  assert.equal(photoProblem(sized('application/pdf', 5)), 'photoType');
  assert.equal(photoProblem(sized('image/heic', 5)), 'photoType');
});
test('a refusal is said beside the slot that it is about', () => {
  assert.deepEqual(refusedAt(refused({ source_product_id: ['x'] })), { product: 'productRefused' });
  assert.deepEqual(refusedAt(refused({ place: ['x'] })), { place: 'placeRefused' });
  assert.deepEqual(refusedAt(refused({ prompt: ['x'] })), { description: 'descriptionTooLong' });
  assert.deepEqual(refusedAt(new ApiError(413, null, '', {})), { place: 'photoSize' });
});
test('a failure that is about no slot is said once, and never as a missing text', () => {
  for (const error of [new ApiError(429, 'rate_limited', '', {}, 30), new ApiError(503, 'scene.unavailable', '', {}), refused({ other: ['x'] }), new TypeError('no answer')]) {
    assert.equal(refusedAt(error), null);
    assert.ok(sceneError(error, 'ar'));
  }
  assert.match(sceneError(new ApiError(429, 'rate_limited', '', {}, 7200), 'en'), /tomorrow/);
  assert.doesNotMatch(sceneError(new ApiError(429, 'rate_limited', '', {}, 30), 'en'), /tomorrow/);
});

test('why a picture was not made follows the language, and the server text is never shown', () => {
  const said = 'خدمة توليد المشاهد غير متاحة حالياً.', failed = (status, code) => new ApiError(status, code, said, { message: said });
  assert.equal(sceneError(failed(503, 'scene.unavailable'), 'ar'), 'لا نستطيع صنع الصور الآن. أعد المحاولة بعد قليل.');
  assert.equal(sceneError(failed(503, 'scene.unavailable'), 'en'), 'We cannot make pictures right now. Try again shortly.');
  assert.match(sceneError(failed(429, 'rate_limited'), 'en'), /^Too many/);
  // The same picture asked for again while the first one is still being made.
  assert.equal(sceneError(failed(409, 'scene.in_progress'), 'ar'), 'هذه الصورة تُصنع الآن. انتظر حتى تكتمل.');
  assert.equal(sceneError(failed(409, 'scene.in_progress'), 'en'), 'This picture is being made now. Wait until it is finished.');
  assert.match(sceneError(failed(422, 'validation'), 'en'), /photo/);
  assert.match(sceneError(failed(500, 'something_new'), 'en'), /^The picture was not made/);
});

test('a reload keeps the product and the text, and says that the photo is gone', () => {
  const back = fromKept(toKeep({ ...EMPTY, piece: box, place: room, description: 'قرب النافذة' }));
  assert.deepEqual([back.piece.id, back.description, back.place, back.placeLost], [7, 'قرب النافذة', null, true]);
  assert.equal(fromKept(toKeep(back)).placeLost, true, 'a second reload still says it');
  assert.equal(fromKept(toKeep({ ...EMPTY, piece: box })).placeLost, false, 'there was no photo to lose');
});
test('what is kept never holds the photo or its name', () => {
  assert.doesNotMatch(toKeep({ ...EMPTY, place: new File(['x'], 'my-bedroom.jpg', { type: 'image/jpeg' }) }), /bedroom/);
});
test('nothing kept, or something else, begins with an empty page', () => {
  for (const text of [null, '', 'not json', 'null', '[]', '"x"']) assert.deepEqual(fromKept(text), EMPTY);
});
test('a picture that the server cannot be making any more is not waited for', () => {
  const since = Date.now();
  assert.deepEqual(fromKept(toKeep({ ...EMPTY, making: { since, before: 3 } })).making, { since, before: 3 });
  assert.equal(fromKept(toKeep({ ...EMPTY, making: { since: since - 181_000, before: 3 } })).making, null);
});

test('a picture is called by its text, or by a name of its own', () => {
  for (const lang of ['ar', 'en']) {
    assert.equal(sceneName({ prompt: 'on the shelf' }, lang), 'on the shelf');
    assert.equal(sceneName({ prompt: ' ' }, lang), SCENE[lang].scene);
    const [first, second] = [1, 2].map((at) => SCENE[lang].showAgain(SCENE[lang].scene, at));
    assert.notEqual(first, second, 'two pictures without a text can be told apart');
    for (const said of [first, second]) assert.ok(said.includes(SCENE[lang].scene));
  }
});

test('the server gets the number of the product and the photo of the place, and no picture of the product', async (t) => {
  const { calls } = standIn(t, () => Response.json({ id: 4, image_url: 'http://api.test/scenes/4?signature=s' }));
  const made = await makeScene(box, room, '  ', new AbortController().signal);
  const [{ path, method, body: form }, ...more] = calls;
  assert.deepEqual([path, method, more], ['/api/customers/scene/customer-edit', 'POST', []]);
  assert.deepEqual([...form.keys()].sort(), ['place', 'prompt', 'source_product_id', 'source_type']);
  assert.deepEqual([form.get('source_type'), form.get('source_product_id'), form.get('prompt'), form.get('place').size], ['catalog', '7', '', 4]);
  assert.deepEqual(made, { id: 4, address: '/scenes/4?signature=s', prompt: '' });
});
