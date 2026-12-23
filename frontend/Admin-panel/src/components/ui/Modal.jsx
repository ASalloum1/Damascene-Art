import { useContext, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import StaffDialogClose from '../../../../shared/StaffDialogClose.jsx';
import { AuthPreferencesContext } from '../../../../shared/authPreferencesContext.js';
import { UnsavedChangesContext } from '../../../../shared/unsavedChanges.js';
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
 * @param {boolean} [suspended] — hide the dialog and pause its keys under one the caller opens above it.
 *   Under the unsaved-changes question every dialog does this by itself.
 * @param {function} onClose
 * @param {React.ReactNode} title — Dialog heading
 * @param {React.ReactNode} [subtitle] — one line under the heading
 * @param {string} [lang] — language of the dialog content; inherits the document language when omitted
 * @param {'ltr'|'rtl'} [dir] — direction of the dialog content; inherits the document direction when omitted
 * @param {'sm'|'md'|'lg'|'xl'} [size='md']
 * @param {ReactNode} children
 * @param {ReactNode} [footer] — custom footer
 * @param {boolean} [closeOnBackdrop=true]
 * @param {Element} [container=document.body] — where the dialog is drawn
 */
export default function Modal({
  isOpen,
  suspended,
  onClose,
  title,
  subtitle,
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
  container,
  backdropClassName,
  backdropTheme,
}) {
  // Every staff dialog follows the staff theme unless its caller names one (owner, 2026-12-20).
  // Read without throwing: a Modal may render outside the preferences provider.
  const staffTheme = useContext(AuthPreferencesContext)?.preferences.theme;
  const resolvedTheme = theme ?? staffTheme;
  const dark = useStaffDark(resolvedTheme);
  const discardQuestionOpen = Boolean(useContext(UnsavedChangesContext)?.confirming);
  const paused = Boolean(suspended) || discardQuestionOpen;
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef(null);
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
    if (!isOpen) {
      lastControl.current = null;
      return;
    }
    const opener = document.activeElement;
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let timer;
    if (initialFocus) (initialFocus.current ?? dialog)?.focus();
    else timer = setTimeout(() => dialog?.focus(), 10);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      // Preserve focus if it already moved to another dialog or outside control.
      if (opener?.isConnected && (document.activeElement === document.body || dialog?.contains(document.activeElement))) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [isOpen, initialFocus]);

  // Keep the form mounted behind a draft decision, with just one active focus trap.
  useEffect(() => {
    if (!isOpen || paused) return;
    document.body.style.overflow = 'hidden';
    if (lastControl.current) {
      // Deleting a photo or the last phone can remove the opener.
      const control = lastControl.current;
      if (control.isConnected && !control.disabled) control.focus();
      else dialogRef.current?.focus();
    }
  }, [isOpen, paused]);

  // Escape key
  useEffect(() => {
    if (!isOpen || paused) return;
    const handleKeyDown = (e) => {
      // Escape belongs to the open select before it belongs to the dialog.
      if (e.target instanceof HTMLOptionElement) return;
      if (e.key === 'Escape') {
        // The same key must not also dismiss the question that onClose opens, or a <dialog> below.
        e.preventDefault();
        onClose?.();
      }
      if (e.key === 'Tab') trapFocus(e);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, paused, onClose]);

  if (!isOpen) return null;

  const content = (
    <div
      data-staff-modal={dark ? 'dark' : 'light'}
      data-theme={backdropTheme}
      className={[styles.backdrop, backdropClassName].filter(Boolean).join(' ')}
      hidden={paused}
      onFocusCapture={(event) => { lastControl.current = event.target; }}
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
        aria-describedby={describedBy ?? (subtitle ? subtitleId : undefined)}
        data-theme={resolvedTheme}
        lang={lang}
        dir={dir}
        tabIndex={-1}
      >
        {/* Header */}
        <div className={styles.header} data-staff-dialog-header="">
          {subtitle ? (
            <div>
              <h2 id={titleId} className={styles.title}>{title}</h2>
              <p id={subtitleId} className={styles.subtitle}>{subtitle}</p>
            </div>
          ) : <h2 id={titleId} className={styles.title}>{title}</h2>}
          <StaffDialogClose label={closeLabel} onClose={onClose} disabled={!onClose} />
        </div>

        {/* Body */}
        <div className={styles.body}>{children}</div>

        {/* Footer */}
        {footer ? <div className={styles.footer} data-staff-dialog-footer="">{footer}</div> : null}
      </div>
    </div>
  );

  return createPortal(content, container ?? document.body);
}
