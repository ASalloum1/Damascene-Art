import { useEffect, useState } from 'react';
import { refusedField } from '../lib/answer';
import { photoTrouble, productPhoto, refusal, said, support, type Conversation, type LinkedType, type Said } from './support';
import { SUPPORT_ERRORS } from './words/errors';

export type Draft = {
  subject: string; message: string; description: string; about: '' | LinkedType; record: string;
  /** `undefined` while the photo of a product is on its way. */
  photo: File | null | undefined;
};
/** `whole`: about the form and not about one field. */
export type Wrong = Partial<Record<'subject' | 'message' | 'image' | 'record' | 'whole', Said>>;
const EMPTY: Draft = { subject: '', message: '', description: '', about: '', record: '', photo: null };

/** The message a customer is writing. It stays while they read a conversation, and until it is sent. */
export function useMessage({ product, request }: { product: number | null; request: number | null }) {
  const [draft, setDraft] = useState<Draft>({ ...EMPTY, photo: product ? undefined : null, ...(request && { about: 'special_order' as const, record: String(request) }) });
  const [wrong, setWrong] = useState<Wrong>({});
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!product) return;
    const leaving = new AbortController();
    void productPhoto(product, AbortSignal.any([leaving.signal, AbortSignal.timeout(10_000)])).then((photo) => {
      // What the customer chose meanwhile stays.
      if (!leaving.signal.aborted) setDraft((now) => (now.photo === undefined ? { ...now, photo } : now));
    });
    return () => leaving.abort();
  }, [product]);

  const change = (fields: Partial<Draft>) => {
    setDraft((now) => ({ ...now, ...fields }));
    setWrong((now) => ({ image: now.image, ...Object.fromEntries((['subject', 'message', 'record'] as const).filter((field) => fields[field] === undefined).map((field) => [field, now[field]])) }));
  };
  const pick = (file: File | null) => {
    const trouble = photoTrouble(file);
    setDraft((now) => ({ ...now, photo: trouble ? null : file }));
    setWrong((now) => ({ ...now, image: trouble }));
  };

  /** Sends it about what the form shows, and gives the conversation it opened. Otherwise what is wrong: with a field (`wrong`), or a sentence for a toast. */
  const send = async (about: Draft['about'], record: string): Promise<{ conversation: Conversation } | { failed: Said } | null> => {
    const { subject, message, description, photo } = draft;
    if (sending || photo === undefined) return null;
    const missing: Wrong = {
      ...(!subject.trim() && { subject: said('required') }), ...(!message.trim() && { message: said('required') }),
      ...(about && !record && { record: said('pickRecord') }),
    };
    if (missing.subject || missing.message) missing.whole = said('fillBoth');
    setWrong({ image: wrong.image, ...missing });
    if (Object.keys(missing).length) return null;
    setSending(true);
    try {
      const { conversation } = await support.write({ subject: subject.trim(), message: message.trim(), description: description.trim(), ...(about && { linked_type: about, linked_id: Number(record) }) }, photo);
      setDraft(EMPTY);
      setWrong({});
      return { conversation };
    } catch (error) {
      console.error('Contact.send: the message was not sent', { about: about || 'general', error });
      const field = refusedField(error, ['subject', 'message', 'image']), sentence = refusal(error, SUPPORT_ERRORS.message);
      if (!field) return { failed: sentence };
      setWrong({ [field]: sentence });
      return null;
    } finally { setSending(false); }
  };
  return { draft, wrong, sending, change, pick, send };
}
