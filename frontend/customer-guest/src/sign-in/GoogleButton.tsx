import { useLang } from '../lib/lang';
import googleG from './google-g.png';
import { useGoogle } from './google';
import { Trouble } from './Trouble';
import { GOOGLE_COPY } from './words/google';

/** Nothing shows until the server says that sign-in with Google is set up. google-g.png is Google's own logo; its colours never change and it stands on white in both themes (https://developers.google.com/identity/branding-guidelines). */
export function GoogleButton({ remember = false, disabled }: { remember?: boolean; disabled: boolean }) {
  const { t, lang } = useLang();
  const words = GOOGLE_COPY[lang];
  const { available, busy, error, start } = useGoogle(remember);
  if (!available) return null;
  return (
    <div className="google">
      <p className="google-or">{t('أو', 'or')}</p>
      <button type="button" className="google-button" onClick={start} disabled={busy || disabled} aria-busy={busy}><img src={googleG} alt="" width={20} height={20} /> {t('الدخول عبر Google', 'Continue with Google')}</button>
      <Trouble>{error && (error.code === 'wrong_address' ? <>{words.wrongAddress} <a href={error.url}>{words.rightAddress}</a></> : words.notices[error.code] ?? words.notices.failed)}</Trouble>
    </div>
  );
}
