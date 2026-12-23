import { AlertTriangle } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import Button from './Button.jsx';
import styles from './LoadErrorCard.module.css';

/**
 * Something the page could not load, with «إعادة المحاولة» (#243 round 2: load failures stay
 * in place as a card, like the page's other cards), centred, with a large thin gold triangle and
 * no red (owner, 2026-12-23, the same idea as the staff apps' shared/LoadFailure.jsx).
 * `compact` is the same look with less height. Its colours are the page's tokens, so a
 * page that remaps them for dark mode (the contact page) gives it the dark surface.
 */
export function LoadErrorCard({ title, description, retryLabel, onRetry, compact = false }) {
  const { preferences } = useAuthPreferences();
  const retryText = retryLabel ?? (preferences.language === 'en' ? 'Try again' : 'إعادة المحاولة');
  return (
    <div className={`${styles.card} ${compact ? styles.compact : ''}`} role="alert">
      <AlertTriangle size={compact ? 40 : 64} strokeWidth={1.2} className={styles.icon} aria-hidden="true" />
      <h2 className={styles.title}>{title}</h2>
      {description ? <p className={styles.description}>{description}</p> : null}
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>{retryText}</Button>
      ) : null}
    </div>
  );
}

export default LoadErrorCard;
