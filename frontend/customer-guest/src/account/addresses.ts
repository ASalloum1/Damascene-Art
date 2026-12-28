import { usesPostalCode } from '@shared/countries.mjs';
import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { useState } from 'react';
import { api } from '../lib/api';
import { errorText, refusedField, type ErrorWords } from '../lib/answer';
import type { Lang } from '../lib/lang';
import { mine, put, reload, useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { ADDRESSES_COPY } from './words/addresses';

export const ADDRESS_FIELDS = ['country', 'city', 'street', 'zip_code'] as const;
export type AddressField = (typeof ADDRESS_FIELDS)[number];
/** What the customer types. `country` is a code of the shared country list (ADR 0050). */
export type AddressForm = Record<AddressField, string>;
/** As the server has it. `zip_code` is null in a country that has no postal codes, whatever was sent (ADR 0050). */
export type Address = Omit<AddressForm, 'zip_code'> & { zip_code: string | null; id: number; is_domestic?: boolean };
/** 'required' or 'refused', worded by addressField so that it follows the page's language. */
export type AddressTroubles = Partial<Record<AddressField, 'required' | 'refused'>>;
/** An address may stay without a postal code: some countries have none (ADR 0050). */
export const isRequired = (field: AddressField): field is Exclude<AddressField, 'zip_code'> => field !== 'zip_code';

export const EMPTY_ADDRESS: AddressForm = { country: '', city: '', street: '', zip_code: '' };
export const ADDRESS_WORDS = {
  byField: {
    country: ['اختر بلداً من القائمة.', 'Choose a country from the list.'],
    city: ['اسم المدينة طويل جداً، اختصره ثم أعد المحاولة.', 'Shorten the city name and try again.'],
    street: ['اسم الشارع طويل جداً، اختصره ثم أعد المحاولة.', 'Shorten the street and building details and try again.'],
    zip_code: ['الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.', 'Shorten the postal code and try again.'],
  },
  byStatus: { 404: ['لم نجد هذا العنوان في حسابك، ربما حُذف من قبل. حدّث الصفحة.', 'This address is no longer in your account. Refresh the page.'] },
} satisfies ErrorWords;

type Answer = { data: { addresses: Address[] } };
/** The customer's delivery addresses, shared by the addresses page and the checkout. */
export function useAddresses() {
  const key = useSession().user ? mine('addresses') : null;
  return useLoad(key, () => api<Answer>('/customers/addresses').then((answer) => answer.data.addresses ?? []), 0);
}
/** Without a list to change (it failed, or its older answer is still on the way), the list is asked for again. */
function change(how: (list: Address[]) => Address[]) {
  const key = mine('addresses');
  let here = false;
  if (key) put<Address[]>(key, (list) => { here = true; return how(list); });
  if (key && !here) void reload(key);
}

/** Saves a new address, or a change of the one with `id`, and puts the server's answer in the list. A code typed for another country stays behind. */
export async function saveAddress(form: AddressForm, id?: number): Promise<Address> {
  const body = Object.fromEntries(ADDRESS_FIELDS.map((field) => [field, field === 'zip_code' && !usesPostalCode(form.country) ? '' : form[field].trim()]));
  const { data: { address } } = await api<{ data: { address: Address } }>(`/customers/addresses${id === undefined ? '' : `/${id}`}`, { method: id === undefined ? 'POST' : 'PUT', body });
  change((list) => (id === undefined ? [address, ...list] : list.map((one) => (one.id === id ? address : one))));
  return address;
}
export const deleteAddress = (id: number) => api('/customers/addresses/delete', { method: 'POST', body: { address_id: id } });
/** Takes a deleted address off the list. Apart from deleteAddress, so that the page can let it leave first. */
export const forgetAddress = (id: number) => change((list) => list.filter((one) => one.id !== id));

/** The form of one address. */
export function useAddressForm(start: AddressForm) {
  const [form, setForm] = useState(start);
  const [troubles, setTroubles] = useState<AddressTroubles>({});
  return {
    form, troubles,
    change: (field: AddressField, value: string) => { setForm((now) => ({ ...now, [field]: toLatinDigits(value) })); setTroubles((now) => ({ ...now, [field]: undefined })); },
    reset: (next: AddressForm) => { setForm(next); setTroubles({}); },
    /** Gives true when nothing is missing. */
    check: () => { const missing = ADDRESS_FIELDS.filter((field) => isRequired(field) && !form[field].trim()); setTroubles(Object.fromEntries(missing.map((field) => [field, 'required']))); return !missing.length; },
    /** Marks the field that the server refused, if it named one. */
    refuse: (error: unknown) => { const field = refusedField(error, ADDRESS_FIELDS); if (field) setTroubles({ [field]: 'refused' }); return field; },
  };
}
export const addressError = (error: unknown, lang: Lang) => errorText(error, lang, { ...ADDRESS_WORDS, fallback: [ADDRESSES_COPY.ar.addError, ADDRESSES_COPY.en.addError] });
