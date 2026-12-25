import { countryName, suggestedCountry } from '@shared/countries.mjs';
import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { addressField, countryField } from '../account/addressField';
import { ADDRESS_FIELDS, addressError, EMPTY_ADDRESS, saveAddress, useAddresses, useAddressForm, type AddressForm } from '../account/addresses';
import { forgetDraft, keepDraft, keptDraft } from '../account/draft';
import type { FieldProps } from '../account/fields';
import { useFocusNext } from '../account/useFocusNext';
import { errorText } from '../lib/answer';
import { api, ApiError } from '../lib/api';
import { useLang } from '../lib/lang';
import { mine, useLoad } from '../lib/load';
import { useCart, useSession, type Line } from '../lib/session';
import { useTitle } from '../lib/title';
import { once, soldOutIn, stopped, toOrder, type Refusal } from './checkoutFacts';
import { CHECKOUT, CHECKOUT_ERRORS, CHECKOUT_TROUBLES } from './checkoutWords';
import type { Order } from './orders';
import { SHIPPING } from './words';

export const PERSON_FIELDS = ['first_name', 'last_name', 'phone'] as const;
export type PersonField = (typeof PERSON_FIELDS)[number];
type Person = Record<PersonField, string>;
type Part = PersonField | 'note' | 'address';
/** What is typed and not ordered yet. `person` holds only what was typed over the saved name and phone. */
type Draft = { person: Partial<Person>; note: string; chosen: number | 'new' | null; address: AddressForm | null };
/** What has to be changed before the order can be placed. `person`: the name, the phone or the note. */
export type Refused = 'address' | 'person' | null;
const DRAFT = 'checkout';
const KIND = {
  first_name: { autoComplete: 'given-name' }, last_name: { autoComplete: 'family-name' }, phone: { autoComplete: 'tel', type: 'tel', placeholder: '+963 XXX XXX XXX' },
} as const satisfies Record<PersonField, Partial<FieldProps>>;
const ADDRESS_PARTS = new Set(['address_id', ...ADDRESS_FIELDS]);
const PRICES_CHANGED = 'Cart prices changed. Review the current prices before confirming.';
const EMPTY_CART = new Set(['Your cart is empty.', 'No in progress cart found.']);
const newAddress = (): AddressForm => ({ ...EMPTY_ADDRESS, country: suggestedCountry() });

/** What stands in the way as a whole. Worded while rendering, so that it follows the page's language. */
type Trouble = { kind: 'unsavedAddress' | 'address' | 'prices' | 'empty' } | { kind: 'error'; error: unknown } | null;

/**
 * Who gets the order, where it goes, what is in it, and confirming it. Sets the browser's title. For a signed-in customer.
 * `leave` runs once the order is placed, before /confirmation opens: a page in steps takes their entries out of the history there, so Back leads to the cart.
 */
