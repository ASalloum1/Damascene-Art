import { ImagePlus, Send, X } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { refusedField } from '../lib/answer';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import { PHOTO_TYPES } from '../requests/lines';
import { LocalPhoto } from '../requests/PhotoField';
import { photoTrouble, refusal, support, type Conversation, type Message, type Said } from './support';
import { CONTACT_COPY } from './words/contact';
import { SUPPORT_ERRORS } from './words/errors';

/** The reply under a conversation. What is not sent stays here, with what is wrong about it. */
export function Reply({ conversation, closed, onSent }: { conversation: number; closed: boolean; onSent: (message: Message, conversation: Conversation) => void }) {
  const { t, lang } = useLang();
  const words = CONTACT_COPY[lang], say = useToast(), own = useId();
  const [body, setBody] = useState(''), [photo, setPhoto] = useState<File | null>(null), [sending, setSending] = useState(false);
  const [wrong, setWrong] = useState<{ body?: Said; photo?: Said }>({});
  const picker = useRef<HTMLInputElement>(null), text = useRef<HTMLTextAreaElement>(null);
  // A refused photo must be taken away first, so that no reply goes out without the photo that it speaks of.
  const ready = !sending && !wrong.photo && (body.trim() !== '' || photo !== null);

  const pick = (file: File | null) => {
    const trouble = photoTrouble(file);
    setPhoto(trouble ? null : file);
    setWrong((now) => ({ ...now, photo: trouble }));
    if (picker.current) picker.current.value = ''; // the same file can be chosen again
  };
  const drop = () => { pick(null); text.current?.focus(); };
  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!ready) return;
    setSending(true);
    setWrong({});
    try {
      const answer = await support.reply(conversation, body.trim(), photo);
      setBody('');
      setPhoto(null);
      onSent(answer.message, answer.conversation);
    } catch (error) {
      console.error('Contact.reply: the reply was not sent', { conversation, error });
      const field = refusedField(error, ['body', 'image']), sentence = refusal(error, SUPPORT_ERRORS.reply);
      if (field) setWrong({ [field === 'image' ? 'photo' : 'body']: sentence });
      else say({ text: t(...sentence), kind: 'error' });
    } finally { setSending(false); }
  };
  const keys = (event: KeyboardEvent) => {
    // The Enter that ends a word in an input method belongs to that word.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send(event);
  };
  return (
    <form className="ct-reply" onSubmit={send} noValidate>
      {closed && <p className="ct-closed" role="status">{words.reopenNote}</p>}
      {photo && <p className="ct-chip"><LocalPhoto file={photo} /><bdi>{photo.name}</bdi><button type="button" className="icon" onClick={drop} disabled={sending} aria-label={words.removePhoto}><X aria-hidden /></button></p>}
      <div className="ct-reply-line">
        <input ref={picker} type="file" className="sr" tabIndex={-1} accept={PHOTO_TYPES.join(',')} aria-label={words.photoFile} onChange={(event) => pick(event.target.files?.[0] ?? null)} />
        <button type="button" className="round" onClick={() => picker.current?.click()} disabled={sending} aria-label={words.addPhoto} aria-invalid={wrong.photo ? true : undefined} aria-describedby={wrong.photo && `${own}-photo`}><ImagePlus aria-hidden /></button>
        <div className="field"><textarea ref={text} rows={1} name="body" autoComplete="off" value={body} placeholder={words.replyPlaceholder} aria-label={words.replyLabel} aria-invalid={wrong.body ? true : undefined} aria-describedby={[wrong.body && `${own}-body`, `${own}-keys`].filter(Boolean).join(' ')}
          dir={body ? 'auto' : undefined} onChange={(event) => { setBody(event.target.value); setWrong((now) => ({ ...now, body: undefined })); }} onKeyDown={keys} /></div>
        <button className="solid ct-send" disabled={!ready} aria-label={sending ? words.sending : words.send}><Send aria-hidden /></button>
        <p className="fine ct-keys" id={`${own}-keys`}><bdi dir="ltr">Enter</bdi> {t('للإرسال، و', 'to send, ')}<bdi dir="ltr">Shift+Enter</bdi> {t('لسطر جديد', 'for a new line')}</p>
      </div>
      {wrong.photo && <p className="field-error" id={`${own}-photo`} role="alert"><span>{t(...wrong.photo)}</span> <button type="button" className="icon" onClick={drop} aria-label={words.removePhoto}><X aria-hidden /></button></p>}
      {wrong.body && <p className="field-error" id={`${own}-body`} role="alert">{t(...wrong.body)}</p>}
    </form>
  );
}
