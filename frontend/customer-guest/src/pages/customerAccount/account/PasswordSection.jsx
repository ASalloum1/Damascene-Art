// «كلمة المرور» on «حسابي»: the change form of the approved page (#250 B), or, for a customer who came
// with Google and has no password, the button that sends a link to create one (#392, ADR 0057).
import { useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Button } from '../../../components/Button.jsx';
import { InputField } from '../../../components/InputField.jsx';
import { useKeptFocus } from '../../../hooks/useKeptFocus.js';
import { PASSWORD_COPY } from '../password/passwordCopy.js';
import { StatusLine } from './StatusLine.jsx';
import { useFirstPassword, usePasswordChange } from './useAccountData.js';
import styles from './AccountB.module.css';

function Section({ title, line, action, children }) {
  return (
    <section className={styles.section} aria-labelledby="account-b-password">
      <div className={styles.sectionHead}>
        <div className={styles.passwordHead}>
          <KeyRound size={18} aria-hidden="true" className={styles.headIcon} />
          <div>
            <h2 id="account-b-password" className={styles.sectionTitle}>{title}</h2>
            <p className={styles.muted}>{line}</p>
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** `t` is the page's copy, accountCopy.js. */
export function ChangePassword({ t }) {
  const password = usePasswordChange();
  const [open, setOpen] = useState(false);

  const toggle = () => {
    password.reset();
    setOpen((isOpen) => !isOpen);
  };
  const save = (event) => {
    event.preventDefault();
    password.submit();
  };

  return (
    <Section
      title={t.password}
      line={t.passwordSummary}
      action={(
        <Button
          variant={open ? 'ghost' : 'outline'}
          size="sm"
          className={open ? undefined : styles.outlineButton}
          onClick={toggle}
          aria-expanded={open}
          aria-controls="account-b-password-form"
        >
          {open ? t.cancel : t.change}
        </Button>
      )}
    >
      {open ? (
        <form id="account-b-password-form" onSubmit={save} noValidate className={styles.passwordForm}>
          <div className={styles.formGrid}>
            {['current_password', 'password', 'password_confirmation'].map((field) => (
              <div key={field} className={field === 'current_password' ? styles.fullRow : undefined}>
                <InputField
                  label={t.fields[field]}
                  name={field}
                  type="password"
                  autoComplete={field === 'current_password' ? 'current-password' : 'new-password'}
                  value={password.form[field]}
                  onChange={(event) => password.setField(field, event.target.value)}
                  error={password.errors[field] ? t.fieldErrors[password.errors[field]] : undefined}
                  hint={field === 'password' ? t.passwordHint : undefined}
                  disabled={password.saving}
                  required
                />
              </div>
            ))}
          </div>
          <StatusLine status={password.status} t={t} />
          <div className={styles.actions}>
            <Button type="submit" variant="primary" loading={password.saving}>{t.changePassword}</Button>
          </div>
        </form>
      ) : null}
    </Section>
  );
}

/** The password itself is chosen behind the link of «نسيت كلمة المرور؟», which proves that the inbox is theirs. */
export function FirstPassword({ title, lang }) {
  const copy = PASSWORD_COPY[lang].first;
  const { sentTo, sending, send } = useFirstPassword(copy);
  const button = useRef(null);
  useKeptFocus(button, sending);

  return (
    <Section
      title={title}
      line={copy.line}
      action={(
        <Button variant="outline" size="sm" className={styles.outlineButton} loading={sending} onClick={send} ref={button}>
          {sentTo ? copy.again : copy.create}
        </Button>
      )}
    >
      {sentTo ? (
        <div role="status">
          <p className={styles.statusSuccess}>
            {copy.lineTo[0]}<bdi dir="ltr" className={styles.hintEmail}>{sentTo}</bdi>{copy.lineTo[1]}
          </p>
          <p className={`${styles.muted} ${styles.linkHelp}`}>{copy.help}</p>
        </div>
      ) : null}
    </Section>
  );
}
