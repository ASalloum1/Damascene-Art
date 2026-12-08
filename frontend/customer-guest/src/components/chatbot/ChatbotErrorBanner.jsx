/**
 * ChatbotErrorBanner — slim banner shown above the message list when the
 * chatbot is offline or the upstream service is down.
 *
 * Props:
 *   variant: 'offline' | 'service_down'
 *   onDismiss?: () => void          — when provided, renders a close X
 *   copy?: chatbotCopy dictionary (Arabic by default)
 */

import { WifiOff, AlertTriangle, X } from 'lucide-react';
import { CHATBOT_COPY_AR } from './chatbotCopy.js';
import styles from './ChatbotErrorBanner.module.css';

const VARIANTS = {
  offline: { Icon: WifiOff, className: 'offline' },
  service_down: { Icon: AlertTriangle, className: 'serviceDown' },
};

export function ChatbotErrorBanner({ variant, onDismiss, copy = CHATBOT_COPY_AR }) {
  const config = VARIANTS[variant];
  if (!config) return null;
  const { Icon, className } = config;
  const text = copy.banners[variant];

  return (
    <div
      className={`${styles.banner} ${styles[className]}`}
      role="status"
      aria-live="polite"
    >
      <Icon size={16} strokeWidth={2} aria-hidden="true" className={styles.icon} />
      <span className={styles.text}>{text}</span>
      {onDismiss ? (
        <button
          type="button"
          className={styles.dismiss}
          onClick={onDismiss}
          aria-label={copy.dismiss}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

export default ChatbotErrorBanner;
