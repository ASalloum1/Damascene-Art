// PROTOTYPE ONLY (#252): notices both assistant variants show: the slow reply, the usage
// limit (429) and the unavailable service after three failures.
import { Timer } from 'lucide-react';
import { ChatbotErrorBanner } from '../../../components/chatbot/ChatbotErrorBanner.jsx';
import styles from './ChatParts.module.css';

export function ChatNotices({ screen }) {
  const { copy, extra, slow, limited, banner, isAwaitingResponse } = screen;
  return (
    <>
      {/* ADR 0025: the same banner as variant A, after 3 failed messages or when offline. */}
      {banner ? <ChatbotErrorBanner variant={banner} copy={copy} /> : null}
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
