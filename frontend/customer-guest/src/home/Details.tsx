import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { useAccount } from '../account/profile';
import { useDetails, useDetailsForm, useWaitingEmail, type DetailPart } from '../account/useDetails';
import { useProfilePhoto } from '../account/useProfilePhoto';
import { ACCOUNT_COPY } from '../account/words/account';
import { KEPT_WORDS } from '../account/words/guest';
import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { Failed } from '../parts/States';
import { Trouble } from '../parts/Trouble';

type Book = Omit<ReturnType<typeof useDetails>, 'editControl'>;

/** What the store knows about the customer, as sentences. Each one is changed where it stands, one at a time. */
export function Details({ account }: { account: ReturnType<typeof useAccount> }) {
  const { t, lang } = useLang();
  const { editControl, ...details } = useDetails(account), words = ACCOUNT_COPY[lang], { person } = details;
  const said = <p role="status" className="hm-said">{details.said}</p>;
  if (details.state === 'failed') return <><Failed onRetry={details.retry}><strong>{words.profileLoadError}.</strong> {details.problem}</Failed>{said}</>;
  if (!person) return <><p role="status">{words.loading}…</p>{said}</>;
  const value = (text: string, ltr = false) => <strong><bdi dir={ltr ? 'ltr' : undefined}>{text}</bdi></strong>;
  const parts: { part: DetailPart; is: ReactNode; change: string }[] = [
    { part: 'name', is: <>{t('اسمك ', 'Your name is ')}{value(`${person.first_name} ${person.last_name}`.trim())}.</>, change: t('تعديل الاسم', 'Edit your name') },
    { part: 'email', is: <>{t('بريدك ', 'Your email is ')}{value(person.email, true)}{t('، وبه تسجّل الدخول.', ', and you sign in with it.')}</>, change: t('تعديل البريد', 'Edit your email') },
    person.phone ? { part: 'phone', is: <>{t('رقم هاتفك ', 'Your phone number is ')}{value(person.phone, true)}.</>, change: t('تعديل رقم الهاتف', 'Edit your phone number') }
      : { part: 'phone', is: t('لم تكتب رقم هاتفك بعد.', 'You have not given a phone number yet.'), change: t('إضافة رقم هاتف', 'Add a phone number') },
    { part: 'address', is: <>{person.address ? <>{t('عنوان سكنك ', 'You live at ')}{value(person.address)}.</> : t('لم تكتب عنوان سكنك بعد.', 'You have not given your home address yet.')} {t('أما التوصيل فتختار عنوانه من ', 'Delivery uses the addresses in ')}<Link to="/addresses">{words.ownPages.addresses}</Link>.</>,
      change: person.address ? t('تعديل عنوان السكن', 'Edit your home address') : t('إضافة عنوان السكن', 'Add your home address') },
  ];
  return (
    <div className="hm-know">
      <div className="hm-lines">{said}{parts.map(({ part, is, change }) => (
        <div key={part} className="hm-says" data-open={details.editing === part || undefined}>
          <p>{is}</p>
          {details.editing === part ? <Change part={part} of={details} /> : <div className="hm-do"><button type="button" className="link" ref={editControl(part)} onClick={() => details.edit(part)}>{change}</button></div>}
          {part === 'email' && details.waitingEmail && <Waiting email={details.waitingEmail} way={details.way} />}
        </div>
      ))}</div>
      <Photo account={account} />
    </div>
  );
}

function Change({ part, of }: { part: DetailPart; of: Book }) {
  const { t, lang } = useLang();
  const { form, field, fields, ...change } = useDetailsForm(of.person!, part, of.way), words = ACCOUNT_COPY[lang];
  return (
    <form ref={form} className="hm-change" onSubmit={change.save} noValidate>
      {change.kept && <p>{KEPT_WORDS[lang]}</p>}
      {fields.map((name) => <Field key={name} {...field(name)} />)}
      <Trouble>{change.failure}</Trouble>
      <div className="hm-do"><button className="solid" aria-disabled={change.busy || undefined}>{change.busy ? words.saving : words.save}</button><button type="button" className="outline" onClick={change.cancel} aria-disabled={change.busy || undefined}>{t('إلغاء', 'Cancel')}</button></div>
    </form>
  );
}

/** A new email counts only once its link is opened. */
function Waiting({ email, way }: { email: string; way: Book['way'] }) {
  const { lang } = useLang();
  const { busy, failure, sendAgain, cancelChange } = useWaitingEmail(email, way), words = ACCOUNT_COPY[lang].emailChange;
  return (
    <div className="hm-waits">
      <p>{words.label} <strong><bdi dir="ltr">{email}</bdi></strong> {words.waiting}.</p><p>{words.help}</p>
      <Trouble>{failure}</Trouble>
      <div className="hm-do"><button type="button" className="outline" onClick={sendAgain} aria-disabled={busy || undefined}>{words.resend}</button><button type="button" className="outline" onClick={cancelChange} aria-disabled={busy || undefined}>{words.cancel}</button></div>
    </div>
  );
}

/** The customer's own photo. Until there is one, its place holds only the carved letters of their name. */
function Photo({ account }: { account: ReturnType<typeof useAccount> }) {
  const { t } = useLang();
  const { chooser, ...photo } = useProfilePhoto(account);
  return (
    <div className="hm-photo">
      {photo.address ? <img src={photo.address} alt={t('صورتك', 'Your photo')} width={320} height={320} onError={photo.onBroken} /> : photo.initials && <span className="hm-photo-none" aria-hidden="true"><span className="carved">{photo.initials}</span></span>}
      <p>{photo.has ? t('هذه صورتك. يراها المتجر بجانب اسمك.', 'This is your photo. The store sees it beside your name.') : t('لا صورة لك بعد. إن أضفتها، يراها المتجر بجانب اسمك.', 'You have no photo yet. If you add one, the store sees it beside your name.')}</p>
      <input ref={chooser} type="file" hidden accept={photo.accept} onChange={photo.picked} />
      <div className="hm-do"><button type="button" className="outline" onClick={photo.choose} aria-disabled={!photo.ready || undefined}>{photo.busy ? `${photo.status}…` : photo.has ? t('تبديل الصورة', 'Change the photo') : t('إضافة صورة', 'Add a photo')}</button>
        {photo.has && <button type="button" className="outline" onClick={(event) => { photo.remove(); (event.currentTarget.previousElementSibling as HTMLElement | null)?.focus(); }} aria-disabled={!photo.ready || undefined}>{t('إزالة الصورة', 'Remove the photo')}</button>}</div>
      <p role="status" className="sr">{photo.status}</p>
    </div>
  );
}
