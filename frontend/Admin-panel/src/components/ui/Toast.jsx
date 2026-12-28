import { createContext, useContext, useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { isolateMoney } from '../../../../shared/inlineValue.jsx';
import { documentToastLocale } from '../../../../shared/toastLocale.mjs';
import { keepToastsAboveModalDialogs } from '../../../../shared/toastTopLayer.mjs';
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
      <span className={styles.toastMessage}>{isolateMoney(message)}</span>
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

  // The region lives in a node of its own that moves above an open modal dialog (toastTopLayer.mjs).
  const [host] = useState(() => {
    if (typeof document === 'undefined') return null;
    const node = document.createElement('div');
    node.className = styles.host;
    return node;
  });
  const regionRef = useRef(null);
  const layerRef = useRef(null);
  useLayoutEffect(() => {
    if (!host) return undefined;
    const layer = keepToastsAboveModalDialogs(host, regionRef.current);
    layerRef.current = layer;
    return () => {
      layerRef.current = null;
      layer.dispose();
    };
  }, [host]);
  // Before paint, so a toast raised over a dialog never shows a frame behind its backdrop.
  const newestToast = toasts.at(-1)?.id;
  useLayoutEffect(() => {
    layerRef.current?.update(toasts.length > 0, true);
  }, [toasts.length, newestToast]);
  // The stack sits at the inline end of the newest toast's language.
  const containerLocale = toasts.at(-1)?.locale ?? documentToastLocale();

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {host ? (
        createPortal(
          <div ref={regionRef} className={styles.container} role="region" aria-label={containerLocale.regionLabel} lang={containerLocale.lang} dir={containerLocale.dir}>
            {/* An open dialog hides everything from screen readers that holds no live region at that moment; this keeps the
                place of the coming toasts readable. Every toast is a live region of its own. */}
            <span aria-live="polite" hidden />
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
          host
        )
      ) : null}
    </ToastContext.Provider>
  );
}
