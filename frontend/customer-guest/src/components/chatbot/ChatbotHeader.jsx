/**
 * ChatbotHeader — the top bar of the chatbot drawer.
 * Navy field with a hairline gold inlay underline. No decorative icons in the title,
 * just two icon buttons on the trailing edge: clear-conversation and close.
 *
 * Props:
 *   onClose: () => void          — close the drawer
 *   onClearChat: () => void      — wipe the current conversation
 *   hasMessages: boolean         — when false, the clear button is disabled
 *   showAvailability: boolean    — false while an offline or service-down banner shows
 */

import { RotateCcw, X } from 'lucide-react';
import { CHATBOT_COPY_AR } from './chatbotCopy.js';
import styles from './ChatbotHeader.module.css';

export function ChatbotHeader({ onClose, onClearChat, hasMessages, showAvailability = true, copy = CHATBOT_COPY_AR }) {
  return (
    <header className={styles.header}>
      <div className={styles.titleBlock}>
        <h2 className={styles.title}>{copy.title}</h2>
        {showAvailability ? <p className={styles.subtitle}>{copy.subtitle}</p> : null}
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={onClearChat}
          disabled={!hasMessages}
          aria-label={copy.clear}
          title={copy.clear}
        >
          <RotateCcw size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={styles.iconBtn}
          onClick={onClose}
          aria-label={copy.close}
          title={copy.close}
        >
          <X size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}

export default ChatbotHeader;
