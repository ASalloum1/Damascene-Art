import { countryName, editCountry, suggestedCountry } from '@shared/countries.mjs';
import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react';
import { flushSync } from 'react-dom';
import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { calm } from '../lib/near';
import { useTitle } from '../lib/title';
import { useToast } from '../lib/toast';
import { Dialog } from '../parts/Dialog';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import '../styles/account-pages.css';
import '../styles/addresses.css';
import { AddressFields } from './AddressFields';
import { ADDRESS_WORDS, deleteAddress, EMPTY_ADDRESS, forgetAddress, saveAddress, useAddresses, useAddressForm, type Address, type AddressForm } from './addresses';
import { useFocusNext } from './useFocusNext';
import { useSettle } from './useSettle';
import { ADDRESSES_COPY } from './words/addresses';

const NEW = 'new';
const LEAVING = 180;
const toForm = ({ country, city, street, zip_code }: Address): AddressForm => ({ country: editCountry(country), city, street, zip_code });

/** The delivery addresses of the checkout. One at a time is edited in its own place, or a new one above them. */
export function Addresses() {
  const { t, lang } = useLang();
  const words = ADDRESSES_COPY[lang];
  useTitle(t('عناويني', 'My Addresses'));
  const { data: list, error, retry } = useAddresses();
  const say = useToast();
  const [open, setOpen] = useState<number | typeof NEW | null>(null);
  const [asked, setAsked] = useState<Address | null>(null);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [busy, setBusy] = useState(false); // while one is being saved, another cannot take its place
  const page = useRef<HTMLDivElement>(null);
  const rows = useSettle<HTMLUListElement>(`${open}:${list?.map((one) => one.id)}`);

  const focus = useFocusNext(page);
  const close = () => { focus(open === NEW ? '.addresses-add' : `[data-edit='${open}']`); setOpen(null); };
  const removed = (id: number) => {
    setAsked(null);
    setLeaving(id);
    setTimeout(() => { flushSync(() => { forgetAddress(id); setLeaving(null); }); focus('.addresses-add'); say({ kind: 'done', text: words.deleted }); }, calm() ? 0 : LEAVING);
  };
  const add = <button type="button" className="solid addresses-add" onClick={() => setOpen(NEW)} disabled={busy}><Plus aria-hidden /> {words.add}</button>;

  return (
    <div className="page acct-page" ref={page}>
      <PageHead title={words.title} side={list && list.length > 0 && open !== NEW ? add : undefined}>{words.intro} {list && list.length > 0 && <strong>{words.count(list.length)}</strong>}</PageHead>
      {!list ? (error ? <Failed onRetry={retry}><strong>{words.loadError}</strong><br />{errorText(error, lang)}</Failed> : <Waiting text={words.loading} />)
        : (
          <>
            <ul className="addresses" ref={rows}>
              {open === NEW && (
                <li key={NEW}><Form id={NEW} title={words.newAddress} start={{ ...EMPTY_ADDRESS, country: suggestedCountry() }} button={words.save} busy={busy} setBusy={setBusy} onClose={close} onSaved={() => { close(); say({ kind: 'done', text: words.added }); }} /></li>
              )}
              {list.map((one) => (
                <li key={one.id} data-leaving={leaving === one.id || undefined}>
                  {open === one.id ? (
                    <Form id={one.id} title={<>{words.editAddressOf} <bdi>{one.city}</bdi></>} start={toForm(one)} button={words.saveEdit} busy={busy} setBusy={setBusy} onClose={close} onSaved={() => { close(); say({ kind: 'done', text: words.edited }); }} />
                  ) : (
                    <article className="addr" aria-labelledby={`address-${one.id}`}>
                      <h2 id={`address-${one.id}`}><bdi>{one.city}</bdi></h2>
                      <div className="addr-place">
                        <p><bdi>{one.street}</bdi></p>
                        <p><bdi>{countryName(one.country, lang)}</bdi>{t('، ', ', ')}{words.zip} <bdi dir="ltr">{one.zip_code}</bdi></p>
                      </div>
                      <div className="addr-do">
                        <button type="button" className="quiet" data-edit={one.id} onClick={() => setOpen(one.id)} disabled={busy} aria-label={words.editLabel(one.city)}><Pencil aria-hidden /> {words.edit}</button>
                        <button type="button" className="icon" onClick={() => setAsked(one)} disabled={busy} aria-label={words.deleteLabel(one.city)}><Trash2 aria-hidden /></button>
                      </div>
                    </article>
                  )}
                </li>
              ))}
            </ul>
            {list.length === 0 && open === null && <Empty action={add}><strong>{words.emptyTitle}</strong><p>{words.emptyText}</p></Empty>}
          </>
        )}
      {asked && <Delete address={asked} onKeep={() => setAsked(null)} onDeleted={() => removed(asked.id)} />}
    </div>
  );
}

