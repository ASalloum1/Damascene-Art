import { useRef, useState, type SyntheticEvent } from 'react';
import { errorText } from '../lib/answer';
import { api, ApiError } from '../lib/api';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import { Field } from '../parts/Field';
import { ACTIVATION_COPY } from './words/activation';

type Words = typeof ACTIVATION_COPY.ar.newLink;
type Props = {
  /** Known already: only a button. Otherwise the visitor types it. */
  email?: string;
  path?: string; words?: Words;
  /** Replaces the short message, for a page that shows the next step itself. */
  onSent?: (email: string) => void;
};

/** Asks for an emailed link: of activation, unless `path` and `words` say another. The answer is the same for every address, so `words.sent` promises nothing. */
export function NewLink({ email, path = '/customers/activation-link', words: given, onSent }: Props) {
  const { lang } = useLang();
  const words = given ?? ACTIVATION_COPY[lang].newLink;
  const say = useToast();
  const [typed, setTyped] = useState('');
  const [trouble, setTrouble] = useState<'required' | 'invalid' | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLFormElement>(null);

  const refuse = (why: 'required' | 'invalid') => { setTrouble(why); field.current?.querySelector('input')?.focus(); };
  const send = async (to: string) => {
    setBusy(true);
    try {
      await api(path, { method: 'POST', body: { email: to }, guest: true });
      if (onSent) onSent(to); else say({ text: words.sent, lasts: 8000 });
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) refuse('invalid');
      else {
        console.error(`NewLink.send: ${path} did not work`, { status: error instanceof ApiError ? error.status : 0 });
        say({ kind: 'error', text: errorText(error, lang, { byStatus: { 429: [words.errors.rate_limited, words.errors.rate_limited] }, fallback: [words.errors.failed, words.errors.failed] }) });
      }
    }
    setBusy(false);
  };
  if (email) return <button type="button" className="outline" disabled={busy} onClick={() => void send(email)}>{busy ? words.sending : words.send}</button>;
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const to = typed.trim();
    if (!to) refuse('required');
    else if (field.current?.querySelector('input')?.validity.typeMismatch) refuse('invalid');
    else void send(to);
  };
  return (
    <form ref={field} onSubmit={submit} noValidate>
      <Field label={words.email} name="email" type="email" autoComplete="email" placeholder="email@example.com" value={typed} onChange={(event) => { setTyped(event.target.value); setTrouble(null); }} error={trouble && words.errors[trouble]} required />
      <button className="solid" disabled={busy}>{busy ? words.sending : words.send}</button>
    </form>
  );
}
