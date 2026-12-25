import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type SyntheticEvent } from 'react';
import { forgetDraft, keepDraft, keptDraft } from '../account/draft';
import { refusedField } from '../lib/answer';
import { useLang } from '../lib/lang';
import { PHOTO_TYPES } from '../requests/lines';
import { photoTrouble, refusal, REPLY_MAX, said, support, type Said } from './support';
import type { useConversation } from './useConversation';
import { CONTACT_COPY } from './words/contact';
import { SUPPORT_ERRORS } from './words/errors';

type Draft = { body: string; photo: File | null; photoName: string | null };
const EMPTY: Draft = { body: '', photo: null, photoName: null };
/** On a phone Enter starts a new line, as in every message there. With a keyboard it sends. */
const hasKeyboard = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

/** The reply under a conversation: words, a photo, or both. What is not sent yet stays with its own conversation. */
export function useReply({ conversation, closed, onSent }: ReturnType<typeof useConversation>['replying']) {
  const { t, lang } = useLang();
  const words = CONTACT_COPY[lang], name = `reply.${conversation}`;
  const [draft, setDraft] = useState(() => keptDraft<Draft>(name) ?? EMPTY);
  const [sending, setSending] = useState(false);
  const { body, photo, photoName } = draft;
  // A reload keeps the words but not the photo.
  const [wrong, setWrong] = useState<{ body?: Said; photo?: Said; whole?: Said }>(() => (photoName && !photo ? { photo: said('photoAgain') } : {}));
  const chooser = useRef<HTMLInputElement>(null), text = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (body || photo) keepDraft(name, { body, photo, photoName }); else if (!photoName) forgetDraft(name); }, [name, body, photo, photoName]);
  // A refused photo must be taken away first, so that no reply goes out without the photo that it speaks of.
  const ready = !sending && !wrong.photo && (body.trim() !== '' || photo !== null);

  const pick = (file: File | null) => {
    const trouble = photoTrouble(file), taken = trouble ? null : file;
    setDraft((now) => ({ ...now, photo: taken, photoName: taken?.name ?? null }));
    setWrong((now) => ({ body: now.body, photo: trouble }));
  };
  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!ready) return;
    if (body.trim().length > REPLY_MAX) { setWrong({ body: SUPPORT_ERRORS.reply.byField.body }); text.current?.focus(); return; }
    setSending(true);
    setWrong({});
    try {
      const answer = await support.reply(conversation, body.trim(), photo);
      setDraft(EMPTY);
      onSent(answer.message, answer.conversation);
    } catch (error) {
      console.error('useReply.send: the reply was not sent', { conversation, error });
      const field = refusedField(error, ['body', 'image']);
      setWrong({ [field === 'image' ? 'photo' : field ?? 'whole']: refusal(error, SUPPORT_ERRORS.reply) });
    } finally { setSending(false); }
  };
  return {
    /** For the <form>, with `noValidate`. */
    send,
    /** There is something to send and nothing in its way. Mark the control `aria-disabled` otherwise. */
    ready, sending, sendLabel: sending ? words.sending : words.send,
    /** For the <textarea>. Read-only while it is being sent, so that it keeps the focus. */
    text: {
      ref: text, name: 'body', autoComplete: 'off', value: body, placeholder: words.replyPlaceholder, readOnly: sending, dir: body ? 'auto' as const : undefined,
      onChange: (event: { target: { value: string } }) => { const { value } = event.target; setDraft((now) => ({ ...now, body: value })); setWrong((now) => ({ photo: now.photo })); },
      onKeyDown: (event: KeyboardEvent) => {
        // The Enter that ends a word in an input method belongs to that word.
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && hasKeyboard()) { event.preventDefault(); void send(event); }
      },
    },
    label: words.replyLabel,
    /** How the keys work, or null on a phone, where Enter starts a new line. */
    keysHint: hasKeyboard() ? words.keysHint : null,
    /** The conversation is closed and the reply opens it again. Null for an open one. */
    closedNote: closed ? words.reopenNote : null,
    photo: {
      file: photo, name: photo?.name ?? null, chooseLabel: words.addPhoto, removeLabel: words.removePhoto, hint: words.photoHint,
      /** A hidden `<input type="file">` with these, and a control that calls `choose`. */
      input: { ref: chooser, accept: PHOTO_TYPES.join(','), 'aria-label': words.photoFile, tabIndex: -1, onChange: (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ''; /* the same file can be chosen again */ if (file) pick(file); } },
      choose: () => { if (!sending) chooser.current?.click(); },
      /** Takes the photo away, or the message about a refused one. The focus goes to the words. */
      remove: () => { if (sending) return; pick(null); text.current?.focus(); },
    },
    /** Alerts. While `photo` is there, the reply is not sent until another photo is chosen or this one is removed. */
    problems: { body: wrong.body ? t(...wrong.body) : null, photo: wrong.photo ? t(...wrong.photo) : null, whole: wrong.whole ? t(...wrong.whole) : null },
  };
}
