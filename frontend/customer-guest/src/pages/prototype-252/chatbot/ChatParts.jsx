// PROTOTYPE ONLY (#252): notices both assistant variants show: the slow reply, the usage
// limit (429) and the unavailable service after three failures.
import { CloudOff, Timer, WifiOff } from 'lucide-react';
import styles from './ChatParts.module.css';

export function ChatNotices({ screen }) {
  const { copy, extra, slow, limited, banner, isAwaitingResponse } = screen;
  return (
    <>
      {banner === 'service_down' ? (
        <div className={`${styles.notice} ${styles.down}`} role="alert">
          <CloudOff size={18} aria-hidden="true" />
          <span>
            <strong>{extra.downTitle}</strong>
            {extra.downBody}
          </span>
        </div>
      ) : null}
      {banner === 'offline' ? (
        <div className={`${styles.notice} ${styles.down}`} role="status">
          <WifiOff size={18} aria-hidden="true" />
          <span>{copy.banners.offline}</span>
        </div>
      ) : null}
      {limited && !isAwaitingResponse ? (
        <div className={styles.notice} role="status">
          <Timer size={18} aria-hidden="true" />
          <span>
            <strong>{extra.limitTitle}</strong>
            {extra.limitBody}
          </span>
        </div>
      ) : null}
      {slow ? (
        <div className={styles.notice} role="status">
          <Timer size={18} aria-hidden="true" />
          <span>{extra.slow}</span>
        </div>
      ) : null}
    </>
  );
}
