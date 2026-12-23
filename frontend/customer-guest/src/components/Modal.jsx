import { useContext, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { CustomerPrivateVisibilityContext } from '../context/customerPrivateVisibilityContext.js';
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
 * @param {string} title — Arabic title
 * @param {'sm'|'md'|'lg'|'xl'} [size='md']
 * @param {ReactNode} children
 * @param {ReactNode} [footer] — custom footer
 * @param {boolean} [closeOnBackdrop=true]
 * @param {string} [surfaceClassName] — a themed surface's class, so its dark remap reaches the portal (#252)
 * @param {'light'|'dark'} [theme] — that surface's data-auth-theme
 * @param {string} [closeLabel='إغلاق']
 * @param {string} [descriptionId] — associated short message for a confirmation
 * @param {React.RefObject} [initialFocusRef] — preferred control for keyboard focus on open
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  size = 'md',
  children,
  footer,
  closeOnBackdrop = true,
  surfaceClassName,
  theme,
  closeLabel = 'إغلاق',
  initialFocusRef,
  descriptionId,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const coveredRef = useRef(false);
  const privateContentHidden = useContext(CustomerPrivateVisibilityContext);
  const modalActive = isOpen && !privateContentHidden;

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
    if (!modalActive) {
      document.body.style.overflow = '';
      if (isOpen) {
        coveredRef.current = true;
      } else if (!privateContentHidden) {
        coveredRef.current = false;
        previousFocusRef.current?.focus();
        previousFocusRef.current = null;
      }
      return undefined;
    }
    document.body.style.overflow = 'hidden';
    // A session check covered the open dialog: CustomerPrivatePage puts the focus back where it was.
    if (coveredRef.current) {
      coveredRef.current = false;
      return undefined;
    }
    previousFocusRef.current = document.activeElement;
    // Focus the dialog after render
    const timer = setTimeout(() => {
      (initialFocusRef?.current ?? dialogRef.current)?.focus();
    }, 10);
    return () => clearTimeout(timer);
  }, [isOpen, modalActive, privateContentHidden, initialFocusRef]);

  // Escape key
  useEffect(() => {
    if (!modalActive) return;
    const handleKeyDown = (e) => {
      // Escape belongs to the open select before it belongs to the dialog.
      if (e.target instanceof HTMLOptionElement) return;
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'Tab') trapFocus(e);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [modalActive, onClose]);

  // Cleanup overflow on unmount
  useEffect(() => {
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  if (!isOpen) return null;

  const content = (
    <div
      className={surfaceClassName ? `${styles.backdrop} ${surfaceClassName}` : styles.backdrop}
      data-auth-theme={theme}
      data-customer-private-modal
      hidden={privateContentHidden}
      inert={privateContentHidden}
      aria-hidden={privateContentHidden ? 'true' : undefined}
      onClick={closeOnBackdrop && !privateContentHidden ? () => onClose?.() : undefined}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        style={{ maxWidth: SIZE_MAP[size] || SIZE_MAP.md }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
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
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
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