type FormProps = { id: number | typeof NEW; title: ReactNode; start: AddressForm; button: string; busy: boolean; setBusy: (busy: boolean) => void; onClose: () => void; onSaved: () => void };

function Form({ id, title, start, button, busy, setBusy, onClose, onSaved }: FormProps) {
  const { lang } = useLang();
  const words = ADDRESSES_COPY[lang];
  const address = useAddressForm(start);
  const say = useToast();
  const box = useRef<HTMLElement>(null), head = useId();
  useEffect(() => { box.current?.querySelector('select')?.focus(); }, []);
  const keys = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) { event.preventDefault(); onClose(); } };
  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!address.check()) { focusFirstInvalid(box); return; }
    setBusy(true);
    try {
      await saveAddress(address.form, id === NEW ? undefined : id);
      setBusy(false);
      onSaved();
    } catch (error) {
      setBusy(false);
      if (address.refuse(error)) { focusFirstInvalid(box); return; }
      console.error('Addresses.save: the address was not saved', { address: id, error });
      say({ kind: 'error', text: errorText(error, lang, ADDRESS_WORDS) });
    }
  };
  return (
    <section className="panel addr-form" ref={box} aria-labelledby={head} onKeyDown={keys}>
      <header><h2 id={head}>{title}</h2><button type="button" className="icon" onClick={onClose} disabled={busy} aria-label={words.close}><X aria-hidden /></button></header>
      <form onSubmit={save} noValidate>
        <AddressFields of={address} id={`address-${id}`} disabled={busy} />
        <button className="solid" disabled={busy}>{busy ? words.saving : button}</button>
      </form>
    </section>
  );
}

const gone = ADDRESS_WORDS.byStatus[404];

function Delete({ address, onKeep, onDeleted }: { address: Address; onKeep: () => void; onDeleted: () => void }) {
  const { lang } = useLang();
  const words = ADDRESSES_COPY[lang];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => { keep.current?.focus(); }, []);
  const remove = async () => {
    setBusy(true); setError(null);
    try {
      await deleteAddress(address.id);
      onDeleted();
    } catch (problem) {
      console.error('Addresses.remove: the address was not deleted', { address: address.id, error: problem });
      setError(problem); setBusy(false);
    }
  };
  return (
    <Dialog title={words.delete} onClose={onKeep} busy={busy}>
      <p>{words.confirmMessage[0]}<bdi>{address.city}</bdi>{words.confirmMessage[1]}</p>
      {error !== null && <p className="trouble" role="alert">{errorText(error, lang, { byField: { address_id: [...gone] }, byStatus: { 404: [...gone] } })}</p>}
      <div className="dialog-do">
        <button type="button" className="solid" onClick={remove} disabled={busy}><Trash2 aria-hidden /> {words.confirmDelete}</button>
        <button type="button" className="quiet" ref={keep} onClick={onKeep} disabled={busy}>{words.keep}</button>
      </div>
    </Dialog>
  );
}
