import { Link } from 'react-router';
import { useAddressBook, useAddressDeletion, useAddressEditor } from '../account/useAddressBook';
import { useSettle } from '../account/useSettle';
import { ADDRESSES_COPY } from '../account/words/addresses';
import { KEPT_WORDS } from '../account/words/guest';
import { useLang } from '../lib/lang';
import { Dialog } from '../parts/Dialog';
import { Help } from '../parts/Help';
import { Failed } from '../parts/States';
import { Trouble } from '../parts/Trouble';
import { LabelFields, Paper, Written } from './Paper';

type Book = ReturnType<typeof useAddressBook>;

/** The addresses, each written on a sheet of paper on the table. A new one is written on such a sheet too. */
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
        {book.state === 'loading' && <p className="ad-says" role="status" aria-busy="true">{words.loading}…</p>}
        {book.state === 'failed' && <div className="ad-says"><Failed onRetry={book.retry}><strong>{words.loadError}.</strong> {book.problem}</Failed></div>}
        {empty && <div className="ad-place"><h2>{words.emptyTitle}</h2><p>{words.emptyText}</p>{add}</div>}
        <ul ref={labels}>
          {adding && book.editor && <li key="new"><Editor of={book.editor} /></li>}
          {book.addresses.map((one) => (
            <li key={one.id} data-leaving={book.leaving === one.id || undefined}>
              {book.editing === one.id && book.editor ? <Editor of={book.editor} /> : <><Paper><Written of={one} /></Paper>
                <div className="ad-do">
                  <button type="button" className="outline" ref={editControl(one.id)} onClick={() => book.edit(one.id)} aria-label={`${t('تعديل العنوان', 'Edit the address')}: ${one.name}`} aria-disabled={book.busy || undefined}>{t('تعديل العنوان', 'Edit the address')}</button>
                  <button type="button" className="link" ref={deleteControl(one.id)} onClick={() => book.askToDelete(one.id)} aria-label={`${words.delete}: ${one.name}`} aria-disabled={book.busy || undefined}>{words.delete}</button>
                </div></>}
            </li>
          ))}
        </ul>
      </div>
      {book.question && <Question of={book.question} />}
      <Help />
    </div>
  );
}

/** The same sheet while it is written. */
function Editor({ of }: { of: NonNullable<Book['editor']> }) {
  const { t, lang } = useLang();
  const { form, country, field, ...editor } = useAddressEditor(of), words = ADDRESSES_COPY[lang];
  return (
    <form ref={form} className="ad-form" onSubmit={editor.save} onKeyDown={editor.onKeyDown} noValidate aria-label={editor.title}>
      <LabelFields country={country} field={field}>
        <h2>{editor.isNew ? words.newAddress : t('تعديل العنوان', 'Edit the address')}</h2>
        {editor.kept && <p>{KEPT_WORDS[lang]}</p>}
      </LabelFields>
      <Trouble>{editor.failure}</Trouble>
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
      <Trouble>{problem}</Trouble>
      <div className="dialog-do"><button type="button" className="solid" ref={keepControl} onClick={keep} aria-disabled={busy || undefined}>{words.keep}</button><button type="button" className="outline" onClick={() => void confirm()} aria-disabled={busy || undefined}>{words.confirmDelete}</button></div>
    </Dialog>
  );
}
