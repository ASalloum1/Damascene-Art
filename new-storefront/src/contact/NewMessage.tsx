import { CircleAlert, X } from 'lucide-react';
import type { Ref } from 'react';
import { useLang } from '../lib/lang';
import { Field, Select, Words } from '../parts/Field';
import { PhotoField } from '../requests/PhotoField';
import { Missing } from './Parts';
import { BackToList } from './Thread';
import type { Support } from './useContact';
import { useNewMessage } from './useNewMessage';
import { CONTACT_COPY } from './words/contact';

type Props = { writing: Support['writing']; heading: Ref<HTMLHeadingElement>; onBack: (() => void) | null };
/** The message that opens a conversation: what it is about, the words, and a photo. */
export function NewMessage({ writing, heading, onBack }: Props) {
  const { lang } = useLang();
  const words = CONTACT_COPY[lang], message = useNewMessage(writing), { form, send, sending, sendLabel, field, kinds, record, photo, problem, keptNote } = message;
  return (
    <form ref={form} className="ct-new" onSubmit={send} noValidate aria-labelledby="ct-new">
      {onBack && <BackToList onBack={onBack} />}
      <h2 id="ct-new" ref={heading} tabIndex={-1}>{words.newTitle}</h2>
      {keptNote && <p className="fine">{keptNote} <button type="button" className="link" onClick={message.startOver}>{words.startOver}</button></p>}
      <fieldset className="ct-topics" role="radiogroup"><legend>{words.topicLabel}</legend>{kinds.map(({ type, name, chosen, choose }) => <label key={type} className="tick"><input type="radio" name="about" value={type} checked={chosen} onChange={choose} /> <span>{name}</span></label>)}</fieldset>
      {message.recordsProblem && <Missing title={message.recordsProblem} onRetry={message.retryRecords} />}
      {record && (
        <Select label={record.label} value={record.value} error={record.error} onChange={record.choose} required>
          <option value="">{record.none}</option>
          {record.options.map(({ value, text }) => <option key={value} value={value}>{text}</option>)}
        </Select>
      )}
      <Field {...field('subject')} />
      <Words rows={6} {...field('message')} />
      <div className="ct-attach" aria-busy={photo.loading || undefined}>
        <p>{photo.label}</p>
        <PhotoField id="contact-new-photo" label={words.photoFile} ask={photo.chooseLabel} chosen={<bdi>{photo.name}</bdi>} hint={photo.hint} remove={photo.removeLabel} file={photo.file} error={photo.error} onChange={photo.pick} disabled={sending} />
        {photo.error && !photo.file && <button type="button" className="link" onClick={photo.remove}><X aria-hidden /> {photo.removeLabel}</button>}
      </div>
      {problem && <p className="trouble" role="alert"><CircleAlert aria-hidden /> {problem}</p>}
      <button className="solid" disabled={sending || photo.loading}>{sendLabel}</button>
    </form>
  );
}
