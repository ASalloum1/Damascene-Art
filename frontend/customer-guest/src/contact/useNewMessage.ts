import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { toLatinDigits } from '@shared/toLatinDigits.mjs';
import { useEffect, useRef, useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { forgetDraft, keepDraft, keptDraft } from '../account/draft';
import type { FieldProps } from '../account/fields';
import { errorText, refusedField } from '../lib/answer';
import { useLang } from '../lib/lang';
import { mine, useLoad } from '../lib/load';
import { PHOTO_TYPES } from '../requests/lines';
import { MESSAGE_MAX, photoTrouble, productPhoto, recordName, refusal, said, SUBJECT_MAX, support, type Conversation, type LinkedRecord, type LinkedType, type Said } from './support';
import { CONTACT_COPY } from './words/contact';
import { SUPPORT_ERRORS } from './words/errors';

/** What the message that was begun last was about, as in the address. */
export const LAST_ORIGIN = 'message.last';
export type Draft = {
  subject: string; message: string; about: '' | LinkedType; record: string;
  /** `undefined` while the photo of a product is on its way. */
  photo: File | null | undefined;
  /** The name of the photo that the customer chose, null when they took it away, and `undefined` while it is not their choice. */
  chosen?: string | null;
  /** As the assistant wrote it from what the customer told it. */
  prepared?: { subject: string; message: string; about: string; record: string };
};
type Wrong = Partial<Record<'subject' | 'message' | 'image' | 'record' | 'whole', Said>>;
type Options = {
  origin: string;
  /** The product, the order or the custom order that the customer came from. */
  product: number | null; order: number | null; request: number | null; onSent: (conversation: Conversation) => void;
};

/** The message that opens a conversation. It stays while the customer reads another one, leaves the page or reloads it, until it is sent. */
export function useNewMessage({ origin, product, order, request, onSent }: Options) {
  const { t, lang } = useLang();
  const words = CONTACT_COPY[lang], name = `message.${origin}`, form = useRef<HTMLFormElement>(null);
  const [before] = useState(() => keptDraft<Draft>(name));
  // Without a choice of their own the photo of the product comes again.
  const [draft, setDraft] = useState<Draft>(() => {
    const start: Draft = before ?? { subject: '', message: '', about: request ? 'special_order' : order ? 'order' : '', record: String(request ?? order ?? ''), photo: null };
    return product && !start.photo && start.chosen === undefined ? { ...start, photo: undefined } : start;
  });
  const lost = Boolean(before?.chosen && !before.photo); // a reload keeps the words but not the photo
  const [wrong, setWrong] = useState<Wrong>(lost ? { image: said('photoAgain') } : {});
  const [sending, setSending] = useState(false);
  const { photo } = draft, loadingPhoto = photo === undefined;

  useEffect(() => {
    if (!product || !loadingPhoto) return;
    const leaving = new AbortController();
    void productPhoto(product, AbortSignal.any([leaving.signal, AbortSignal.timeout(10_000)])).then((found) => {
      // What the customer chose meanwhile stays.
      if (!leaving.signal.aborted) setDraft((now) => (now.photo === undefined ? { ...now, photo: found } : now));
    });
    return () => leaving.abort();
  }, [product, loadingPhoto]);
  const begun = draft.subject !== '' || draft.message !== '' || draft.chosen !== undefined;
  useEffect(() => { if (begun) { keepDraft(name, draft); keepDraft(LAST_ORIGIN, origin); } }, [name, origin, begun, draft]);

  const { data: records, failed, error, retry } = useLoad(mine('support-records'), support.records, 0);
  // Until they are here, the order or the custom order the customer came from is the one record that is known.
  const first = (type: LinkedType, id: number | null, reference: string): LinkedRecord[] => (!records && id ? [{ type, id, reference }] : []);
  const kinds = ([['order', records?.orders ?? first('order', order, '')], ['return_request', records?.return_requests], ['special_order', records?.special_orders ?? first('special_order', request, `#${request}`)]] as [LinkedType, LinkedRecord[] | undefined][])
    .flatMap(([type, all]) => (all?.length ? [{ type, all }] : []));
  // A record that is not the customer's (an old link, a changed address) leaves a general question.
  const kind = kinds.find(({ type, all }) => type === draft.about && (!draft.record || all.some(({ id }) => String(id) === draft.record))), record = kind ? draft.record : '';

  const change = (fields: Partial<Pick<Draft, 'subject' | 'message' | 'about' | 'record'>>) => {
    setDraft((now) => ({ ...now, ...fields }));
    setWrong((now) => ({ image: now.image, ...Object.fromEntries((['subject', 'message', 'record'] as const).filter((field) => fields[field] === undefined).map((field) => [field, now[field]])) }));
  };
  const pick = (file: File | null) => {
    const trouble = photoTrouble(file), taken = trouble ? null : file;
    setDraft((now) => ({ ...now, photo: taken, chosen: taken?.name ?? null }));
    setWrong((now) => ({ ...now, image: trouble }));
  };
  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (sending || photo === undefined) return;
    const subject = draft.subject.trim(), message = draft.message.trim(), { byField } = SUPPORT_ERRORS.message;
    const missing: Wrong = {
      ...(!subject ? { subject: said('required') } : subject.length > SUBJECT_MAX && { subject: byField.subject }),
      ...(!message ? { message: said('required') } : message.length > MESSAGE_MAX && { message: byField.message }),
      ...(kind && !record && { record: said('pickRecord') }),
      ...((!subject || !message) && { whole: said('fillBoth') }),
    };
    // A refused photo is replaced or taken away first, so that no message goes out without the photo that it speaks of.
    setWrong({ image: wrong.image, ...missing });
    if (Object.keys(missing).length || wrong.image) { focusFirstInvalid(form); return; }
    setSending(true);
    try {
      const { conversation } = await support.write({ subject, message, ...(kind && { linked_type: kind.type, linked_id: Number(record) }) }, photo);
      forgetDraft(name); forgetDraft(LAST_ORIGIN);
      onSent(conversation);
    } catch (problem) {
      console.error('useNewMessage.send: the message was not sent', { about: kind?.type ?? 'general', error: problem });
      const field = refusedField(problem, ['subject', 'message', 'image']);
      setWrong({ [field ?? 'whole']: refusal(problem, SUPPORT_ERRORS.message) });
      setSending(false);
      if (field) focusFirstInvalid(form);
    }
  };
  const field = (which: 'subject' | 'message'): FieldProps => ({
    name: which, label: words[which], placeholder: words[`${which}Placeholder`], error: wrong[which] && t(...wrong[which]), value: draft[which],
    onChange: (event) => change({ [which]: event.target.value }), autoComplete: 'off', required: true, readOnly: sending,
  });
  return {
    /** For the <form>, with `noValidate`. The focus goes to the first field that is wrong. */
    form, send, sending, sendLabel: sending ? words.sending : words.submit,
    /** `subject` is one line, `message` many. */
    field,
    /** What the message is about: one of these is always chosen, a general question first. A kind is here only when the customer has such a record. */
    kinds: [{ type: '' as '' | LinkedType, name: words.topicGeneral }, ...kinds.map(({ type }) => ({ type, name: words.topics[type] }))]
      .map((one) => ({ ...one, chosen: one.type === (kind?.type ?? ''), choose: () => { if (!sending) change({ about: one.type, record: '' }); } })),
    /** Which order, return or custom order it is, for a <select>. Null for a general question. */
    record: kind ? {
      label: words.recordLabel, none: words.recordPlaceholder, value: record, choose: (event: { target: { value: string } }) => change({ record: event.target.value }), error: wrong.record && t(...wrong.record),
      // An option holds only text, so invisible marks keep "#12" whole beside Arabic.
      options: kind.all.map((one) => ({ value: String(one.id), text: `${t(...recordName(one))} \u2066${toLatinDigits(one.reference)}\u2069` })),
    } : null,
    /** The orders and requests did not arrive: a general question can still be sent. */
    recordsProblem: failed ? errorText(error, lang, SUPPORT_ERRORS.records) : null, retryRecords: retry,
    photo: {
      /** The photo that goes with the message. For a product it is the product's own, until the customer chooses another or takes it away. */
      file: photo ?? null, name: photo?.name ?? null, loading: loadingPhoto, error: wrong.image && t(...wrong.image),
      label: words.photo, chooseLabel: words.addPhoto, removeLabel: words.removePhoto, hint: words.photoHint,
      /** For an `<input type="file">` whose name is `photoFile`. */
      input: { accept: PHOTO_TYPES.join(','), 'aria-label': words.photoFile, disabled: sending, onChange: (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) pick(file); } },
      /** Takes the photo away, or the message about a refused one. */
      pick, remove: () => { if (!sending) pick(null); },
    },
    /** For an alert at the control that sends. */
    problem: wrong.whole ? t(...wrong.whole) : null,
    /** It opened with what was typed earlier. */
    keptNote: before && (before.prepared ? words.preparedNote : words.keptNote),
    /** Throws away what was typed. */
    startOver: () => { if (sending) return; forgetDraft(name); forgetDraft(LAST_ORIGIN); setWrong({}); setDraft({ subject: '', message: '', about: '', record: '', photo: null }); },
  };
}
