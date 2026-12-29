import { PASSWORD_FIELDS, useFirstPassword, useHasPassword, usePasswordChange, usePasswordForm } from '../account/usePassword';
import { ACCOUNT_COPY } from '../account/words/account';
import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { Trouble } from '../parts/Trouble';

export const Password = () => (useHasPassword() ? <Own /> : <First />);

function Own() {
  const { t, lang } = useLang();
  const { open, start, close, openControl } = usePasswordChange(), words = ACCOUNT_COPY[lang];
  return (
    <div className="hm-says" data-open={open || undefined}>
      <p>{t('كلمة مرورك لا يراها أحد. إن غيّرتها، تخرج من حسابك على كل الأجهزة، ثم تدخل بالجديدة.', 'Nobody can see your password. If you change it, you are signed out on every device, and you sign in with the new one.')}</p>
      {open ? <Form close={close} /> : <div className="hm-do"><button type="button" className="outline" ref={openControl} onClick={start}>{words.changePassword}</button></div>}
    </div>
  );
}

function Form({ close }: { close: () => void }) {
  const { t, lang } = useLang();
  const { form, field, save, busy, trouble } = usePasswordForm(), words = ACCOUNT_COPY[lang];
  return (
    <form ref={form} className="hm-change" onSubmit={save} noValidate>
      {PASSWORD_FIELDS.map((name) => <Field key={name} {...field(name)} />)}
      <Trouble>{trouble}</Trouble>
      <div className="hm-do"><button className="solid" aria-disabled={busy || undefined}>{busy ? words.saving : t('حفظ كلمة المرور الجديدة', 'Save the new password')}</button><button type="button" className="outline" onClick={() => { if (!busy) close(); }} aria-disabled={busy || undefined}>{t('إلغاء', 'Cancel')}</button></div>
    </form>
  );
}

/** A customer who came with Google chooses the first password behind an emailed link. */
function First() {
  const { sentTo, failure, send, busy, words } = useFirstPassword();
  return (
    <div className="hm-says">
      <p>{words.line}</p>
      <div role="status">{sentTo && <><p>{words.lineTo[0]}<strong><bdi dir="ltr">{sentTo}</bdi></strong>{words.lineTo[1]}</p><p>{words.help}</p></>}</div>
      <Trouble>{failure}</Trouble>
      <div className="hm-do"><button type="button" className="outline" onClick={send} aria-disabled={busy || undefined}>{sentTo ? words.again : words.create}</button></div>
    </div>
  );
}
