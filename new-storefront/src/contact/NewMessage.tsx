import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { CircleAlert } from 'lucide-react';
import { useRef, type SyntheticEvent } from 'react';
import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { mine, useLoad } from '../lib/load';
import { useToast } from '../lib/toast';
import { Field, Select, Words } from '../parts/Field';
import { PhotoField } from '../requests/PhotoField';
import { Missing } from './Parts';
import { recordName, support, type Conversation, type LinkedRecord, type LinkedType } from './support';
import { BackToList } from './Thread';
import type { useMessage } from './useMessage';
import { CONTACT_COPY } from './words/contact';
import { SUPPORT_ERRORS } from './words/errors';

type Props = {
  writing: ReturnType<typeof useMessage>;
  /** The custom order that the customer came from. */
  request: number | null;
  onSent: (conversation: Conversation) => void; onBack: (() => void) | null;
};
/** The message that opens a conversation: what it is about, the words, and a photo. */
export function NewMessage({ writing, request, onSent, onBack }: Props) {
  const { t, lang } = useLang();
  const words = CONTACT_COPY[lang], say = useToast(), form = useRef<HTMLFormElement>(null);
  const { draft, wrong, sending, change, pick, send } = writing;
  const { data: records, failed, error, retry } = useLoad(mine('support-records'), support.records, 0);
  // Until the list is here, the custom order the customer came from is the one record that is known.
  const known: LinkedRecord[] = !records && request ? [{ type: 'special_order', id: request, reference: `#${request}` }] : [];
  const topics = ([['order', t('طلب', 'An order'), records?.orders], ['return_request', t('طلب إرجاع', 'A return'), records?.return_requests], ['special_order', t('طلب مخصص', 'A custom order'), records?.special_orders ?? known]] as [LinkedType, string, LinkedRecord[] | undefined][])
    .flatMap(([type, name, list]) => (list?.length ? [{ type, name, list }] : []));
  // A record that is not the customer's (an old link, a changed address) leaves a general question.
  const topic = topics.find(({ type, list }) => type === draft.about && (!draft.record || list.some(({ id }) => String(id) === draft.record))), record = topic ? draft.record : '';

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const answer = await send(topic?.type ?? '', record);
    if (answer && 'conversation' in answer) onSent(answer.conversation);
    else if (answer) say({ text: t(...answer.failed), kind: 'error' });
    else focusFirstInvalid(form);
  };
  const about = (type: '' | LinkedType, name: string) => <label key={type} className="tick"><input type="radio" name="about" value={type} checked={(topic?.type ?? '') === type} onChange={() => change({ about: type, record: '' })} /> <span>{name}</span></label>;
  return (
    <form ref={form} className="ct-new" onSubmit={submit} noValidate aria-labelledby="ct-new">
      {onBack && <BackToList onBack={onBack} />}
      <h2 id="ct-new" tabIndex={-1}>{words.newTitle}</h2>
      <fieldset className="ct-topics" role="radiogroup"><legend>{words.topicLabel}</legend>{about('', words.topicGeneral)}{topics.map(({ type, name }) => about(type, name))}</fieldset>
      {failed && <Missing title={t(...SUPPORT_ERRORS.records.fallback)} why={errorText(error, lang, SUPPORT_ERRORS.records)} onRetry={retry} />}
      {topic && (
        <Select label={words.recordLabel} value={record} error={wrong.record && t(...wrong.record)} onChange={(event) => change({ record: event.target.value })} required>
          <option value="">{words.recordPlaceholder}</option>
          {/* An option holds only text, so invisible marks keep "#12" whole beside Arabic. */}
          {topic.list.map((one) => <option key={one.id} value={one.id}>{t(...recordName(one))} {`\u2066${toLatinDigits(one.reference)}\u2069`}</option>)}
        </Select>
      )}
      <Field label={words.subject} placeholder={words.subjectPlaceholder} value={draft.subject} error={wrong.subject && t(...wrong.subject)} onChange={(event) => change({ subject: event.target.value })} autoComplete="off" required />
      <Words label={words.message} placeholder={words.messagePlaceholder} rows={6} value={draft.message} error={wrong.message && t(...wrong.message)} onChange={(event) => change({ message: event.target.value })} required />
      <Field label={words.details} value={draft.description} onChange={(event) => change({ description: event.target.value })} autoComplete="off" />
      <div className="ct-attach" aria-busy={draft.photo === undefined || undefined}>
        <p>{words.photo}</p>
        <PhotoField id="contact-new-photo" label={words.photoFile} ask={words.addPhoto} chosen={<bdi>{draft.photo?.name}</bdi>} hint={words.photoHint} remove={words.removePhoto} file={draft.photo ?? null} error={wrong.image && t(...wrong.image)} onChange={pick} disabled={sending} />
      </div>
      {wrong.whole && <p className="trouble" role="alert"><CircleAlert aria-hidden /> {t(...wrong.whole)}</p>}
      <button className="solid" disabled={sending || draft.photo === undefined}>{sending ? words.sending : words.submit}</button>
    </form>
  );
}
