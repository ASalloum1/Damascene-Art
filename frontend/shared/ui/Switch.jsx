import styles from './Switch.module.css';

/**
 * Switch — something that is on or off and changes at once, without a save button.
 *
 * @param {boolean} checked
 * @param {function} onChange
 * @param {string} name — the reader's name for it, with what it belongs to
 * @param {React.ReactNode} [label] — the words beside it
 * @param {string} [title] — the state in words, under the pointer
 */
export default function Switch({ checked, onChange, name, label, title, disabled = false, busy = false, className = '' }) {
  return (
    <button type="button" role="switch" aria-label={name} aria-checked={checked} aria-busy={busy || undefined} title={title}
      disabled={disabled || busy} className={`${styles.switch} ${className}`} onClick={onChange}>
      <span className={styles.track} aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </button>
  );
}
