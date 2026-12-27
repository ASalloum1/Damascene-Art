import styles from './Switch.module.css';

/**
 * Switch — something that is on or off and changes at once, without a save button.
 *
 * @param {boolean} checked
 * @param {function} onChange
 * @param {string} name — the reader's name for it, with what it belongs to
 * @param {React.ReactNode} [label] — what it belongs to, where nothing beside it says so
 * @param {[string, string]} [states] — its state in one word, on and off: «يبيع», «متوقف». Every switch without a `label` has them.
 * @param {string} [title] — more about the state, under the pointer
 */
export default function Switch({ checked, onChange, name, label, states, title, disabled = false, busy = false, className = '' }) {
  return (
    <button type="button" role="switch" aria-label={name} aria-checked={checked} aria-busy={busy || undefined} title={title}
      disabled={disabled || busy} className={`${styles.switch} ${className}`} onClick={onChange}>
      <span className={styles.track} aria-hidden="true" />
      {label ? <span>{label}</span> : null}
      {/* Both words lie on one place, so a column keeps its width when one of them changes. */}
      {states ? <span className={styles.states}>{states.map((word, index) => <span key={word} data-now={checked === (index === 0)}>{word}</span>)}</span> : null}
    </button>
  );
}
