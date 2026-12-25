import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { countries } from '../account/addressField';
import { useAddressBook, useAddressDeletion, useAddressEditor, type SavedAddress } from '../account/useAddressBook';
import { useSettle } from '../account/useSettle';
import { ADDRESS_FIELD_WORDS, ADDRESSES_COPY } from '../account/words/addresses';
import { KEPT_WORDS } from '../account/words/guest';
import { useLang } from '../lib/lang';
import { Dialog } from '../parts/Dialog';
import { Field, Select, Words } from '../parts/Field';
import { Help } from '../parts/Help';
import { Failed } from '../parts/States';
import '../styles/addresses-paper.css';

type Book = ReturnType<typeof useAddressBook>;

/** The addresses as the courier reads them: a label on a parcel. One is written on the label itself. */
export function Addresses() {
  const { t, lang } = useLang();
  const { addControl, editControl, deleteControl, ...book } = useAddressBook(), words = ADDRESSES_COPY[lang];
  const labels = useSettle<HTMLUListElement>(`${book.editing} ${book.addresses.map(({ id }) => id).join()}`);
  const adding = book.editing === 'new', empty = book.state === 'none' && !adding;
  const add = <button type="button" className="solid" ref={addControl} onClick={book.add} aria-disabled={book.busy || undefined}>{words.add}</button>;
  return (
    <div className="easy">
      <div className="ad">
        <header className="ad-head">
          <h1>{words.title}</h1>
          <p>{book.state === 'some' ? <>{words.count(book.addresses.length)}. {t('تختار منها عند إتمام الطلب.', 'You choose from them at checkout.')}</> : words.intro}</p>
          {!adding && !empty && book.state !== 'loading' && add}
          <Link className="link" to="/account">{t('إلى حسابي', 'To my account')}</Link>
        </header>
        <div className="ad-all">
          {book.state === 'loading' && <p role="status" aria-busy="true">{words.loading}…</p>}
          {book.state === 'failed' && <Failed onRetry={book.retry}><strong>{words.loadError}.</strong> {book.problem}</Failed>}
          {empty && <div className="ad-place"><h2>{words.emptyTitle}</h2><p>{words.emptyText}</p>{add}</div>}
          <ul ref={labels}>
            {adding && book.editor && <li key="new"><Editor of={book.editor} /></li>}
            {book.addresses.map((one) => (
              <li key={one.id} data-leaving={book.leaving === one.id || undefined}>
                {book.editing === one.id && book.editor ? <Editor of={book.editor} /> : <><Label of={one} />
                  <div className="ad-do">
                    <button type="button" className="outline" ref={editControl(one.id)} onClick={() => book.edit(one.id)} aria-label={`${t('تعديل العنوان', 'Edit the address')}: ${one.name}`} aria-disabled={book.busy || undefined}>{t('تعديل العنوان', 'Edit the address')}</button>
                    <button type="button" className="link" ref={deleteControl(one.id)} onClick={() => book.askToDelete(one.id)} aria-label={`${words.delete}: ${one.name}`} aria-disabled={book.busy || undefined}>{words.delete}</button>
                  </div></>}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {book.question && <Question of={book.question} />}
      <Help />
    </div>
  );
}

/** How small the city must be written, so that its longest word stays on the label. */
const rootOf = (city: string) => Math.max(5, city.length * 0.62, ...city.split(/\s+/).map((word) => word.length)).toFixed(1);
const Paper = ({ city, children }: { city: string; children: ReactNode }) => <div className="ad-paper" style={{ '--root': rootOf(city) } as CSSProperties}>{children}</div>;

function Label({ of }: { of: SavedAddress }) {
  const { lang } = useLang();
  return (
    <Paper city={of.city}>
      <p className="ad-city"><bdi>{of.city}</bdi></p>
      <p className="ad-street"><bdi>{of.street}</bdi></p>
      <p className="ad-far"><span>{of.country}</span><span>{ADDRESSES_COPY[lang].zip} <b><bdi dir="ltr">{of.postalCode}</bdi></b></span></p>
    </Paper>
  );
}

/** The same label while it is written: what is typed stands there at once as the courier will read it. */
function Editor({ of }: { of: NonNullable<Book['editor']> }) {
  const { t, lang } = useLang();
  const { form, country, field, ...editor } = useAddressEditor(of), words = ADDRESSES_COPY[lang], { value: countryNow, label: countryName, ...rest } = country;
  // An example inside a field would look like something already written.
  const given = (name: 'city' | 'street' | 'zip_code') => { const { placeholder, ...props } = field(name); return { ...props, hint: t(`مثلاً: ${placeholder}`, `For example: ${placeholder}`) }; };
  const { value: street, error: streetWrong, hint: streetHint, label: streetName, onChange: writeStreet, readOnly } = given('street');
  return (
    <form ref={form} className="ad-form" onSubmit={editor.save} onKeyDown={editor.onKeyDown} noValidate aria-label={editor.title}>
      <Paper city={field('city').value}>
        <h2>{editor.isNew ? words.newAddress : t('تعديل العنوان', 'Edit the address')}</h2>
        {editor.kept && <p>{KEPT_WORDS[lang]}</p>}
        <Select {...rest} label={countryName} value={countryNow} className="ad-in-country"><option value="" disabled>{ADDRESS_FIELD_WORDS[lang].chooseCountry}</option>{countries(lang).map((one) => <option key={one.value} value={one.value}>{one.label}</option>)}</Select>
        <Field {...given('city')} className="ad-in-city" />
        {/* A long street stays in sight. It is one line for the courier, so Enter saves, as in the other fields. */}
        <Words name="street" autoComplete="street-address" label={streetName} hint={streetHint} error={streetWrong} value={street} readOnly={readOnly} required rows={1} className="ad-in-street" onChange={(event) => writeStreet({ target: { value: event.target.value.replace(/\s*\n\s*/g, ' ') } })} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
        <Field {...given('zip_code')} className="ad-in-code" />
      </Paper>
      <div className="ad-do"><button className="solid" aria-disabled={editor.busy || undefined}>{editor.busy ? words.saving : editor.isNew ? words.save : words.saveEdit}</button><button type="button" className="outline" onClick={editor.cancel} aria-disabled={editor.busy || undefined}>{t('إلغاء', 'Cancel')}</button></div>
    </form>
  );
}

function Question({ of }: { of: NonNullable<Book['question']> }) {
  const { lang } = useLang();
  const { question, keepControl, keep, busy, problem, confirm } = useAddressDeletion(of), words = ADDRESSES_COPY[lang];
  return (
    <Dialog title={words.delete} onClose={keep} busy={busy}>
      <p>{question}</p>
      {problem && <p className="trouble" role="alert">{problem}</p>}
      <div className="dialog-do"><button type="button" className="solid" ref={keepControl} onClick={keep} aria-disabled={busy || undefined}>{words.keep}</button><button type="button" className="outline" onClick={() => void confirm()} aria-disabled={busy || undefined}>{words.confirmDelete}</button></div>
    </Dialog>
  );
}
