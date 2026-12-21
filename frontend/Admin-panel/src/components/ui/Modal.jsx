import { useContext, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import StaffDialogClose from '../../../../shared/StaffDialogClose.jsx';
import { AuthPreferencesContext } from '../../../../shared/authPreferencesContext.js';
import { useStaffDark } from '../../../../shared/useStaffDark.js';
import styles from './Modal.module.css';

const SIZE_MAP = {
  sm: '400px',
  // The owner set the unsaved-changes question to 448px so it and its actions stay on two rows.
  discard: '448px',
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
  suspended,
  preserveLayout = false,
  closeOnFocusExit = false,
  onClose,
  headerStart,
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
  backdropClassName,
  backdropTheme,
}) {
  // Every staff dialog follows the staff theme unless its caller names one (owner, 2026-12-20).
  // Read without throwing: a Modal may render outside the preferences provider.
  const staffTheme = useContext(AuthPreferencesContext)?.preferences.theme;
  const resolvedTheme = theme ?? staffTheme;
  const dark = useStaffDark(resolvedTheme);
  const titleId = useId();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const lastControl = useRef(null);

  function trapFocus(e) {
    if (!dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll(
      'button:enabled, [href], input:enabled, select:enabled, textarea:enabled, [tabindex]:not([tabindex="-1"])'
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!dialogRef.current.contains(document.activeElement) || document.activeElement === dialogRef.current) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    } else if (e.shiftKey) {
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
      lastControl.current = null;
      previousFocusRef.current?.focus();
    }
  }, [isOpen, initialFocus]);

  // Keep the form mounted behind a draft decision, with just one active focus trap.
  useEffect(() => {
    if (!isOpen || suspended) return;
    if (suspended === false) document.body.style.overflow = 'hidden';
    if (lastControl.current) {
      // Deleting a photo or the last phone can remove the opener.
      const control = lastControl.current;
      if (control.isConnected && !control.disabled) control.focus();
      else dialogRef.current?.focus();
    }
  }, [isOpen, suspended]);

  useEffect(() => {
    if (!isOpen || suspended || !closeOnFocusExit || !onClose) return;
    function handleFocus(event) {
      if (dialogRef.current && !dialogRef.current.contains(event.target)) onClose();
    }
    document.addEventListener('focusin', handleFocus);
    return () => document.removeEventListener('focusin', handleFocus);
  }, [isOpen, suspended, closeOnFocusExit, onClose]);

  // Escape key
  useEffect(() => {
    if (!isOpen || suspended) return;
    const handleKeyDown = (e) => {
      // Escape belongs to the open select before it belongs to the dialog.
      if (e.target instanceof HTMLOptionElement) return;
      if (e.key === 'Escape') {
        // The same key must not also dismiss a draft decision opened by onClose.
        if (suspended === false) e.preventDefault();
        onClose?.();
      }
      if (e.key === 'Tab') trapFocus(e);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, suspended, onClose]);

  // Cleanup overflow on unmount
  useEffect(() => {
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  if (!isOpen) return null;

  const content = (
    <div
      data-staff-modal={dark ? 'dark' : 'light'}
      data-theme={backdropTheme}
      className={[styles.backdrop, backdropClassName].filter(Boolean).join(' ')}
      hidden={suspended && !preserveLayout}
      inert={suspended && preserveLayout}
      data-suspended={suspended && preserveLayout ? '' : undefined}
      onFocusCapture={suspended === false ? (event) => { lastControl.current = event.target; } : undefined}
      data-auth-theme={resolvedTheme}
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
        data-theme={resolvedTheme}
        lang={lang}
        dir={dir}
        tabIndex={-1}
      >
        {/* Header */}
        <div className={styles.header} data-staff-dialog-header="">
          {headerStart}
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <StaffDialogClose label={closeLabel} onClose={onClose} />
        </div>

        {/* Body */}
        <div className={styles.body}>{children}</div>

        {/* Footer */}
        {footer ? <div className={styles.footer} data-staff-dialog-footer="">{footer}</div> : null}
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
