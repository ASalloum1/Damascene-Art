import { countryName, editCountry, suggestedCountry } from '@shared/countries.mjs';
import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { flushSync } from 'react-dom';
import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { calm } from '../lib/near';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { addressField, countryField } from './addressField';
import { ADDRESS_FIELDS, ADDRESS_WORDS, deleteAddress, EMPTY_ADDRESS, forgetAddress, saveAddress, useAddresses, useAddressForm, type Address, type AddressForm } from './addresses';
import { forgetDraft, keepDraft, keptDraft } from './draft';
import { useFocusNext } from './useFocusNext';
import { ADDRESSES_COPY } from './words/addresses';

/** How long a deleted address may take to leave the page, in milliseconds. With reduced motion it is gone at once. */
export const LEAVING = 180;
type Which = number | 'new';
/** `name` is the city, with the street when the customer has another address in the same city. `country` is its name in the page's language. */
export type SavedAddress = { id: number; name: string; city: string; street: string; country: string; postalCode: string | null };

const draftOf = (id: Which) => `address.${id}`, OPEN = 'address.open';
const toForm = ({ country, city, street, zip_code }: Address): AddressForm => ({ country: editCountry(country), city, street, zip_code: zip_code ?? '' });

/** The delivery addresses that the checkout offers. One is written or changed at a time. Sets the browser's title. */
export function useAddressBook() {
  const { lang } = useLang();
  const words = ADDRESSES_COPY[lang];
  useTitle(words.title);
  const { data, error, retry } = useAddresses();
  const say = useToast();
  // What was typed before the customer left the page is open again when they come back.
  const [open, setOpen] = useState<{ id: Which; kept: boolean } | null>(() => { const id = keptDraft<Which>(OPEN); return id === null || keptDraft(draftOf(id)) === null ? null : { id, kept: true }; });
  const [asked, setAsked] = useState<number | null>(null);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [busy, setBusy] = useState(false); // while one is being saved, another cannot take its place
  const { place, focus } = useFocusNext<'add' | `edit:${number}` | `delete:${number}`>();

  const cities = (data ?? []).map((one) => one.city.trim().toLowerCase());
  const all = (data ?? []).map((one, at): SavedAddress => ({
    id: one.id, name: cities.some((city, other) => other !== at && city === cities[at]) ? `${one.city}${lang === 'ar' ? '، ' : ', '}${one.street}` : one.city,
    city: one.city, street: one.street, country: countryName(one.country, lang), postalCode: one.zip_code,
  }));
  const editing = open && (open.id === 'new' || all.some(({ id }) => id === open.id)) ? open : null;
  const start = editing && (editing.id === 'new' ? { ...EMPTY_ADDRESS, country: suggestedCountry() } : toForm(data!.find(({ id }) => id === editing.id)!));
  const close = () => { if (editing) focus(editing.id === 'new' ? 'add' : `edit:${editing.id}`); setOpen(null); };
  const deleting = all.find(({ id }) => id === asked) ?? null;

  return {
    state: data ? (data.length ? 'some' as const : 'none' as const) : error !== undefined ? 'failed' as const : 'loading' as const,
    problem: !data && error !== undefined ? errorText(error, lang) : null, retry,
    /** The newest first. */
    addresses: all,
    /** The one that is being changed, 'new', or null. */
    editing: editing?.id ?? null,
    /** While an address is being saved these three do nothing: mark their controls `aria-disabled`. */
    busy, add: () => { if (!busy) setOpen({ id: 'new', kept: false }); }, edit: (id: number) => { if (!busy) setOpen({ id, kept: false }); }, askToDelete: (id: number) => { if (!busy) setAsked(id); },
    /** The refs of the controls that add, change and delete: they get the focus back. */
    addControl: place('add'), editControl: (id: number) => place(`edit:${id}`), deleteControl: (id: number) => place(`delete:${id}`),
    /** For `useAddressEditor`, mounted with `key={editor.id}` while there is one. */
    editor: editing && start && {
      ...editing, start, name: all.find(({ id }) => id === editing.id)?.name ?? null, busy, setBusy, close,
      saved: () => { close(); say({ kind: 'done', text: editing.id === 'new' ? words.added : words.edited }); },
    },
    /** The question before an address is deleted, for `useAddressDeletion`, mounted while there is one. */
    question: deleting && {
      address: deleting, keep: () => { focus(`delete:${deleting.id}`); setAsked(null); },
      deleted: () => {
        const { id } = deleting;
        forgetDraft(draftOf(id));
        setAsked(null); setLeaving(id);
        setTimeout(() => {
          // Without the last address the button that adds one stands elsewhere: the page is drawn first, then it gets the focus.
          flushSync(() => { forgetAddress(id); setLeaving(null); });
          focus('add'); say({ kind: 'done', text: words.deleted });
        }, calm() ? 0 : LEAVING);
      },
    },
    /** Just deleted, and on the page for `LEAVING` milliseconds more. */
    leaving,
  };
}
type Book = ReturnType<typeof useAddressBook>;

