import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { ToastContext } from './toastContext.js';
import styles from './Toast.module.css';

// ── Single Toast Item ─────────────────────────────────────────────────────────
const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

function ToastItem({ id, message, type = 'info', sticky = false, dismissLabel, lang, onDismiss }) {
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
        sticky ? styles.sticky : null,
        visible ? styles.visible : styles.hidden,
      ]
        .filter(Boolean)
        .join(' ')}
      role="alert"
      aria-live="polite"
      lang={lang}
      dir={lang ? (lang === 'ar' ? 'rtl' : 'ltr') : undefined}
    >
      <Icon size={18} strokeWidth={1.8} className={styles.toastIcon} />
      <span className={styles.toastMessage}>{message}</span>
      <button
        type="button"
        onClick={handleDismiss}
        className={styles.dismissBtn}
        aria-label={dismissLabel || 'إغلاق الإشعار'}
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
    // #252 (prototype): duration 0 keeps a toast until dismissed; lang sets the toast's
    // language and direction when it differs from the page (the chat's English). Returns the
    // id so the caller can take the toast away with dismissToast. Round 4 (owner): one place
    // for every toast, see Toast.module.css .container. Round 6 (owner, 2026-12-13): a toast
    // only informs, so it has no action button, only its close X.
    ({ message, type = 'info', duration = 4000, dismissLabel, lang }) => {
      const id = `toast-${++counterRef.current}`;
      setToasts((prev) => {
        const updated = [...prev, { id, message, type, dismissLabel, lang, sticky: duration <= 0 }];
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

  // PROTOTYPE ONLY (#252): lets the capture scripts show a toast from outside the app.
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    window.__prototypeToast = showToast;
    return () => {
      delete window.__prototypeToast;
    };
  }, [showToast]);

  const renderToast = (t) => (
    <ToastItem
      key={t.id}
      id={t.id}
      message={t.message}
      type={t.type}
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
      {container ? (
        createPortal(
          <div className={styles.container} aria-label="الإشعارات">
            {toasts.map(renderToast)}
          </div>,
          container
        )
      ) : null}
    </ToastContext.Provider>
  );
}
