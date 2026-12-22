import assert from 'node:assert/strict';
import test from 'node:test';
import { deleteAddress, saveAddress } from '../src/pages/customerAccount/addresses/addressApi.js';

const address = { country: 'SY', city: 'Damascus', street: 'Straight Street', zip_code: '01002' };

test('a rejected country asks the customer to select from the list', async () => {
  for (const [lang, message] of [['ar', 'اختر بلداً من القائمة.'], ['en', 'Choose a country from the list.']]) {
    const api = customerApi(Response.json({ errors: { country: ['Invalid country'] } }, { status: 422 }));
    await assert.rejects(saveAddress(api, address, null, lang), { status: 422, message });
  }
});

function customerApi(response) {
  const requests = [];
  return {
    requests,
    baseUrl: '',
    buildRequestInit: (init) => init,
    customerFetch: async (path, { method, body }) => {
      requests.push({ path, method, body: JSON.parse(body) });
      return response;
    },
  };
}

test('editing sends only trimmed address fields to the selected address and returns the saved record', async () => {
  const saved = { ...address, id: 17, street: 'Straight Street 1' };
  const api = customerApi(Response.json({ data: { address: saved } }));
  const result = await saveAddress(api, { ...address, id: 18, street: ' Straight Street ' }, 17, 'ar');
  assert.deepEqual(api.requests, [{ path: '/api/customers/addresses/17', method: 'PUT', body: address }]);
  assert.deepEqual(result, saved);
});

test('confirmation posts the selected address_id and a refusal leaves deletion unsuccessful', async () => {
  const api = customerApi(Response.json({ message: 'Address not found for your account.' }, { status: 404 }));
  await assert.rejects(deleteAddress(api, 17, 'ar'), {
    status: 404,
    message: 'لم نجد هذا العنوان في حسابك، ربما حُذف من قبل. حدّث الصفحة.',
  });
  assert.deepEqual(api.requests, [{ path: '/api/customers/addresses/delete', method: 'POST', body: { address_id: 17 } }]);
});

test('adding uses the collection and localizes the rejected field instead of displaying Laravel text', async () => {
  const api = customerApi(Response.json({
    message: 'Validation failed.', errors: { zip_code: ['Too long.'] },
  }, { status: 422 }));
  await assert.rejects(saveAddress(api, address, null, 'ar'), {
    status: 422,
    message: 'الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.',
  });
  assert.deepEqual(api.requests, [{ path: '/api/customers/addresses', method: 'POST', body: address }]);
});

test('a refused update in English identifies the unavailable address and hides server text', async () => {
  const api = customerApi(Response.json({ message: 'Address not found for your account.' }, { status: 404 }));
  await assert.rejects(saveAddress(api, address, 17, 'en'), {
    status: 404,
    message: 'This address is no longer in your account. Refresh the page.',
  });
});
