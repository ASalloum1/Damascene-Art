// «نسيت كلمة المرور؟» (#384), in the frame of the approved sign-in page (#250 B). Every address
// gets the same answer, so the page says what happens "if you have an account".
import { useRef, useState } from 'react';
import { API_CONFIG } from '../../../config/api.config.js';
import { useAccountLanguage } from '../format.js';
import { AUTH_COPY } from '../login/authCopy.js';
import { AuthSplitFrame } from '../login/AuthSplitFrame.jsx';
import { LinkRequestButton, LinkRequestForm } from '../login/LinkRequest.jsx';
import { PASSWORD_COPY } from './passwordCopy.js';
import styles from '../login/authForm.module.css';

const ENDPOINT = API_CONFIG.ENDPOINTS.passwordResetLink;

export default function ForgotPassword({ onNavigate }) {
  const { lang } = useAccountLanguage();
  const { forgot, sent } = PASSWORD_COPY[lang];
  const heading = useRef(null);
  const [sentTo, setSentTo] = useState(null);

  const show = (address) => {
    // The pressed button disappears. The heading stays, and says what comes next.
    heading.current.focus();
    setSentTo(address);
  };

  return (
    <AuthSplitFrame line={AUTH_COPY[lang].loginLine}>
      <header role="status">
        <h1 ref={heading} tabIndex={-1} className={styles.heading}>{sentTo ? sent.title : forgot.title}</h1>
        <p className={styles.lede}>
          {sentTo ? <>{sent.lineTo[0]}<bdi dir="ltr" className={styles.address}>{sentTo}</bdi>{sent.lineTo[1]}</> : forgot.line}
        </p>
        {sentTo ? <p className={styles.lede}>{sent.help}</p> : null}
      </header>
      {sentTo
        ? <LinkRequestButton endpoint={ENDPOINT} copy={sent.link} email={sentTo} />
        : <LinkRequestForm endpoint={ENDPOINT} copy={forgot.link} onSent={show} />}
      <p className={styles.links}>
        <span>
          {forgot.remembered}{' '}
          <button type="button" className={styles.linkButton} onClick={() => onNavigate('login')}>{forgot.login}</button>
        </span>
        {sentTo ? (
          <span>
            {sent.wrongAddress}{' '}
            <button type="button" className={styles.linkButton} onClick={() => show(null)}>{sent.change}</button>
          </span>
        ) : null}
      </p>
    </AuthSplitFrame>
  );
}
