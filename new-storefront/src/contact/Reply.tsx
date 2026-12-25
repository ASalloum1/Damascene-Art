import { ImagePlus, Send, X } from 'lucide-react';
import { useId, type Ref } from 'react';
import { LocalPhoto } from '../requests/PhotoField';
import type { useConversation } from './useConversation';
import { useReply } from './useReply';

/** The reply under a conversation. */
export function Reply({ form, replying }: { form: Ref<HTMLFormElement>; replying: ReturnType<typeof useConversation>['replying'] }) {
  const own = useId(), { send, ready, sending, sendLabel, text, label, keysHint, closedNote, photo, problems } = useReply(replying);
  return (
    <form ref={form} className="ct-reply" onSubmit={send} noValidate>
      {closedNote && <p className="ct-closed" role="status">{closedNote}</p>}
      {photo.file && <p className="ct-chip"><LocalPhoto file={photo.file} /><bdi>{photo.name}</bdi><button type="button" className="icon" onClick={photo.remove} disabled={sending} aria-label={photo.removeLabel}><X aria-hidden /></button></p>}
      <div className="ct-reply-line">
        <input type="file" className="sr" {...photo.input} />
        <button type="button" className="round" onClick={photo.choose} disabled={sending} aria-label={photo.chooseLabel} aria-invalid={problems.photo ? true : undefined} aria-describedby={problems.photo ? `${own}-photo` : undefined}><ImagePlus aria-hidden /></button>
        <div className="field"><textarea rows={1} {...text} aria-label={label} aria-invalid={problems.body ? true : undefined} aria-describedby={[problems.body && `${own}-body`, keysHint && `${own}-keys`].filter(Boolean).join(' ') || undefined} /></div>
        <button className="solid ct-send" disabled={!ready} aria-label={sendLabel}><Send aria-hidden /></button>
        {keysHint && <p className="fine ct-keys" id={`${own}-keys`}>{keysHint}</p>}
      </div>
      {problems.photo && <p className="field-error" id={`${own}-photo`} role="alert"><span>{problems.photo}</span> <button type="button" className="icon" onClick={photo.remove} aria-label={photo.removeLabel}><X aria-hidden /></button></p>}
      {problems.body && <p className="field-error" id={`${own}-body`} role="alert">{problems.body}</p>}
      {problems.whole && <p className="field-error" role="alert">{problems.whole}</p>}
    </form>
  );
}
