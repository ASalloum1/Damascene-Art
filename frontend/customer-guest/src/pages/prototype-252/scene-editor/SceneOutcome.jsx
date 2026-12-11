// PROTOTYPE ONLY (#252): a failed generation in scene editor B and C. The service being
// unavailable, a usage limit and other errors each read differently.
import { CloudOff, Timer, TriangleAlert } from 'lucide-react';
import { errorTone } from './sceneParts.js';
import styles from './SceneOutcome.module.css';

const ICONS = { unavailable: CloudOff, limit: Timer, error: TriangleAlert };

export function SceneError({ message, code, extra, compact = false }) {
  const tone = errorTone(code);
  const Icon = ICONS[tone];
  const title = tone === 'unavailable' ? extra.unavailableTitle : tone === 'limit' ? extra.limitTitle : extra.errorTitle;
  return (
    <div className={`${styles.error} ${styles[tone]} ${compact ? styles.compact : ''}`} role="alert">
      <Icon size={20} aria-hidden="true" />
      <span>
        <strong>{title}</strong>
        {message}
      </span>
    </div>
  );
}

export function IdeaChips({ extra, onPick, disabled, className }) {
  return (
    <div className={`${styles.ideas} ${className ?? ''}`}>
      <span className={styles.ideasLabel}>{extra.ideasLabel}</span>
      {extra.ideas.map((idea) => (
        <button key={idea} type="button" className={styles.idea} onClick={() => onPick(idea)} disabled={disabled}>
          {idea}
        </button>
      ))}
    </div>
  );
}
