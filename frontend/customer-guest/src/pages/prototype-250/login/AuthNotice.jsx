import { CircleAlert, Info } from 'lucide-react';
import styles from './authForm.module.css';

/** A form-level message: `error` is announced at once, `info` politely. */
export function AuthNotice({ tone = 'error', children }) {
  const Icon = tone === 'error' ? CircleAlert : Info;
  return (
    <div
      className={tone === 'error' ? styles.noticeError : styles.noticeInfo}
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? undefined : 'polite'}
    >
      <Icon size={18} aria-hidden="true" className={styles.noticeIcon} />
      <div>{children}</div>
    </div>
  );
}
