import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { useRef, useState, type SyntheticEvent } from 'react';
import { ApiError, errorText } from '../lib/answer';
import { clearCustomer, notifyCustomerChange } from '../lib/customer';
import { useLang } from '../lib/lang';
import { disconnectRealtime } from '../lib/realtime';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { Field } from '../parts/Field';
import { Trouble } from '../sign-in/Trouble';
import { PASSWORD_COPY } from '../sign-in/words/password';
import { changePassword, checkPassword, sendPasswordLink, troublesFrom, type PasswordForm, type Troubles } from './profile';
import { Section } from './Section';
import { ACCOUNT_COPY } from './words/account';

const FIELDS = ['current_password', 'password', 'password_confirmation'] as const;
const EMPTY: PasswordForm = { current_password: '', password: '', password_confirmation: '' };

export function Password() {
  // A customer who came with Google has no password yet.
  const { user } = useSession();
  return user?.has_password === false ? <FirstPassword /> : <ChangePassword />;
}

function ChangePassword() {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const [open, setOpen] = useState(false);
  return (
    <Section id="acct-password" title={words.password} line={words.passwordSummary}
      action={<button type="button" className="quiet" aria-expanded={open} aria-controls="acct-password-form" onClick={() => setOpen((was) => !was)}>{open ? words.cancel : words.change}</button>}>
      {open && <Form />}
    </Section>
  );
}

/** What was typed goes when it closes. A saved password ends every session of the account, this one too. */
function Form() {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const say = useToast();
  const [form, setForm] = useState(EMPTY);
  const [troubles, setTroubles] = useState<Troubles<keyof PasswordForm>>({});
  const [refused, setRefused] = useState(false); // by the server, so the password has not changed
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  const show = (found: typeof troubles, byServer: boolean) => { setTroubles(found); setRefused(byServer); focusFirstInvalid(box); };
  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    const found = checkPassword(form);
    if (Object.keys(found).length) { show(found, false); return; }
    setBusy(true);
    try {
      await changePassword(form);
      say({ kind: 'done', text: words.status.changed, lasts: 8000 });
      disconnectRealtime();
      clearCustomer(); // which opens the sign-in page
      notifyCustomerChange();
    } catch (error) {
      setBusy(false);
      const wrong = troublesFrom<keyof PasswordForm>(error);
      if (wrong) { show(wrong, true); return; }
      console.error('Password.save: the password did not change', { status: error instanceof ApiError ? error.status : 0 });
      say({ kind: 'error', text: errorText(error, lang) });
    }
  };
  return (
    <form id="acct-password-form" ref={box} className="panel" onSubmit={save} noValidate>
      <div className="acct-fields">
        {FIELDS.map((field, i) => (
          <Field key={field} type="password" name={field} className={i === 0 ? 'acct-wide' : ''} autoComplete={i === 0 ? 'current-password' : 'new-password'} autoFocus={i === 0} label={words.fields[field]} hint={field === 'password' ? words.passwordHint : undefined}
            error={troubles[field] && words.fieldErrors[troubles[field]]} value={form[field]} disabled={busy} required
            onChange={(event) => { const { value } = event.target; setForm((now) => ({ ...now, [field]: value })); setTroubles((now) => ({ ...now, [field]: undefined })); }} />
        ))}
      </div>
      <Trouble>{Object.values(troubles).some(Boolean) && (refused ? words.status.notChanged : words.status.checkFields)}</Trouble>
      <div className="acct-do"><button className="solid" disabled={busy}>{busy ? words.saving : words.changePassword}</button></div>
    </form>
  );
}

/** The password itself is chosen behind an emailed link, which proves that the inbox is theirs. */
function FirstPassword() {
  const { lang } = useLang();
  const words = PASSWORD_COPY[lang].first;
  const { user } = useSession();
  const say = useToast();
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const email = user?.email ?? null, sentTo = sent === email ? sent : null; // the link stops working when the account gets another email
  const send = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await sendPasswordLink();
      if (sentTo) say({ kind: 'done', text: words.sentAgain }); // the message on the page would look the same as before
      setSent(email);
    } catch (error) {
      console.error('Password.send: the link was not sent', { status: error instanceof ApiError ? error.status : 0 });
      say({ kind: 'error', text: errorText(error, lang, { byStatus: { 429: [PASSWORD_COPY.ar.first.tooMany, PASSWORD_COPY.en.first.tooMany] } }) });
    }
    setBusy(false);
  };
  return (
    <Section id="acct-password" title={ACCOUNT_COPY[lang].password} line={words.line} action={<button type="button" className="quiet" aria-disabled={busy || undefined} onClick={() => void send()}>{sentTo ? words.again : words.create}</button>}>
      <div role="status">{sentTo && <div className="panel"><p><strong>{words.lineTo[0]}<bdi dir="ltr">{sentTo}</bdi>{words.lineTo[1]}</strong></p><p>{words.help}</p></div>}</div>
    </Section>
  );
}
