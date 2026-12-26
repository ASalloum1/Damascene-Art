import styles from './EnterKey.module.css';

/** Says on a button that Enter presses it from the field above. Only where there is a keyboard to press. */
export default function EnterKey() {
  return <kbd className={styles.key} aria-hidden="true">Enter</kbd>;
}
