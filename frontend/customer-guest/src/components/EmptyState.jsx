import Button from './Button.jsx';
import styles from './EmptyState.module.css';

export function EmptyState({ icon: Icon, title, description, actionLabel, onAction }) {
  return (
    <div className={styles.container}>
      {Icon ? (
        <div className={styles.iconWrapper}>
          <Icon size={64} strokeWidth={1.2} aria-hidden="true" />
        </div>
      ) : null}
      <h2 className={styles.title}>{title}</h2>
      {description ? <p className={styles.description}>{description}</p> : null}
      {actionLabel && onAction ? (
        <Button variant="outline" onClick={onAction}>{actionLabel}</Button>
      ) : null}
    </div>
  );
}

export default EmptyState;
