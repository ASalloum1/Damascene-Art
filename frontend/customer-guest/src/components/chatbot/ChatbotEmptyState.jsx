/**
 * ChatbotEmptyState — initial canvas shown when the conversation has no messages.
 * Greeting + three suggestion chips (in the visitor's language) that seed the first prompt.
 *
 * Props:
 *   onSuggestionClick: (text: string) => void
 *   copy?: chatbotCopy dictionary (Arabic by default)
 */

import { Sparkles } from 'lucide-react';
import { StoreName } from '../../../../shared/StoreBrand.jsx';
import { CHATBOT_COPY_AR } from './chatbotCopy.js';
import styles from './ChatbotEmptyState.module.css';

export function ChatbotEmptyState({ onSuggestionClick, copy = CHATBOT_COPY_AR }) {
  return (
    <div className={styles.wrap}>
      <div className={styles.medallion} aria-hidden="true">
        <Sparkles size={26} strokeWidth={1.6} />
      </div>

      <h3 className={styles.heading}>{copy.emptyGreeting} <StoreName /></h3>
      <p className={styles.body}>{copy.emptyBody}</p>

      <ul className={styles.chips} role="list">
        {copy.suggestions.map((text) => (
          <li key={text}>
            <button
              type="button"
              className={styles.chip}
              onClick={() => onSuggestionClick?.(text)}
            >
              <span className={styles.chipDot} aria-hidden="true" />
              <span className={styles.chipText}>{text}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default ChatbotEmptyState;
