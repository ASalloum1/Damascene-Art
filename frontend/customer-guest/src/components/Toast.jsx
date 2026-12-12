import { useState, useCallback, useEffect, useRef } from 'react';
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

function ToastItem({ id, message, type = 'info', duration, action, dismissLabel, lang, onDismiss }) {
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

  // The countdown bar runs as long as the toast stays (#243: the register toast stays 8 s).
  return (
    <div
      className={[
        styles.toast,
        styles[`type-${type}`],
        visible ? styles.visible : styles.hidden,
      ]
        .filter(Boolean)
        .join(' ')}
      role="alert"
      aria-live="polite"
      lang={lang}
      dir={lang ? (lang === 'ar' ? 'rtl' : 'ltr') : undefined}
      style={{ '--toast-duration': `${duration}ms` }}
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
    // From the #252 round 2 prototype (13cf6bad): action adds one button that also closes the
    // toast; dismissLabel names the close button; lang sets the toast's language and direction
    // when it differs from the page.
    ({ message, type = 'info', duration = 4000, action, dismissLabel, lang }) => {
      const id = `toast-${++counterRef.current}`;
      setToasts((prev) => {
        const updated = [...prev, { id, message, type, duration, action, dismissLabel, lang }];
        return updated.slice(-5); // max 5 visible
      });
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration);
      }
    },
    [dismiss]
  );

  const container =
    typeof document !== 'undefined' ? document.body : null;

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {container ? (
        createPortal(
          <div className={styles.container} aria-label="الإشعارات">
            {toasts.map((t) => (
              <ToastItem
                key={t.id}
                id={t.id}
                message={t.message}
                type={t.type}
                duration={t.duration}
                action={t.action}
                dismissLabel={t.dismissLabel}
                lang={t.lang}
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
