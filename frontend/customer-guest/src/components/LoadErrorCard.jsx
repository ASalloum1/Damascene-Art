import { AlertCircle } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import Button from './Button.jsx';
import styles from './LoadErrorCard.module.css';

/**
 * Something the page could not load, with «إعادة المحاولة» (#243 round 2: load failures stay
 * in place as a card, like the page's other cards). Its colours are the page's tokens, so a
 * page that remaps them for dark mode (the contact page) gives it the dark surface.
 */
export function LoadErrorCard({ title, description, retryLabel, onRetry, compact = false }) {
  const { preferences } = useAuthPreferences();
  const retryText = retryLabel ?? (preferences.language === 'en' ? 'Try again' : 'إعادة المحاولة');
  return (
    <div className={`${styles.card} ${compact ? styles.compact : ''}`} role="alert">
      <AlertCircle size={compact ? 28 : 40} strokeWidth={1.5} className={styles.icon} aria-hidden="true" />
      <h3 className={styles.title}>{title}</h3>
      {description ? <p className={styles.description}>{description}</p> : null}
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>{retryText}</Button>
      ) : null}
    </div>
  );
}

export default LoadErrorCard;
