import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { Trouble } from '../parts/Trouble';
import { useNewLink, type LinkOptions } from '../sign-in/useNewLink';

/** Asks for an emailed link: one button when the address is known, a field and a button otherwise. The button keeps the focus while it sends. */
export function AskLink(options: LinkOptions) {
  const { t } = useLang();
  const { form, words, known, send, submit, typed, type, problem, failure, busy } = useNewLink(options);
  if (known) return <><Trouble>{failure}</Trouble><button type="button" className="outline" aria-disabled={busy || undefined} onClick={send}>{busy ? words.sending : words.send}</button></>;
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <Field label={words.email} hint={t('البريد الذي سجّلت به في الموقع.', 'The one you registered with on this site.')} name="email" type="email" autoComplete="email" value={typed} onChange={type} readOnly={busy} error={problem} required />
      <Trouble>{failure}</Trouble>
      <button className="solid" aria-disabled={busy || undefined}>{busy ? words.sending : words.send}</button>
    </form>
  );
}
