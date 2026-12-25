import { focusFirstInvalid } from '@shared/focusFirstInvalid.mjs';
import { Pencil } from 'lucide-react';
import { useRef, useState, type SyntheticEvent } from 'react';
import { ApiError, errorText, type ErrorWords } from '../lib/answer';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import { Field } from '../parts/Field';
import { Failed, Waiting } from '../parts/States';
import { Trouble } from '../sign-in/Trouble';
import { cancelEmailChange, checkProfile, PROFILE_FIELDS, saveProfile, sendEmailLink, troublesFrom, type Profile, type ProfileField, type ProfileForm, type Troubles, type useAccount } from './profile';
import { Section } from './Section';
import { useFocusNext } from './useFocusNext';
import { ACCOUNT_COPY } from './words/account';

const KIND: Record<ProfileField, { autoComplete: string; type?: string; required?: boolean }> = {
  first_name: { autoComplete: 'given-name', required: true }, last_name: { autoComplete: 'family-name', required: true },
  email: { autoComplete: 'email', type: 'email', required: true }, phone: { autoComplete: 'tel', type: 'tel' }, address: { autoComplete: 'street-address' },
};
const LTR = new Set<ProfileField>(['email', 'phone']);

/** The personal details: read first, edited in their own place. */
export function Details({ account: { data, failed, retry } }: { account: ReturnType<typeof useAccount> }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<'saved' | 'savedEmailWaiting' | null>(null);
  const section = useRef<HTMLElement>(null), focus = useFocusNext(section);
  const read = () => { focus('.acct-edit'); setEditing(false); };
  const person = data?.profile;
  // Once the new email is confirmed, elsewhere too, nothing waits any more.
  const said = saved === 'savedEmailWaiting' && !person?.pending_email ? null : saved;
  return (
    <Section id="acct-details" ref={section} title={words.profile} action={person && !editing ? <button type="button" className="quiet acct-edit" onClick={() => { setSaved(null); setEditing(true); }}><Pencil aria-hidden /> {words.edit}</button> : undefined}>
      {!person ? (failed ? <Failed onRetry={retry}>{words.profileLoadError}</Failed> : <Waiting text={words.loading} />)
        : editing ? <Form person={person} onClose={read} onSaved={(waits) => { setSaved(waits ? 'savedEmailWaiting' : 'saved'); read(); }} />
          : (
            <>
              <dl className="acct-list">
                {PROFILE_FIELDS.map((field) => <div key={field} data-field={field}><dt>{words.fields[field]}</dt><dd>{person[field] ? <bdi dir={LTR.has(field) ? 'ltr' : undefined}>{person[field]}</bdi> : <span className="acct-unset">{words.notSet}</span>}</dd></div>)}
              </dl>
              {person.pending_email && <WaitingEmail email={person.pending_email} onOver={() => focus('.acct-edit')} onChange={() => setSaved(null)} />}
            </>
          )}
      <p className="acct-said" role="status">{said && words.status[said]}</p>
    </Section>
  );
}

const EMAIL_ERRORS: ErrorWords = { byStatus: { 429: [ACCOUNT_COPY.ar.emailChange.tooMany, ACCOUNT_COPY.en.emailChange.tooMany] } };

/** The new email until its link is opened. The page never says whether that address has an account already. */
function WaitingEmail({ email, onOver, onChange }: { email: string; onOver: () => void; onChange: () => void }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang].emailChange;
  const say = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<Profile>, done: string) => {
    if (busy) return; // the pressed button is not disabled, so it keeps the focus
    setBusy(true); onChange();
    try {
      const { pending_email } = await work();
      // Confirmed meanwhile: the page shows that, and no new link is on its way.
      if (work === cancelEmailChange || pending_email) say({ kind: work === cancelEmailChange ? 'done' : 'info', text: done });
      if (!pending_email) onOver();
    } catch (error) {
      console.error('Details.WaitingEmail: the request failed', error);
      say({ kind: 'error', text: errorText(error, lang, EMAIL_ERRORS) });
    }
    setBusy(false);
  };
  return (
    <div className="panel acct-waiting">
      <div><h3>{words.label}</h3><p><bdi dir="ltr">{email}</bdi> <span className="badge">{words.waiting}</span></p></div>
      <p>{words.help}</p>
      <div className="acct-do">
        <button type="button" className="outline" aria-disabled={busy || undefined} onClick={() => void run(() => sendEmailLink(email), words.resent)}>{words.resend}</button>
        <button type="button" className="quiet" aria-disabled={busy || undefined} onClick={() => void run(cancelEmailChange, words.cancelled)}>{words.cancel}</button>
      </div>
    </div>
  );
}

function Form({ person, onClose, onSaved }: { person: Profile; onClose: () => void; onSaved: (emailWaits: boolean) => void }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const say = useToast();
  // Only what was typed. A field nobody touched follows the account, so an email confirmed in another tab shows here too.
  const [typed, setTyped] = useState<Partial<ProfileForm>>({});
  const [troubles, setTroubles] = useState<Troubles<ProfileField>>({});
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  const value = (field: ProfileField) => typed[field] ?? person[field] ?? '';
  const change = (field: ProfileField, next: string) => { setTyped((now) => ({ ...now, [field]: next === (person[field] ?? '') ? undefined : next })); setTroubles((now) => ({ ...now, [field]: undefined })); };
  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    const form = Object.fromEntries(PROFILE_FIELDS.map((field) => [field, value(field)])) as ProfileForm;
    const found = checkProfile(form);
    setTroubles(found);
    if (Object.keys(found).length) { focusFirstInvalid(box); return; }
    const { email, ...rest } = Object.fromEntries(PROFILE_FIELDS.map((field) => [field, form[field].trim()])) as ProfileForm;
    const newEmail = email !== person.email;
    setBusy(true);
    try {
      const { pending_email } = await saveProfile(newEmail ? { ...rest, email } : rest);
      onSaved(newEmail && Boolean(pending_email));
    } catch (error) {
      setBusy(false);
      const refused = troublesFrom<ProfileField>(error);
      if (refused) { setTroubles(refused); focusFirstInvalid(box); return; }
      if (!(error instanceof ApiError && error.status === 401)) console.error('Details.save: the profile was not saved', error);
      say({ kind: 'error', text: errorText(error, lang, newEmail ? EMAIL_ERRORS : {}) });
    }
  };
  const hint = person.pending_email ? <>{words.emailChange.hintWaiting} <bdi dir="ltr">{person.pending_email}</bdi></> : words.emailChange.hint;
  return (
    <form ref={box} className="panel" onSubmit={save} noValidate>
      <div className="acct-fields">
        {PROFILE_FIELDS.map((field, i) => (
          <Field key={field} {...KIND[field]} name={field} className={field === 'address' ? 'acct-wide' : ''} label={words.fields[field]} autoFocus={i === 0} value={value(field)} onChange={(event) => change(field, event.target.value)}
            hint={field === 'email' ? hint : undefined} error={troubles[field] && words.fieldErrors[troubles[field]]} disabled={busy} />
        ))}
      </div>
      <Trouble>{Object.values(troubles).some(Boolean) && words.status.checkFields}</Trouble>
      <div className="acct-do"><button className="solid" disabled={busy}>{busy ? words.saving : words.save}</button><button type="button" className="quiet" onClick={onClose} disabled={busy}>{words.cancel}</button></div>
    </form>
  );
}
