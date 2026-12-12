import { AlertCircle } from 'lucide-react';
import Button from './Button.jsx';
import styles from './LoadErrorCard.module.css';

/**
 * Something the page could not load, with «إعادة المحاولة» (#243 round 2: load failures stay
 * in place as a card, like the page's other cards). `auth-theme-card` gives it the dark
 * surface on pages that follow the theme (shared/AuthPreferences.css).
 */
export function LoadErrorCard({ title, description, retryLabel = 'إعادة المحاولة', onRetry, compact = false }) {
  return (
    <div className={`${styles.card} ${compact ? styles.compact : ''} auth-theme-card`} role="alert">
      <AlertCircle size={compact ? 28 : 40} strokeWidth={1.5} className={styles.icon} aria-hidden="true" />
      <h3 className={`${styles.title} auth-theme-title`}>{title}</h3>
      {description ? <p className={styles.description}>{description}</p> : null}
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>{retryLabel}</Button>
      ) : null}
    </div>
  );
}

export default LoadErrorCard;
