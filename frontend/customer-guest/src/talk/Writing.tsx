import { CircleAlert } from 'lucide-react';
import { useId, useRef, type ReactNode, type Ref } from 'react';
import { useNewMessage } from '../contact/useNewMessage';
import type { Support } from '../contact/useContact';
import { CONTACT_COPY } from '../contact/words/contact';
import { useLang } from '../lib/lang';
import { Field, Select, Words } from '../parts/Field';
import { whatsappFor } from '../parts/Help';
import { LocalPhoto } from '../requests/PhotoField';

/** The message that opens a conversation: beside the other ones, on a page of its own on a phone (`alone`), or under the numbers for somebody who has none yet (`first`). */
export function Writing({ writing, heading, leave, first, alone }: { writing: Support['writing']; heading: Ref<HTMLHeadingElement>; leave?: ReactNode; first?: boolean; alone?: boolean }) {
  const { t, lang } = useLang(), words = CONTACT_COPY[lang];
  const { form, send, sending, sendLabel, field, kinds, record, recordsProblem, retryRecords, photo, problem, keptNote, startOver } = useNewMessage(writing);
  const { placeholder: about, ...subject } = field('subject'), { placeholder: tell, ...message } = field('message');
  const chooser = useRef<HTMLInputElement>(null), id = useId(), Title = alone ? 'h1' : 'h2';
  return (
    <>
    {leave}
    <div className={first ? 'tk-new' : 'tk-new tk-card'} data-first={first || undefined}>
      <header>
        <Title ref={heading} tabIndex={-1}>{first ? t('أو اكتب لنا هنا', 'Or write to us here') : words.newMessage}</Title>
        <p>{first ? words.noConversationsBody : words.teamNote}</p>
      </header>
      <form ref={form} onSubmit={send} noValidate>
        {keptNote && <p className="tk-note" role="status">{keptNote} <button type="button" className="link" onClick={startOver}>{words.startOver}</button></p>}
        {kinds.length > 1 && (
          <fieldset className="tk-kinds">
            <legend>{words.topicLabel}</legend>
            {kinds.map((one) => <label key={one.type}><input type="radio" name="about" checked={one.chosen} onChange={one.choose} /> {one.name}</label>)}
          </fieldset>
        )}
        {recordsProblem && <div className="tk-say" role="alert"><p>{recordsProblem} {t('يمكنك أن تكتب لنا دون أن تختار طلباً.', 'You can write to us without choosing an order.')}</p><button type="button" className="link" onClick={retryRecords}>{words.retry}</button></div>}
        {record && (
          <Select name="record" label={record.label} value={record.value} error={record.error} onChange={record.choose} required>
            <option value="">{record.none}</option>
            {record.options.map(({ value, text }) => <option key={value} value={value}>{text}</option>)}
          </Select>
        )}
        <Field {...subject} hint={about} />
        <Words {...message} hint={tell} rows={5} />
        <div className="tk-attach">
          <input ref={chooser} id={id} type="file" className="sr" tabIndex={-1} {...photo.input} aria-invalid={photo.error ? true : undefined} />
          {photo.file && <div className="tk-mine"><LocalPhoto file={photo.file} /><p><bdi>{photo.name}</bdi></p><button type="button" className="link" onClick={photo.remove}>{photo.removeLabel}</button></div>}
          {photo.loading ? <p role="status">{t('جارٍ إرفاق صورة المنتج…', 'Attaching the photo of the product…')}</p> : <button type="button" className="outline" aria-describedby={photo.error ? `${id}-wrong` : undefined} onClick={() => chooser.current?.click()}>{photo.file ? t('اختر صورة أخرى', 'Choose another photo') : photo.chooseLabel}</button>}
          <p className="field-hint">{t('الصورة اختيارية.', 'The photo is optional.')} {photo.hint}</p>
          {photo.error && <div role="alert"><p id={`${id}-wrong`} className="field-error"><CircleAlert aria-hidden /> {photo.error}</p>{!photo.file && <button type="button" className="link" onClick={photo.remove}>{photo.removeLabel}</button>}</div>}
        </div>
        {problem && <div className="tk-say" role="alert"><p className="field-error"><CircleAlert aria-hidden /> {problem}</p>{problem !== words.fillBoth && <p>{t('ما كتبته ما زال هنا. أرسله من جديد، أو', 'What you wrote is still here. Send it again, or')} <a className="link" href={whatsappFor()} target="_blank" rel="noreferrer">{t('راسلنا على واتساب', 'message us on WhatsApp')}</a>.</p>}</div>}
        <p className="tk-both"><button type="submit" className="solid" aria-disabled={sending || photo.loading || undefined}>{sendLabel}</button></p>
      </form>
    </div>
    </>
  );
}
