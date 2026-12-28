import { ArrowDown, CircleAlert, ImagePlus, LoaderCircle, Send } from 'lucide-react';
import { useId, type ReactNode, type RefObject } from 'react';
import type { useConversation } from '../contact/useConversation';
import type { useReply } from '../contact/useReply';
import { useLang } from '../lib/lang';
import { whatsappFor } from '../parts/Help';
import { usePictures } from '../parts/Pictures';
import { LocalPhoto } from '../requests/PhotoField';

type Talk = ReturnType<typeof useConversation>;
type Letter = Talk['days'][number]['messages'][number];

/** One message. Several by the same hand in a row belong together: only the first says whose they are, the others say it to a screen reader. */
function One({ letter, goesOn, look }: { letter: Letter; goesOn: boolean; look: (index: number) => void }) {
  const { t } = useLang();
  return (
    <article className="tk-letter" data-by={letter.by} data-on={goesOn || undefined}>
      <h3 className={goesOn ? 'sr' : undefined}>{letter.who}</h3>
      {letter.photos.map(({ index, address }) => <button key={index} type="button" className="tk-photo" onClick={() => look(index)}><img src={address} alt="" width={240} height={240} loading="lazy" /><span>{t('كبّر الصورة', 'Enlarge the photo')}</span></button>)}
      <div>{letter.text && <p dir="auto">{letter.text}</p>}<time dateTime={letter.at.iso}>{letter.at.text}</time></div>
    </article>
  );
}

/** The messages in the order they were written, in a place of their own that scrolls. At the end stands whose turn it is: the place of an answer that has not come is only carved. */
export function Letters({ talk, place, below, children }: { talk: Talk; place: RefObject<HTMLDivElement | null>; below: (() => void) | null; children?: ReactNode }) {
  const { t } = useLang();
  const [viewer, look] = usePictures(talk.photos, talk.name);
  const last = talk.days.at(-1)?.messages.at(-1);
  return (
    <div className="tk-read">
      <div ref={place} className="tk-letters" role="log" aria-label={talk.name} tabIndex={0}>
        <div>
          {children}
          {talk.days.map(({ day, messages }) => (
            <section key={day} aria-label={day}>
              <h2>{day}</h2>
              {messages.map((one, i) => <One key={one.id} letter={one} goesOn={messages[i - 1]?.by === one.by} look={look} />)}
            </section>
          ))}
          {last?.by === 'customer' && !talk.closed && <p className="tk-place">{t('الدور علينا: سيصل ردّ فريق الدعم هنا.', 'It is our turn: the answer of the Support Team arrives here.')}</p>}
        </div>
      </div>
      {below && <button type="button" className="solid tk-below" onClick={below}><ArrowDown aria-hidden /> {t('وصلت رسالة جديدة', 'A new message arrived')}</button>}
      {viewer}
    </div>
  );
}

/** What the customer answers, always in the same place under the messages: one field that holds the photo's button where a line begins and the one that sends where it ends. */
export function Answer({ reply, form, startNew }: { reply: ReturnType<typeof useReply>; form: RefObject<HTMLFormElement | null>; startNew: ReactNode }) {
  const { t } = useLang(), id = useId();
  const { text, photo, problems, ready, sending, closedNote, keysHint, label } = reply;
  const send = problems.whole && !sending ? t('أعد الإرسال', 'Send again') : reply.sendLabel, choose = photo.file ? t('اختر صورة أخرى', 'Choose another photo') : photo.chooseLabel;
  return (
    <form ref={form} className="tk-answer" onSubmit={reply.send} noValidate>
      {closedNote && <div className="tk-note"><p role="status">{closedNote}</p>{startNew}</div>}
      <input type="file" hidden {...photo.input} />
      {problems.photo && <div className="tk-say" role="alert"><p id={`${id}-photo`} className="field-error"><CircleAlert aria-hidden /> {problems.photo}</p>{!photo.file && <button type="button" className="link" onClick={photo.remove}>{photo.removeLabel}</button>}</div>}
      {problems.whole && <div className="tk-say" role="alert"><p className="field-error"><CircleAlert aria-hidden /> {problems.whole}</p><p>{t('ما كتبته ما زال هنا. أرسله من جديد، أو', 'What you wrote is still here. Send it again, or')} <a className="link" href={whatsappFor()} target="_blank" rel="noreferrer">{t('راسلنا على واتساب', 'message us on WhatsApp')}</a>.</p></div>}
      <div className="tk-box" data-wrong={problems.body ? true : undefined}>
        {photo.file && <div className="tk-mine"><LocalPhoto file={photo.file} /><p><bdi>{photo.name}</bdi></p><button type="button" className="link" onClick={photo.remove}>{photo.removeLabel}</button></div>}
        <button type="button" className="tk-icon" onClick={photo.choose} aria-describedby={problems.photo ? `${id}-photo` : undefined} aria-label={choose} title={choose}><ImagePlus aria-hidden /></button>
        <textarea {...text} rows={1} aria-label={label} aria-invalid={problems.body ? true : undefined} aria-describedby={[problems.body && `${id}-e`, keysHint && `${id}-k`].filter(Boolean).join(' ') || undefined} />
        <button type="submit" className="tk-icon" aria-label={send} title={send} aria-disabled={!ready || undefined}>{sending ? <LoaderCircle aria-hidden /> : <Send aria-hidden />}</button>
      </div>
      {problems.body && <p className="field-error" id={`${id}-e`} role="alert"><CircleAlert aria-hidden /> {problems.body}</p>}
      {keysHint && <p className="tk-keys" id={`${id}-k`}>{keysHint}</p>}
    </form>
  );
}
