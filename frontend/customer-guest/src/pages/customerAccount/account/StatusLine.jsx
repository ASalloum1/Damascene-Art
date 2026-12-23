import styles from './AccountB.module.css';

/** What came of the last save, under its form. `status.code` is a key of accountCopy.js. */
export function StatusLine({ status, t }) {
  if (!status) return null;
  return (
    <p className={status.type === 'error' ? styles.statusError : styles.statusSuccess} role={status.type === 'error' ? 'alert' : 'status'}>
      {t.status[status.code]}
    </p>
  );
}
