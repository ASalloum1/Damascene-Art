// «افتح بريدك الإلكتروني» after sign-up (#383), in the frame of the approved sign-in page (#250 B).
// Every address gets this same page. A visitor who opens it directly types an address instead.
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from '../login/authCopy.js';
import { AuthSplitFrame } from '../login/AuthSplitFrame.jsx';
import { ACTIVATION_COPY } from './activationCopy.js';
import { NewLinkButton, NewLinkForm } from './NewLink.jsx';
import styles from '../login/authForm.module.css';

export default function CheckEmail({ onNavigate, params }) {
  const { lang } = useAccountLanguage();
  const copy = ACTIVATION_COPY[lang].checkEmail;
  const email = params?.email;

  return (
    <AuthSplitFrame line={AUTH_COPY[lang].registerLine}>
      <header>
        <h1 className={styles.heading}>{copy.title}</h1>
        <p className={styles.lede}>
          {email ? <>{copy.lineTo[0]}<bdi dir="ltr" className={styles.address}>{email}</bdi>{copy.lineTo[1]}</> : copy.line}
        </p>
        <p className={styles.lede}>{copy.help}</p>
      </header>
      {email ? <NewLinkButton email={email} /> : <NewLinkForm />}
      <p className={styles.links}>
        <span>
          {copy.ready}{' '}
          <button type="button" className={styles.linkButton} onClick={() => onNavigate('login')}>{copy.login}</button>
        </span>
        <span>
          {copy.wrongAddress}{' '}
          <button type="button" className={styles.linkButton} onClick={() => onNavigate('register')}>{copy.register}</button>
        </span>
      </p>
    </AuthSplitFrame>
  );
}