export function useCheckout(leave?: () => Promise<void>) {
  const { lang } = useLang();
  const words = CHECKOUT[lang], troubles = CHECKOUT_TROUBLES[lang], shipping = SHIPPING[lang];
  useTitle(words.title);
  const { refresh } = useSession();
  const { data: cart, failed: cartFailed, retry: askForCart } = useCart();
  const go = useNavigate();
  const form = useRef<HTMLDivElement>(null);
  const { place, focus } = useFocusNext<'address' | 'save' | 'accept'>();

  const [before] = useState(() => keptDraft<Draft>(DRAFT));
  // The saved name and phone fill the fields until the customer types over them.
  const profile = useLoad(mine('recipient'), () => api<{ data: { profile: Person } }>('/customers/profile').then((answer) => answer.data.profile), 0);
  const [typed, setTyped] = useState<Partial<Person>>(before?.person ?? {});
  const person = Object.fromEntries(PERSON_FIELDS.map((field) => [field, typed[field] ?? profile.data?.[field] ?? ''])) as Person;
  const [note, setNote] = useState(before?.note ?? '');

  const addresses = useAddresses(), saved = addresses.data ?? [];
  const [chosen, setChosen] = useState(before?.chosen ?? null);
  const address = chosen === 'new' ? undefined : saved.find((one) => one.id === chosen) ?? saved[0];
  const writing = Boolean(addresses.data) && !address;
  const [start] = useState(newAddress);
  const entry = useAddressForm(before?.address ?? start), written = entry.form;
  const [saving, setSaving] = useState(false);
  const [addressRefused, setAddressRefused] = useState<unknown>(null);

  const [wrong, setWrong] = useState<Partial<Record<Part, true>>>({});
  const [trouble, setTrouble] = useState<Trouble>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [changed, setChanged] = useState(false);
  const [acceptedPrices, setAcceptedPrices] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [unanswered, setUnanswered] = useState(false); // an order was sent and its answer never came
  // The cart is empty from now on, but this page says so only once the customer has left it for the confirmation.
  const placed = useRef(false);
  useEffect(() => () => { if (placed.current) void refresh({ emptied: true }); }, [refresh]);

  const begun = ADDRESS_FIELDS.some((field) => written[field] !== start[field]);
  useEffect(() => {
    if (placed.current) return;
    if (Object.keys(typed).length || note || chosen !== null || begun) keepDraft(DRAFT, { person: typed, note, chosen, address: begun ? written : null } satisfies Draft); else forgetDraft(DRAFT);
  }, [typed, note, chosen, begun, written]);

  const lines: Line[] = cart?.product_carts ?? [], prices = cart?.price_review_token ?? '';
  const review = Boolean(cart?.price_review_required || changed), accepted = acceptedPrices === prices;
  // The country in use, the one being typed too. Until there is one, the terms are those of Syria.
  const abroad = writing ? written.country !== 'SY' : address?.is_domestic === false;
  // A name that could not be loaded is typed by hand.
  const ready = Boolean(cart && addresses.data && (profile.data || profile.failed));
  const right = (part: Part) => { setWrong((now) => ({ ...now, [part]: undefined })); setTrouble(null); };
  const choose = (which: number | 'new') => { if (confirming || saving) return; setChosen(which); right('address'); };

  const save = async () => {
    if (saving || confirming) return false;
    setAddressRefused(null);
    if (!entry.check()) { focusFirstInvalid(form); return false; }
    setSaving(true);
    try {
      const { id } = await saveAddress(written);
      setChosen(id); right('address'); entry.reset(start); setSaving(false);
      focus('address'); // the form that had it is gone
      return true;
    } catch (error) {
      console.error('useCheckout.save: the address was not saved', { status: error instanceof ApiError ? error.status : 0 });
      setSaving(false);
      if (entry.refuse(error)) focusFirstInvalid(form); else setAddressRefused(error);
      return false;
    }
  };

  const refused = async (error: unknown): Promise<Refused> => {
    if (!(error instanceof ApiError)) { setTrouble({ kind: 'error', error }); setUnanswered(true); await refresh(); return null; }
    const { body, status, code } = error, data = (body.data ?? {}) as { over_limit_items?: Extract<Refusal, { limits: unknown }>['limits']; unavailable_items?: Extract<Refusal, { items: unknown }>['items'] };
    if (status === 422 && code === 'cart_quantity_limit') { setRefusal({ limits: data.over_limit_items ?? [] }); return null; }
    if (status === 422 && body.errors) {
      const fields = Object.keys(body.errors), found = Object.fromEntries(fields.flatMap((field) => (field in KIND || field === 'note' ? [[field, true]] : ADDRESS_PARTS.has(field) ? [['address', true]] : []))) as typeof wrong;
      setWrong(found);
      if (found.address) { focus('address'); addresses.retry(); } // it may be deleted on another device
      if (Object.keys(found).some((part) => part !== 'address')) focusFirstInvalid(form);
      if (fields.includes('payment_method') || !Object.keys(found).length) setTrouble({ kind: 'error', error });
      return found.address ? 'address' : Object.keys(found).length ? 'person' : null;
    }
    if (error.message === PRICES_CHANGED) { setChanged(true); setAcceptedPrices(null); setTrouble({ kind: 'prices' }); await refresh(); return null; }
    if (status === 409 && Array.isArray(data.unavailable_items)) { setRefusal({ items: once(data.unavailable_items) }); await refresh(); return null; }
    if (EMPTY_CART.has(error.message)) { setTrouble({ kind: 'empty' }); await refresh(); return null; }
    setTrouble({ kind: 'error', error });
    return null;
  };

  const confirm = async (): Promise<Refused> => {
    if (confirming || saving || !ready || !cart) return null;
    const missing = PERSON_FIELDS.filter((field) => !person[field].trim());
    setWrong(Object.fromEntries(missing.map((field) => [field, true])));
    setTrouble(null); setRefusal(null);
    if (!address) {
      setTrouble({ kind: 'unsavedAddress' });
      if (!entry.check() || missing.length) focusFirstInvalid(form); else focus('save');
      return 'address';
    }
    if (missing.length) { focusFirstInvalid(form); return 'person'; }
    // A sold-out product shows no price. If it came back in stock meanwhile, the server would accept and charge it, so
    // the customer goes back to the cart first.
    const gone = soldOutIn(lines);
    if (gone.length) { setRefusal({ items: gone }); return null; }
    if (review && !accepted) { setTrouble({ kind: 'prices' }); focus('accept'); return null; }
    let part: Refused;
    setConfirming(true);
    try {
      const { data: { order } } = await api<{ data: { order: Order } }>('/customers/checkout', { method: 'POST', body: {
        first_name: person.first_name.trim(), last_name: person.last_name.trim(), phone: person.phone.trim(), address_id: address.id,
        shipping_type: 'standard', payment_method: cart.payment_method, note: note.trim() || null, ...(review && { price_review_token: cart.price_review_token }),
      } });
      placed.current = true;
      forgetDraft(DRAFT);
      await leave?.();
      await go('/confirmation', { replace: true, state: { order } });
      return null;
    } catch (error) {
      console.error('useCheckout.confirm: the order was not placed', { status: error instanceof ApiError ? error.status : 0 });
      part = await refused(error);
    }
    setConfirming(false);
    return part;
  };

  return {
    /** `empty`: there is nothing to order. Everything else on the page is for `open`. */
    state: cart && !lines.length ? 'empty' as const : 'open' as const,
    /** With `empty`: an order was sent, no answer came, and the cart is empty now. So the order has most likely arrived. */
    maybePlaced: unanswered,
    /** The ref of the element around every field: after a refusal the focus goes to the first wrong one in it. */
    form,
    /** The page opened with what was typed on an earlier visit. */
    kept: before !== null && Boolean(Object.keys(before.person).length || before.note || before.address),

    /** Who gets the order. `state` is `failed` when the saved name and phone could not be loaded: they are typed by hand. */
    person: {
      state: profile.data ? 'here' as const : profile.failed ? 'failed' as const : 'loading' as const,
      field: (field: PersonField): FieldProps => ({
        ...KIND[field], name: field, label: words.fields[field], value: person[field], required: true, readOnly: confirming, error: wrong[field] && troubles[field],
        onChange: (event) => { const value = field === 'phone' ? toLatinDigits(event.target.value) : event.target.value; if (!confirming) { setTyped((now) => ({ ...now, [field]: value })); right(field); } },
      }),
    },
    /** For `<Words>`. May stay empty. */
    note: {
      name: 'note', label: words.fields.note, optional: true, placeholder: words.noteExample, value: note, readOnly: confirming, error: wrong.note && troubles.note,
      onChange: (event: { target: { value: string } }) => { if (!confirming) { setNote(event.target.value); right('note'); } },
    },

    /** Where it goes: a saved address, or a new one that is saved first. */
    address: {
      state: addresses.data ? 'here' as const : addresses.failed ? 'failed' as const : 'loading' as const, retry: addresses.retry,
      /** The newest first; the first is chosen until the customer chooses. Empty for a customer who has none: then a new one is being written. `control` is for its radio button. */
      saved: saved.map((one) => ({
        id: one.id, street: one.street, city: one.city, country: countryName(one.country, lang), postalCode: one.zip_code,
        control: { name: 'address', checked: one.id === address?.id, onChange: () => choose(one.id), ref: one.id === address?.id ? place('address') : undefined },
      })),
      /** The radio button for a new address. Only useful when there are saved ones. */
      another: { name: 'address', checked: writing, onChange: () => choose('new') },
      /** For an alert: the server does not take the chosen address. */
      problem: wrong.address ? troubles.address : null,
      /** The new address that is being written, or null. What was typed stays when a saved one is chosen in between. */
      writing: writing ? {
        /** For a <select> of `countries(lang)` (account/addressField.ts). */
        country: countryField(entry, lang, saving || confirming),
        field: (field: 'city' | 'street' | 'zip_code') => addressField(field, entry, lang, saving || confirming),
        /** Saves it in the account and chooses it. Gives true when it is saved. */
        save, saving, saveLabel: saving ? words.savingAddress : words.saveAddress,
        /** The ref of the control that saves. */
        saveControl: place('save'),
        /** For an alert: why it was not saved, when no field is the reason. */
        problem: addressRefused === null ? null : addressError(addressRefused, lang),
      } : null,
    },

    /** How it is sent and paid. Outside Syria the store agrees on both with the customer: then `abroad` is said instead of the two others. */
    terms: {
      shipping: shipping.standard, courier: abroad ? null : shipping.notice, abroad: abroad ? shipping.abroad : null,
      payment: abroad || !cart ? null : { name: (lang === 'ar' ? cart.payment_method_label : cart.payment_method_label_en) ?? '', how: words.cash },
    },

    /** What is being ordered. */
    order: { state: cart ? 'here' as const : cartFailed ? 'failed' as const : 'loading' as const, retry: askForCart, facts: cart ? toOrder(cart, refusal, lang) : null },
    /** Prices changed since the customer filled the cart: they have to be accepted before the order. Null when nothing changed. `control` is for its checkbox. */
    newPrices: review ? { text: words.review, label: words.accept, control: { checked: accepted, onChange: () => { if (!confirming) { setAcceptedPrices(accepted ? null : prices); setTrouble(null); } }, ref: place('accept') } } : null,

    /** For an alert: the products that stopped the order, and what can be done. */
    stopped: refusal && stopped(refusal, lines, lang),
    /** For an alert: anything else that stopped it. */
    problem: !trouble ? null : trouble.kind === 'error' ? errorText(trouble.error, lang, CHECKOUT_ERRORS) : troubles[trouble.kind],
    /** Said before anybody confirms: the new address has to be saved first. After an attempt `problem` says it. */
    first: writing && !trouble ? troubles.unsavedAddress : null,
    /** Everything needed is loaded. Until then `confirm` does nothing: mark its control `aria-disabled`. */
    ready,
    /** Places the order and opens /confirmation. When something is missing, it says what, and the focus goes there. Gives the part that is wrong, for a page that has to open it first. */
    confirm, confirming, confirmLabel: confirming ? words.confirming : words.confirm,
  };
}
