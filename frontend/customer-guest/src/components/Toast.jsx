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

function ToastItem({ id, message, type = 'info', sticky = false, action, dismissLabel, lang, onDismiss }) {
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

  const handleAction = () => {
    action.onClick();
    handleDismiss();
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
      {action ? (
        <button type="button" onClick={handleAction} className={styles.actionBtn}>
          {action.label}
        </button>
      ) : null}
      <button
        type="button"
        onClick={handleDismiss}
        className={styles.dismissBtn}
        aria-label={dismissLabel || 'إغلاق الإشعار'}
      >
        <X size={18} strokeWidth={2} aria-hidden="true" />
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
    // #252 (prototype): duration 0 keeps a toast until dismissed; action adds one button;
    // lang sets the toast's language and direction when it differs from the page (the chat's
    // English). Returns the id so the caller can take the toast away with dismissToast.
    // Round 4 (owner): one place for every toast, see Toast.module.css .container.
    ({ message, type = 'info', duration = 4000, action, dismissLabel, lang }) => {
      const id = `toast-${++counterRef.current}`;
      setToasts((prev) => {
        const updated = [...prev, { id, message, type, action, dismissLabel, lang, sticky: duration <= 0 }];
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
      action={t.action}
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
