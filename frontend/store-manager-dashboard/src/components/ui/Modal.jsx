import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import styles from './Modal.module.css';

const SIZE_MAP = {
  sm: '400px',
  md: '560px',
  lg: '720px',
  xl: '900px',
};

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal — generic modal dialog with portal, backdrop, focus trap
 *
 * @param {boolean} isOpen
 * @param {function} onClose
 * @param {string} title — dialog title
 * @param {'sm'|'md'|'lg'|'xl'} [size='md']
 * @param {ReactNode} children
 * @param {ReactNode} [footer] — custom footer
 * @param {boolean} [closeOnBackdrop=true]
 * @param {string} [closeLabel] — accessible label for the close button
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  size = 'md',
  children,
  footer,
  closeOnBackdrop = true,
  closeLabel,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);

  const resolvedCloseLabel =
    closeLabel ||
    (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'Close' : 'إغلاق');

  function trapFocus(e) {
    if (!dialogRef.current) return;
    const focusable = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
      (el) => !el.closest('[hidden]')
    );
    if (focusable.length === 0) {
      e.preventDefault();
      dialogRef.current.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const insideDialog = dialogRef.current.contains(active);

    if (e.shiftKey) {
      if (active === first || active === dialogRef.current || !insideDialog) {
        e.preventDefault();
        last?.focus();
      }
    } else {
      if (active === last || !insideDialog) {
        e.preventDefault();
        first?.focus();
      }
    }
  }

  // Focus trap and scroll lock
  useEffect(() => {
    if (isOpen) {
      previousFocusRef.current = document.activeElement;
      document.body.style.overflow = 'hidden';
      // Focus the dialog after render
      const timer = setTimeout(() => {
        dialogRef.current?.focus();
      }, 10);
      return () => clearTimeout(timer);
    } else {
      document.body.style.overflow = '';
      previousFocusRef.current?.focus();
    }
  }, [isOpen]);

  // Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'Tab') trapFocus(e);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Cleanup overflow on unmount
  useEffect(() => {
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  if (!isOpen) return null;

  const content = (
    <div
      className={styles.backdrop}
      onClick={closeOnBackdrop ? () => onClose?.() : undefined}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        style={{ maxWidth: SIZE_MAP[size] || SIZE_MAP.md }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        {/* Header */}
        <div className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className={styles.closeBtn}
            aria-label={resolvedCloseLabel}
          >
            <X size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className={styles.body}>{children}</div>

        {/* Footer */}
        {footer ? <div className={styles.footer}>{footer}</div> : null}
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
