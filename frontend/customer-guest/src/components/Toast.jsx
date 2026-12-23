import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { pageLanguage } from '../utils/customerApi.js';
import { ToastContext } from './toastContext.js';
import styles from './Toast.module.css';

// ── Single Toast Item ─────────────────────────────────────────────────────────
const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

function ToastItem({ id, message, type = 'info', duration, sticky = false, dismissLabel, lang, onDismiss }) {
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

  // The countdown bar runs as long as the toast stays (#243: the register toast stays 8 s).
  return (
    <div
      className={[
        styles.toast,
        styles[`type-${type}`],
        sticky ? styles.sticky : null,
        visible ? styles.visible : styles.hidden,
      ]
        .filter(Boolean)
        .join(' ')}
      role={type === 'error' || type === 'warning' ? 'alert' : 'status'}
      lang={lang}
      dir={lang ? (lang === 'ar' ? 'rtl' : 'ltr') : undefined}
      style={{ '--toast-duration': `${duration}ms` }}
    >
      <Icon size={18} strokeWidth={1.8} className={styles.toastIcon} />
      <span className={styles.toastMessage}>{message}</span>
      <button
        type="button"
        onClick={handleDismiss}
        className={styles.dismissBtn}
        aria-label={dismissLabel || (lang === 'en' ? 'Close' : 'إغلاق الإشعار')}
      >
        <X size={18} strokeWidth={1.5} aria-hidden="true" />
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
    // A toast only informs: it has no action button, only its close X (owner, 2026-12-13, ADR 0034).
    // dismissLabel names the close X; lang sets the toast's language and direction, the
    // page's unless the caller gives another (the chat's English). duration 0 keeps a toast until dismissed
    // (#252: the chat's failure and offline toasts). Returns the id, so the caller can take the
    // toast away with dismissToast. Round 4 (owner): one place for every toast, see
    // Toast.module.css .container.
    ({ message, type = 'info', duration = 4000, dismissLabel, lang = pageLanguage() }) => {
      const id = `toast-${++counterRef.current}`;
      setToasts((prev) => {
        const updated = [...prev, { id, message, type, duration, dismissLabel, lang, sticky: duration <= 0 }];
        return updated.slice(-5); // max 5 visible
      });
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration);
      }
      return id;
    },
    [dismiss]
  );

  const contextValue = useMemo(() => ({ showToast, dismissToast: dismiss }), [showToast, dismiss]);

  const renderToast = (t) => (
    <ToastItem
      key={t.id}
      id={t.id}
      message={t.message}
      type={t.type}
      duration={t.duration}
      sticky={t.sticky}
      dismissLabel={t.dismissLabel}
      lang={t.lang}
      onDismiss={dismiss}
    />
  );

  const container =
    typeof document !== 'undefined' ? document.body : null;

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      {/* Always on the page: a screen reader announces only what is added to a live region it already knows. */}
      {container ? (
        createPortal(
          <div className={styles.container} role="region" aria-live="polite" aria-label={(toasts.at(-1)?.lang ?? pageLanguage()) === 'en' ? 'Notifications' : 'الإشعارات'}>
            {toasts.map(renderToast)}
          </div>,
          container
        )
      ) : null}
    </ToastContext.Provider>
  );
}
