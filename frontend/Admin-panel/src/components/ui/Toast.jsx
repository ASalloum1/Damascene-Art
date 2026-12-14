import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { documentToastLocale } from '../../../../shared/toastLocale.mjs';
import styles from './Toast.module.css';

// ── Context ──────────────────────────────────────────────────────────────────
const ToastContext = createContext(null);

// ── Hook ─────────────────────────────────────────────────────────────────────
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

// ── Single Toast Item ─────────────────────────────────────────────────────────
const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

function ToastItem({ id, message, type = 'info', locale, duration, onDismiss }) {
  const Icon = ICONS[type] || Info;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Trigger enter animation on mount
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    setTimeout(() => onDismiss(id), 300);
  };

  return (
    <div
      className={[
        styles.toast,
        styles[`type-${type}`],
        visible ? styles.visible : styles.hidden,
      ]
        .filter(Boolean)
        .join(' ')}
      // The progress bar runs for as long as the toast shows (an inline style: the value is per toast).
      style={{ '--toast-duration': `${duration}ms` }}
      role="alert"
      aria-live="polite"
      lang={locale.lang}
      dir={locale.dir}
    >
      <Icon size={18} strokeWidth={1.8} className={styles.toastIcon} />
      <span className={styles.toastMessage}>{message}</span>
      <button
        type="button"
        onClick={handleDismiss}
        className={styles.dismissBtn}
        aria-label={locale.dismissLabel}
      >
        <X size={14} strokeWidth={1.8} />
      </button>
    </div>
  );
}

// ── Provider ──────────────────────────────────────────────────────────────────
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const counterRef = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ message, type = 'info', duration = 4000 }) => {
      const id = `toast-${++counterRef.current}`;
      setToasts((prev) => {
        // The toast keeps the language of the page that raised it (#131 owner review).
        const updated = [...prev, { id, message, type, duration, locale: documentToastLocale() }];
        // Keep persistent notices until dismissed, even during a burst of notifications.
        if (updated.length > 5) {
          const oldestTimed = updated.findIndex((toast) => toast.duration > 0);
          updated.splice(Math.max(0, oldestTimed), 1);
        }
        return updated;
      });
      if (duration === 0) return () => dismiss(id);
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration);
      }
    },
    [dismiss]
  );

  const container =
    typeof document !== 'undefined' ? document.body : null;
  // The stack sits at the inline end of the newest toast's language.
  const containerLocale = toasts.at(-1)?.locale ?? documentToastLocale();

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {container ? (
        createPortal(
          <div className={styles.container} role="region" aria-label={containerLocale.regionLabel} lang={containerLocale.lang} dir={containerLocale.dir}>
            {toasts.map((t) => (
              <ToastItem
                key={t.id}
                id={t.id}
                message={t.message}
                type={t.type}
                locale={t.locale}
                duration={t.duration}
                onDismiss={dismiss}
              />
            ))}
          </div>,
          container
        )
      ) : null}
    </ToastContext.Provider>
  );
}
