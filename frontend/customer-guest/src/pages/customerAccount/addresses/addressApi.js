import { readCustomerResponse } from '../../../utils/customerApi.js';
import { ADDRESS_SAVE_COPY } from '../../../utils/addressCopy.js';

export const ADDRESS_FIELDS = ['country', 'city', 'street', 'zip_code'];
export const ADDRESS_FIELD_ERRORS = {
  country: { ar: ADDRESS_SAVE_COPY.byField.country, en: 'Choose a country from the list.' },
  city: { ar: ADDRESS_SAVE_COPY.byField.city, en: 'Shorten the city name and try again.' },
  street: { ar: ADDRESS_SAVE_COPY.byField.street, en: 'Shorten the street and building details and try again.' },
  zip_code: { ar: ADDRESS_SAVE_COPY.byField.zip_code, en: 'Shorten the postal code and try again.' },
};
const gone = {
  ar: 'لم نجد هذا العنوان في حسابك، ربما حُذف من قبل. حدّث الصفحة.',
  en: 'This address is no longer in your account. Refresh the page.',
};

export async function saveAddress({ baseUrl, buildRequestInit, customerFetch }, form, id, lang) {
  const path = id == null ? '/api/customers/addresses' : '/api/customers/addresses/' + id;
  const response = await customerFetch(baseUrl + path, buildRequestInit({
    method: id == null ? 'POST' : 'PUT',
    headers: { 'Accept-Language': lang },
    body: JSON.stringify(Object.fromEntries(ADDRESS_FIELDS.map((field) => [field, form[field].trim()]))),
  }));
  const data = await readCustomerResponse(response, {
    lang,
    byField: ADDRESS_FIELD_ERRORS,
    byStatus: { 404: gone },
  });
  return data?.data?.address;
}

export async function deleteAddress({ baseUrl, buildRequestInit, customerFetch }, addressId, lang) {
  const response = await customerFetch(`${baseUrl}/api/customers/addresses/delete`, buildRequestInit({
    method: 'POST',
    body: JSON.stringify({ address_id: addressId }),
  }));
  await readCustomerResponse(response, { lang, byField: { address_id: gone }, byStatus: { 404: gone } });
}
