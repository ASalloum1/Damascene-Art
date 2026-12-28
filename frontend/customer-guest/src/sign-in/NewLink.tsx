import { Field } from '../parts/Field';
import { Trouble } from '../parts/Trouble';
import { useNewLink, type LinkOptions } from './useNewLink';

/** Asks for an emailed link: a button when the address is known, a field and a button otherwise. */
export function NewLink(options: LinkOptions) {
  const { form, words, known, send, submit, typed, type, problem, failure, busy } = useNewLink(options);
  if (known) return <><Trouble>{failure}</Trouble><button type="button" className="outline" aria-disabled={busy || undefined} onClick={send}>{busy ? words.sending : words.send}</button></>;
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <Field label={words.email} name="email" type="email" autoComplete="email" value={typed} onChange={type} error={problem} required />
      <Trouble>{failure}</Trouble>
      <button className="solid" aria-disabled={busy || undefined}>{busy ? words.sending : words.send}</button>
    </form>
  );
}
