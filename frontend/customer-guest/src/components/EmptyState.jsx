import Button from './Button.jsx';
import styles from './EmptyState.module.css';

export function EmptyState({ icon: Icon, title, description, actionLabel, onAction }) {
  return (
    <div className={styles.container}>
      {Icon ? (
        <div className={styles.iconWrapper}>
          <Icon size={64} strokeWidth={1.2} className={styles.icon} />
        </div>
      ) : null}
      <h3 className={styles.title}>{title}</h3>
      {description ? <p className={styles.description}>{description}</p> : null}
      {actionLabel && onAction ? (
        <Button variant="outline" className="smart-outline" onClick={onAction}>{actionLabel}</Button>
      ) : null}
    </div>
  );
}

export default EmptyState;
