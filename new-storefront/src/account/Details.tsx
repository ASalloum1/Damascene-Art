import { Pencil } from 'lucide-react';
import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { Failed, Waiting } from '../parts/States';
import { Trouble } from '../sign-in/Trouble';
import { PROFILE_FIELDS, type Profile, type useAccount } from './profile';
import { Section } from './Section';
import { useDetails, useDetailsForm, useWaitingEmail, type DetailsWay } from './useDetails';
import { ACCOUNT_COPY } from './words/account';
import { KEPT_WORDS } from './words/guest';

/** The personal details: read first, edited in their own place. */
export function Details({ account }: { account: ReturnType<typeof useAccount> }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const { state, retry, person, facts, editing, edit, editControl, said, waitingEmail, way } = useDetails(account);
  return (
    <Section id="acct-details" title={words.profile} action={person && !editing ? <button type="button" className="quiet acct-edit" ref={editControl} onClick={edit}><Pencil aria-hidden /> {words.edit}</button> : undefined}>
      {!person ? (state === 'failed' ? <Failed onRetry={retry}>{words.profileLoadError}</Failed> : <Waiting text={words.loading} />)
        : editing ? <Form person={person} way={way} />
          : (
            <>
              <dl className="acct-list">
                {facts.map(({ field, name, value, ltr }) => <div key={field} data-field={field}><dt>{name}</dt><dd>{value ? <bdi dir={ltr ? 'ltr' : undefined}>{value}</bdi> : <span className="acct-unset">{words.notSet}</span>}</dd></div>)}
              </dl>
              {waitingEmail && <WaitingEmail email={waitingEmail} way={way} />}
            </>
          )}
      <p className="acct-said" role="status">{said}</p>
    </Section>
  );
}

function WaitingEmail({ email, way }: { email: string; way: DetailsWay }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang].emailChange;
  const { busy, sendAgain, cancelChange } = useWaitingEmail(email, way);
  return (
    <div className="panel acct-waiting">
      <div><h3>{words.label}</h3><p><bdi dir="ltr">{email}</bdi> <span className="badge">{words.waiting}</span></p></div>
      <p>{words.help}</p>
      <div className="acct-do">
        <button type="button" className="outline" aria-disabled={busy || undefined} onClick={sendAgain}>{words.resend}</button>
        <button type="button" className="quiet" aria-disabled={busy || undefined} onClick={cancelChange}>{words.cancel}</button>
      </div>
    </div>
  );
}

function Form({ person, way }: { person: Profile; way: DetailsWay }) {
  const { lang } = useLang();
  const words = ACCOUNT_COPY[lang];
  const { form, save, busy, field, trouble, kept, cancel } = useDetailsForm(person, way);
  return (
    <form ref={form} className="panel" onSubmit={save} noValidate>
      {kept && <p>{KEPT_WORDS[lang]}</p>}
      <div className="acct-fields">{PROFILE_FIELDS.map((name) => <Field key={name} {...field(name)} className={name === 'address' ? 'acct-wide' : ''} />)}</div>
      <Trouble>{trouble}</Trouble>
      <div className="acct-do"><button className="solid" aria-disabled={busy || undefined}>{busy ? words.saving : words.save}</button><button type="button" className="quiet" onClick={cancel} aria-disabled={busy || undefined}>{words.cancel}</button></div>
    </form>
  );
}
