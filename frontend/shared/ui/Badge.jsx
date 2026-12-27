import styles from './Badge.module.css';

const STATES = new Set(['success', 'danger', 'warning', 'info', 'purple', 'calm']);

/**
 * Badge — a state is a dot in its colour and a word; anything else (a kind, a role) is a quiet tag.
 *
 * @param {React.ReactNode} text
 * @param {'success'|'danger'|'warning'|'info'|'purple'|'calm'|'default'|'gold'} variant — green is done, blue is on its way,
 *   orange needs somebody, purple came back, red is cancelled or missing, on every screen; calm asks for nothing and is no success
 */
export default function Badge({ text, variant = 'default' }) {
  return <span className={STATES.has(variant) ? `${styles.state} ${styles[variant]}` : styles.tag}>{text}</span>;
}
