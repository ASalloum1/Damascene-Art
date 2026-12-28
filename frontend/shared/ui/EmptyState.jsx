import Button from './Button.jsx';
import styles from './EmptyState.module.css';

/**
 * EmptyState — a list or a table without rows: what is missing, why, and the way on.
 *
 * @param {React.ComponentType} [icon] — lucide icon component
 * @param {string} title
 * @param {string} [description]
 * @param {string} [actionLabel] — with onAction, the button under it
 */
export default function EmptyState({ icon: Icon, title, description, actionLabel, onAction }) {
  return (
    <div className={styles.empty}>
      {Icon ? <span className={styles.glyph}><Icon size={24} strokeWidth={1.5} aria-hidden="true" /></span> : null}
      <h2 className={styles.title}>{title}</h2>
      {description ? <p className={styles.text}>{description}</p> : null}
      {actionLabel && onAction ? <Button variant="outline" size="sm" className={styles.action} onClick={onAction}>{actionLabel}</Button> : null}
    </div>
  );
}