/** Writing a new address, or changing one. What is typed stays until it is saved or cancelled, also when another address is opened in between. */
export function useAddressEditor({ id, kept, start, name, busy, setBusy, close, saved }: NonNullable<Book['editor']>) {
  const { lang } = useLang();
  const words = ADDRESSES_COPY[lang];
  const [failure, setFailure] = useState<string | null>(null);
  const [before] = useState(() => keptDraft<AddressForm>(draftOf(id)));
  const address = useAddressForm(before ?? start);
  const form = useRef<HTMLFormElement>(null);
  const typed = ADDRESS_FIELDS.some((field) => address.form[field] !== start[field]), written = address.form;
  useEffect(() => { if (typed) { keepDraft(draftOf(id), written); keepDraft(OPEN, id); } else { forgetDraft(draftOf(id)); forgetDraft(OPEN); } }, [id, typed, written]);
  const leave = () => { forgetDraft(draftOf(id)); forgetDraft(OPEN); };
  const cancel = () => { if (busy) return; leave(); close(); };
  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;
    setFailure(null);
    if (!address.check()) { focusFirstInvalid(form); return; }
    setBusy(true);
    try {
      await saveAddress(address.form, id === 'new' ? undefined : id);
      setBusy(false); leave(); saved();
    } catch (error) {
      setBusy(false);
      if (address.refuse(error)) { focusFirstInvalid(form); return; }
      console.error('useAddressEditor.save: the address was not saved', { address: id, error });
      setFailure(errorText(error, lang, ADDRESS_WORDS));
    }
  };
  return {
    /** «عنوان جديد», or «تعديل عنوان حلب». */
    title: id === 'new' ? words.newAddress : words.editLabel(name ?? ''), isNew: id === 'new',
    /** For the <form>, with `noValidate`. Escape closes it while nothing was typed; in the open list of countries it only closes the list. */
    form, save, busy, onKeyDown: (event: KeyboardEvent) => { if (event.key === 'Escape' && !typed && form.current?.contains(event.target as Node)) { event.preventDefault(); cancel(); } },
    /** For `<CountryField>`. It has the focus when the form opens by a press. */
    country: { ...countryField(address, lang, busy), autoFocus: !kept },
    field: (field: 'city' | 'street' | 'zip_code') => addressField(field, address, lang, busy),
    /** Why it was not saved, beside the button until the next try. */
    failure,
    /** It opened with what was typed earlier. */
    kept: before !== null,
    /** Throws away what was typed. */
    cancel,
  };
}

const gone = ADDRESS_WORDS.byStatus[404];
/** Deleting one address, after the question. */
export function useAddressDeletion({ address, keep, deleted }: NonNullable<Book['question']>) {
  const { lang } = useLang();
  const words = ADDRESSES_COPY[lang];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const keepControl = useRef<HTMLButtonElement>(null);
  useEffect(() => { keepControl.current?.focus(); }, []);
  return {
    question: `${words.confirmMessage[0]}\u2068${address.name}\u2069${words.confirmMessage[1]}`,
    /** The ref of the control that keeps the address. It has the focus when the question opens. */
    keepControl, keep: () => { if (!busy) keep(); }, busy,
    /** For an alert: why it is still there. */
    problem: error === null ? null : errorText(error, lang, { byField: { address_id: [...gone] }, byStatus: { 404: [...gone] } }),
    confirm: async () => {
      if (busy) return;
      setBusy(true); setError(null);
      try { await deleteAddress(address.id); deleted(); } catch (problem) {
        console.error('useAddressDeletion.confirm: the address was not deleted', { address: address.id, error: problem });
        setError(problem); setBusy(false);
      }
    },
  };
}
