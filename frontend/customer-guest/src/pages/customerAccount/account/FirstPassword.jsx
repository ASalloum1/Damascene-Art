// «كلمة المرور» on «حسابي» for a customer who came with Google and has none (#392, ADR 0057). It stands
// where the change form stands and is built from that section's parts. The password itself is chosen
// behind the link of «نسيت كلمة المرور؟», which proves that the inbox is theirs.
import { useEffect, useRef } from 'react';
import { KeyRound } from 'lucide-react';
import { Button } from '../../../components/Button.jsx';
import { PASSWORD_COPY } from '../password/passwordCopy.js';
import { useFirstPassword } from './useAccountData.js';
import styles from './AccountB.module.css';

export function FirstPassword({ title, lang }) {
  const copy = PASSWORD_COPY[lang].first;
  const { sentTo, sending, send } = useFirstPassword(copy);
  const button = useRef(null);
  // The button is disabled while the request runs, and a disabled button loses the focus.
  useEffect(() => {
    if (!sending) return undefined;
    const pressed = button.current;
    return () => { if (document.activeElement === document.body) pressed.focus(); };
  }, [sending]);

  return (
    <section className={styles.section} aria-labelledby="account-b-password">
      <div className={styles.sectionHead}>
        <div className={styles.passwordHead}>
          <KeyRound size={18} aria-hidden="true" className={styles.headIcon} />
          <div>
            <h2 id="account-b-password" className={styles.sectionTitle}>{title}</h2>
            <p className={styles.muted}>{copy.line}</p>
          </div>
        </div>
        <Button variant="outline" size="sm" className={styles.outlineButton} loading={sending} onClick={send} ref={button}>
          {sentTo ? copy.again : copy.create}
        </Button>
      </div>
      {sentTo ? (
        <div role="status">
          <p className={styles.statusSuccess}>
            {copy.lineTo[0]}<bdi dir="ltr" className={styles.hintEmail}>{sentTo}</bdi>{copy.lineTo[1]}
          </p>
          <p className={`${styles.muted} ${styles.linkHelp}`}>{copy.help}</p>
        </div>
      ) : null}
    </section>
  );
}
