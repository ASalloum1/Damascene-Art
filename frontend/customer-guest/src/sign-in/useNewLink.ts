import { useRef, useState, type ChangeEvent, type RefObject, type SyntheticEvent } from 'react';
import { errorText } from '../lib/answer';
import { api, ApiError } from '../lib/api';
import { useLang } from '../lib/lang';
import { keepWay, useWayBack } from '../lib/places';
import { useToast } from '../lib/toast';
import { ACTIVATION_COPY } from './words/activation';

export type LinkWords = typeof ACTIVATION_COPY.ar.newLink;
export type LinkOptions = {
  /** Known already: then there is nothing to type. */
  email?: string;
  path?: string; words?: LinkWords;
  /** What the field starts with. */
  start?: string;
  /** Replaces the short message, for a page that shows the next step itself. */
  onSent?: (email: string) => void;
};
export type NewLinkAsking = {
  words: LinkWords;
  /** The address is known: a button that calls `send` is enough. */
  known: boolean; send: () => void;
  /** Otherwise a <form> with one field. */
  form: RefObject<HTMLFormElement | null>; submit: (event: SyntheticEvent) => void;
  typed: string; type: (event: ChangeEvent<HTMLInputElement>) => void; problem: string | null;
  /** Why no link was sent, beside the button until the next try. */
  failure: string | null;
  busy: boolean;
};

/** Asks for an emailed link: of activation, unless `path` and `words` say another. The answer is the same for every address, so `words.sent` promises nothing. */
export function useNewLink({ email, path = '/customers/activation-link', words: given, start = '', onSent }: LinkOptions = {}): NewLinkAsking {
  const { lang } = useLang(), words = given ?? ACTIVATION_COPY[lang].newLink, say = useToast();
  const { state: way } = useWayBack();
  const [typed, setTyped] = useState(start);
  const [trouble, setTrouble] = useState<'required' | 'invalid' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const refuse = (why: 'required' | 'invalid') => { setTrouble(why); form.current?.querySelector('input')?.focus(); };
  const send = async (to: string) => {
    if (busy) return;
    setBusy(true); setFailure(null);
    try {
      await api(path, { method: 'POST', body: { email: to }, guest: true });
      if (way.from || way.add) keepWay(way); // the page of an old link knows none, and leaves what is kept
      if (onSent) onSent(to); else say({ text: words.sent, lasts: 8000 });
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) refuse('invalid');
      else {
        console.error(`useNewLink.send: ${path} did not work`, { status: error instanceof ApiError ? error.status : 0 });
        setFailure(errorText(error, lang, { byStatus: { 429: [words.errors.rate_limited, words.errors.rate_limited] }, fallback: [words.errors.failed, words.errors.failed] }));
      }
    }
    setBusy(false);
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const to = typed.trim();
    if (!to) refuse('required');
    else if (form.current?.querySelector('input')?.validity.typeMismatch) refuse('invalid');
    else void send(to);
  };
  return { words, known: Boolean(email), send: () => { if (email) void send(email); }, form, submit, typed, type: (event) => { setTyped(event.target.value); setTrouble(null); }, problem: trouble && words.errors[trouble], failure, busy };
}
