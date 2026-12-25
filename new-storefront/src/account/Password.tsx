import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { Trouble } from '../sign-in/Trouble';
import { Section } from './Section';
import { PASSWORD_FIELDS, useFirstPassword, useHasPassword, usePasswordChange, usePasswordForm } from './usePassword';
import { ACCOUNT_COPY } from './words/account';

export const Password = () => (useHasPassword() ? <ChangePassword /> : <FirstPassword />);

function ChangePassword() {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const { open, start, close, openControl } = usePasswordChange();
  return (
    <Section id="acct-password" title={words.password} line={words.passwordSummary}
      action={<button type="button" className="quiet" ref={openControl} aria-expanded={open} aria-controls="acct-password-form" onClick={open ? close : start}>{open ? words.cancel : words.change}</button>}>
      {open && <Form />}
    </Section>
  );
}

function Form() {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const { form, save, busy, field, trouble } = usePasswordForm();
  return (
    <form id="acct-password-form" ref={form} className="panel" onSubmit={save} noValidate>
      <div className="acct-fields">{PASSWORD_FIELDS.map((name, i) => <Field key={name} {...field(name)} className={i === 0 ? 'acct-wide' : ''} />)}</div>
      <Trouble>{trouble}</Trouble>
      <div className="acct-do"><button className="solid" aria-disabled={busy || undefined}>{busy ? words.saving : words.changePassword}</button></div>
    </form>
  );
}

function FirstPassword() {
  const { lang } = useLang();
  const { sentTo, send, busy, words } = useFirstPassword();
  return (
    <Section id="acct-password" title={ACCOUNT_COPY[lang].password} line={words.line} action={<button type="button" className="quiet" aria-disabled={busy || undefined} onClick={send}>{sentTo ? words.again : words.create}</button>}>
      <div role="status">{sentTo && <div className="panel"><p><strong>{words.lineTo[0]}<bdi dir="ltr">{sentTo}</bdi>{words.lineTo[1]}</strong></p><p>{words.help}</p></div>}</div>
    </Section>
  );
}
