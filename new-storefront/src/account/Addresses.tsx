import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useId } from 'react';
import { useLang } from '../lib/lang';
import { Field, Select } from '../parts/Field';
import { Dialog } from '../parts/Dialog';
import { Empty, Failed, PageHead, Waiting } from '../parts/States';
import '../styles/account-pages.css';
import '../styles/addresses.css';
import { countries } from './addressField';
import { useAddressBook, useAddressDeletion, useAddressEditor } from './useAddressBook';
import { useSettle } from './useSettle';
import { ADDRESS_FIELD_WORDS, ADDRESSES_COPY } from './words/addresses';
import { KEPT_WORDS } from './words/guest';

/** The delivery addresses of the checkout. One at a time is edited in its own place, or a new one above them. */
export function Addresses() {
  const { lang } = useLang();
  const words = ADDRESSES_COPY[lang];
  const { state, problem, retry, addresses, editing, busy, add, edit, askToDelete, addControl, editControl, deleteControl, editor, question, leaving } = useAddressBook();
  const rows = useSettle<HTMLUListElement>(`${editing}:${addresses.map(({ id }) => id)}`);
  const addButton = <button type="button" className="solid addresses-add" ref={addControl} onClick={add} aria-disabled={busy || undefined}><Plus aria-hidden /> {words.add}</button>;
  return (
    <div className="page acct-page">
      <PageHead title={words.title} side={state === 'some' && editing !== 'new' ? addButton : undefined}>{words.intro} {state === 'some' && <strong>{words.count(addresses.length)}</strong>}</PageHead>
      {state === 'failed' ? <Failed onRetry={retry}><strong>{words.loadError}</strong><br />{problem}</Failed> : state === 'loading' ? <Waiting text={words.loading} />
        : (
          <>
            <ul className="addresses" ref={rows}>
              {editing === 'new' && editor && <li key="new"><Form key="new" editor={editor} /></li>}
              {addresses.map(({ id, name, city, street, country, postalCode }) => (
                <li key={id} data-leaving={leaving === id || undefined}>
                  {editing === id && editor ? <Form key={id} editor={editor} /> : (
                    <article className="addr" aria-labelledby={`address-${id}`}>
                      <h2 id={`address-${id}`}><bdi>{city}</bdi></h2>
                      <div className="addr-place">
                        <p><bdi>{street}</bdi></p>
                        <p><bdi>{country}</bdi>{lang === 'ar' ? '، ' : ', '}{words.zip} <bdi dir="ltr">{postalCode}</bdi></p>
                      </div>
                      <div className="addr-do">
                        <button type="button" className="quiet" ref={editControl(id)} onClick={() => edit(id)} aria-disabled={busy || undefined} aria-label={words.editLabel(name)}><Pencil aria-hidden /> {words.edit}</button>
                        <button type="button" className="icon" ref={deleteControl(id)} onClick={() => askToDelete(id)} aria-disabled={busy || undefined} aria-label={words.deleteLabel(name)}><Trash2 aria-hidden /></button>
                      </div>
                    </article>
                  )}
                </li>
              ))}
            </ul>
            {state === 'none' && editing === null && <Empty action={addButton}><strong>{words.emptyTitle}</strong><p>{words.emptyText}</p></Empty>}
          </>
        )}
      {question && <Delete of={question} />}
    </div>
  );
}

type Book = ReturnType<typeof useAddressBook>;
function Form({ editor }: { editor: NonNullable<Book['editor']> }) {
  const { lang } = useLang();
  const words = ADDRESSES_COPY[lang];
  const head = useId();
  const { title, isNew, form, save, busy, onKeyDown, country, field, kept, cancel } = useAddressEditor(editor);
  return (
    <section className="panel addr-form" aria-labelledby={head} onKeyDown={onKeyDown}>
      <header><h2 id={head}>{title}</h2><button type="button" className="icon" onClick={cancel} aria-disabled={busy || undefined} aria-label={words.close}><X aria-hidden /></button></header>
      <form ref={form} onSubmit={save} noValidate>
        {kept && <p>{KEPT_WORDS[lang]}</p>}
        <Select {...country}>
          <option value="" disabled>{ADDRESS_FIELD_WORDS[lang].chooseCountry}</option>
          {countries(lang).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </Select>
        <Field {...field('city')} />
        <Field {...field('street')} />
        <Field {...field('zip_code')} />
        <button className="solid" aria-disabled={busy || undefined}>{busy ? words.saving : isNew ? words.save : words.saveEdit}</button>
      </form>
    </section>
  );
}

function Delete({ of }: { of: NonNullable<Book['question']> }) {
  const { lang } = useLang();
  const words = ADDRESSES_COPY[lang];
  const { question, keepControl, keep, busy, problem, confirm } = useAddressDeletion(of);
  return (
    <Dialog title={words.delete} onClose={keep} busy={busy}>
      <p>{question}</p>
      {problem && <p className="trouble" role="alert">{problem}</p>}
      <div className="dialog-do">
        <button type="button" className="solid" onClick={() => void confirm()} aria-disabled={busy || undefined}><Trash2 aria-hidden /> {words.confirmDelete}</button>
        <button type="button" className="quiet" ref={keepControl} onClick={keep} aria-disabled={busy || undefined}>{words.keep}</button>
      </div>
    </Dialog>
  );
}
