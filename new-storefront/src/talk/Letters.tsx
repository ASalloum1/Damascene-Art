import { CircleAlert } from 'lucide-react';
import { useId, type RefObject } from 'react';
import type { useConversation } from '../contact/useConversation';
import type { useReply } from '../contact/useReply';
import { useLang } from '../lib/lang';
import { whatsappFor } from '../parts/Help';
import { usePictures } from '../parts/Pictures';
import { LocalPhoto } from '../requests/PhotoField';

type Talk = ReturnType<typeof useConversation>;
type Letter = Talk['days'][number]['messages'][number];

/** What the store wrote is a letter on paper; what the customer wrote stands on their own side of the wall. */
function One({ letter, look }: { letter: Letter; look: (index: number) => void }) {
  const { t } = useLang();
  return (
    <article className="tk-letter" data-by={letter.by}>
      <div>
        <h3>{letter.who} <time dateTime={letter.at.iso}>{letter.at.text}</time></h3>
        {letter.text && <p dir="auto">{letter.text}</p>}
        {letter.photos.map(({ index, address }) => <button key={index} type="button" className="tk-photo" onClick={() => look(index)}><img src={address} alt="" width={320} height={320} loading="lazy" /><span>{t('كبّر الصورة', 'Enlarge the photo')}</span></button>)}
      </div>
    </article>
  );
}

/** The letters in the order they were written. At the end stands whose turn it is: the place of an answer that has not come is only carved. */
export function Letters({ talk, place }: { talk: Talk; place: RefObject<HTMLDivElement | null> }) {
  const { t } = useLang();
  const [viewer, look] = usePictures(talk.photos, talk.name);
  const last = talk.days.at(-1)?.messages.at(-1);
  return (
    <>
      <div ref={place} className="tk-letters" role="log" aria-label={talk.name}>
        {talk.days.map(({ day, messages }) => (
          <section key={day} aria-label={day}>
            <h2>{day}</h2>
            {messages.map((one) => <One key={one.id} letter={one} look={look} />)}
          </section>
        ))}
      </div>
      {last?.by === 'customer' && !talk.closed && <p className="tk-place"><span>{t('الدور علينا: سيصل ردّ فريق الدعم هنا.', 'It is our turn: the answer of the Support Team arrives here.')}</span></p>}
      {viewer}
    </>
  );
}

/** The answer that the customer writes, on their side. */
export function Answer({ reply, form, turn }: { reply: ReturnType<typeof useReply>; form: RefObject<HTMLFormElement | null>; turn: boolean }) {
  const { t } = useLang(), id = useId();
  const { text, photo, problems, ready, sending, closedNote, keysHint, label } = reply;
  return (
    <form ref={form} className="tk-answer" onSubmit={reply.send} noValidate>
      {closedNote && <p className="tk-note" role="status">{closedNote}</p>}
      <div className="field">
        <label htmlFor={id}>{label}{turn && <small> {t('(الدور لك)', '(it is your turn)')}</small>}</label>
        <textarea {...text} id={id} rows={3} placeholder={undefined} aria-invalid={problems.body ? true : undefined} aria-describedby={[problems.body && `${id}-e`, keysHint && `${id}-k`].filter(Boolean).join(' ') || undefined} />
        {problems.body && <p className="field-error" id={`${id}-e`} role="alert"><CircleAlert aria-hidden /> {problems.body}</p>}
      </div>
      {photo.file && <div className="tk-mine"><LocalPhoto file={photo.file} /><p><bdi>{photo.name}</bdi></p><button type="button" className="link" onClick={photo.remove}>{photo.removeLabel}</button></div>}
      <input type="file" hidden {...photo.input} />
      {problems.photo && <div className="tk-say" role="alert"><p className="field-error"><CircleAlert aria-hidden /> {problems.photo}</p>{!photo.file && <button type="button" className="link" onClick={photo.remove}>{photo.removeLabel}</button>}</div>}
      {problems.whole && <div className="tk-say" role="alert"><p className="field-error"><CircleAlert aria-hidden /> {problems.whole}</p><p>{t('ما كتبته ما زال هنا. أرسله من جديد، أو', 'What you wrote is still here. Send it again, or')} <a className="link" href={whatsappFor()} target="_blank" rel="noreferrer">{t('راسلنا على واتساب', 'message us on WhatsApp')}</a>.</p></div>}
      <p className="tk-both">
        <button type="submit" className="solid" aria-disabled={!ready || undefined}>{problems.whole && !sending ? t('أعد الإرسال', 'Send again') : reply.sendLabel}</button>
        <button type="button" className="outline" onClick={photo.choose}>{photo.file ? t('اختر صورة أخرى', 'Choose another photo') : photo.chooseLabel}</button>
      </p>
      {keysHint && <p className="field-hint" id={`${id}-k`}>{keysHint}</p>}
    </form>
  );
}
