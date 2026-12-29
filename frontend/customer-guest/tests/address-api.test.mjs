import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { close, load } from './load.mjs';
import { failure, standIn } from './support/customer.mjs';

after(close);
const { ADDRESS_WORDS, deleteAddress, saveAddress } = await load('account/addresses.ts');
const { errorText } = await load('lib/answer.ts');

const address = { country: 'DE', city: 'Leipzig', street: 'Karl-Liebknecht-Straße 58', zip_code: '04275' };
const refused = (t, status, answer) => standIn(t, () => Response.json(answer, { status })).calls;
const sent = (calls) => calls.map(({ path, method, body }) => ({ path, method, body }));

test('a rejected country asks the customer to select from the list', async (t) => {
  refused(t, 422, { errors: { country: ['Invalid country'] } });
  const error = await failure(saveAddress(address));
  assert.equal(error.status, 422);
  assert.equal(errorText(error, 'ar', ADDRESS_WORDS), 'اختر بلداً من القائمة.');
  assert.equal(errorText(error, 'en', ADDRESS_WORDS), 'Choose a country from the list.');
});

test('editing sends only trimmed address fields to the selected address and returns the saved record', async (t) => {
  const saved = { ...address, id: 17, street: 'Karl-Liebknecht-Straße 60' };
  const { calls } = standIn(t, () => Response.json({ data: { address: saved } }));
  assert.deepEqual(await saveAddress({ ...address, id: 18, street: ` ${address.street} ` }, 17), saved);
  assert.deepEqual(sent(calls), [{ path: '/api/customers/addresses/17', method: 'PUT', body: address }]);
});

// ADR 0050: Syria has no postal codes.
test('a postal code typed for another country stays behind', async (t) => {
  const { calls } = standIn(t, () => Response.json({ data: { address } }));
  await saveAddress({ ...address, country: 'SY' });
  assert.deepEqual(calls[0].body, { ...address, country: 'SY', zip_code: '' });
});

test('confirmation posts the selected address_id and a refusal leaves deletion unsuccessful', async (t) => {
  const calls = refused(t, 404, { message: 'Address not found for your account.' });
  const error = await failure(deleteAddress(17));
  assert.equal(error.status, 404);
  assert.equal(errorText(error, 'ar', ADDRESS_WORDS), 'لم نجد هذا العنوان في حسابك، ربما حُذف من قبل. حدّث الصفحة.');
  assert.deepEqual(sent(calls), [{ path: '/api/customers/addresses/delete', method: 'POST', body: { address_id: 17 } }]);
});

test('adding uses the collection and localizes the rejected field instead of displaying Laravel text', async (t) => {
  const calls = refused(t, 422, { message: 'Validation failed.', errors: { zip_code: ['Too long.'] } });
  const error = await failure(saveAddress(address));
  assert.equal(errorText(error, 'ar', ADDRESS_WORDS), 'الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.');
  assert.deepEqual(sent(calls), [{ path: '/api/customers/addresses', method: 'POST', body: address }]);
});

test('a refused update in English identifies the unavailable address and hides server text', async (t) => {
  refused(t, 404, { message: 'Address not found for your account.' });
  assert.equal(errorText(await failure(saveAddress(address, 17)), 'en', ADDRESS_WORDS), 'This address is no longer in your account. Refresh the page.');
});
