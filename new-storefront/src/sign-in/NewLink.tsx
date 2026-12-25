import { Field } from '../parts/Field';
import { useNewLink, type LinkOptions } from './useNewLink';

/** Asks for an emailed link: a button when the address is known, a field and a button otherwise. */
export function NewLink(options: LinkOptions) {
  const { form, words, known, send, submit, typed, type, problem, busy } = useNewLink(options);
  if (known) return <button type="button" className="outline" disabled={busy} onClick={send}>{busy ? words.sending : words.send}</button>;
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <Field label={words.email} name="email" type="email" autoComplete="email" placeholder="email@example.com" value={typed} onChange={type} error={problem} required />
      <button className="solid" disabled={busy}>{busy ? words.sending : words.send}</button>
    </form>
  );
}
