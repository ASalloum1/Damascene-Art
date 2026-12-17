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

/**
 * Modal — generic modal dialog with portal, backdrop, focus trap
 *
 * @param {boolean} isOpen
 * @param {function} onClose
 * @param {React.ReactNode} title — Dialog heading
 * @param {string} [lang] — language of the dialog content; inherits the document language when omitted
 * @param {'ltr'|'rtl'} [dir] — direction of the dialog content; inherits the document direction when omitted
 * @param {'sm'|'md'|'lg'|'xl'} [size='md']
 * @param {ReactNode} children
 * @param {ReactNode} [footer] — custom footer
 * @param {boolean} [closeOnBackdrop=true]
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  closeLabel = 'إغلاق',
  theme,
  lang,
  dir,
  size = 'md',
  children,
  footer,
  closeOnBackdrop = true,
  variant,
  initialFocus,
  describedBy,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);

  function trapFocus(e) {
    if (!dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      }
    } else {
      if (document.activeElement === last) {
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
      if (initialFocus) {
        (initialFocus.current ?? dialogRef.current)?.focus();
        // A conditional confirmation unmounts without an isOpen=false render.
        return () => previousFocusRef.current?.focus();
      }
      // Focus the dialog after render
      const timer = setTimeout(() => {
        dialogRef.current?.focus();
      }, 10);
      return () => clearTimeout(timer);
    } else {
      document.body.style.overflow = '';
      previousFocusRef.current?.focus();
    }
  }, [isOpen, initialFocus]);

  // Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      // Escape belongs to the open select before it belongs to the dialog.
      if (e.target instanceof HTMLOptionElement) return;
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
        data-variant={variant}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        data-theme={theme}
        lang={lang}
        dir={dir}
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
            aria-label={closeLabel}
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
