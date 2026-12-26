import { useContext, useEffect, useRef } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import StaffDialogClose from '../StaffDialogClose.jsx';
import { AuthPreferencesContext } from '../authPreferencesContext.js';
import { SessionHeldContext } from '../sessionHeld.js';
import { UnsavedChangesContext } from '../unsavedChanges.js';
import { useStaffDark } from '../useStaffDark.js';
import styles from './Modal.module.css';

const SIZE_MAP = {
  sm: '400px',
  // The owner set the unsaved-changes question to 448px so it and its actions stay on two rows.
  discard: '448px',
  md: '560px',
  lg: '720px',
  xl: '900px',
  // Two columns side by side, such as a product's photos and its fields.
  wide: '1080px',
  sheet: '600px',
};

/**
 * Modal — a staff dialog. The library (Base UI) keeps the keyboard inside, stops the page behind it and gives the
 * focus back; this file holds what is ours: the title row, the sizes and the pause under a question.
 *
 * @param {boolean} isOpen
 * @param {boolean} [suspended] — hide the dialog and pause its keys under one the caller opens above it.
 *   Under the unsaved-changes question and the session check every dialog does this by itself.
 * @param {function} onClose — without it the dialog cannot be closed, for example while it saves
 * @param {React.ReactNode} title
 * @param {React.ReactNode} [subtitle] — one line under the title
 * @param {string} [lang] — language of the content; inherits the document's when omitted
 * @param {'ltr'|'rtl'} [dir] — direction of the content; inherits the document's when omitted
 * @param {'sm'|'discard'|'md'|'lg'|'xl'|'wide'} [size='md']
 * @param {ReactNode} [headerEnd] — beside the close button, such as the steps to the next record
 * @param {ReactNode} [footer] — the buttons
 * @param {'sheet'} [variant] — a record beside its list: it stands at the page's end, as high as the window
 * @param {function} [finalFocus] — gives the element that takes the focus on closing; by default the one that had it
 * @param {boolean} [closeOnBackdrop=true]
 * @param {string} [testId]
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
  headerEnd,
  footer,
  closeOnBackdrop = true,
  variant,
  initialFocus,
  finalFocus,
  describedBy,
  container,
  backdropClassName,
  backdropTheme,
  testId,
}) {
  // Every staff dialog follows the staff theme unless its caller names one (owner, 2026-12-20).
  // Read without throwing: a Modal may render outside the preferences provider.
  const staffTheme = useContext(AuthPreferencesContext)?.preferences.theme;
  const resolvedTheme = theme ?? staffTheme;
  const dark = useStaffDark(resolvedTheme);
  const discardQuestionOpen = Boolean(useContext(UnsavedChangesContext)?.confirming);
  const paused = useContext(SessionHeldContext) || Boolean(suspended) || discardQuestionOpen;
  const popup = useRef(null);
  const lastControl = useRef(null);
  useEffect(() => { if (!isOpen) lastControl.current = null; }, [isOpen]);

  if (!isOpen) return null;

  // After a question the control that opened it gets the focus back; deleting a photo or the last phone can remove it.
  function firstFocus() {
    const control = lastControl.current;
    if (control) return control.isConnected && !control.disabled ? control : popup.current;
    return initialFocus?.current ?? popup.current;
  }

  function answer(open, details) {
    if (open) return;
    // Escape belongs to the open select before it belongs to the dialog.
    if (details.reason === 'escape-key' && details.event.target instanceof HTMLOptionElement) return;
    // The same key must not also dismiss the question that onClose opens, or a <dialog> below.
    if (details.reason === 'escape-key') details.event.preventDefault();
    onClose?.();
  }

  return (
    <Dialog.Root open={!paused} onOpenChange={answer} disablePointerDismissal={!closeOnBackdrop}>
      {/* While a question stands above it the form stays mounted and hidden, with everything that was typed. */}
      <Dialog.Portal keepMounted container={container}>
        <Dialog.Viewport
          data-staff-modal={dark ? 'dark' : 'light'}
          data-auth-theme={resolvedTheme}
          data-theme={backdropTheme}
          className={[styles.backdrop, backdropClassName].filter(Boolean).join(' ')}
        >
          <Dialog.Popup
            ref={popup}
            className={styles.dialog}
            style={{ maxInlineSize: SIZE_MAP[variant] || SIZE_MAP[size] || SIZE_MAP.md }}
            data-variant={variant}
            data-theme={resolvedTheme}
            data-testid={testId}
            aria-modal="true"
            {...(describedBy ? { 'aria-describedby': describedBy } : null)}
            lang={lang}
            dir={dir}
            initialFocus={firstFocus}
            finalFocus={finalFocus}
            onFocusCapture={(event) => { lastControl.current = event.target; }}
          >
            <div className={styles.header} data-staff-dialog-header="">
              <div className={styles.heading}>
                <Dialog.Title className={styles.title}>{title}</Dialog.Title>
                {subtitle ? <Dialog.Description className={styles.subtitle}>{subtitle}</Dialog.Description> : null}
              </div>
              {headerEnd}
              <StaffDialogClose label={closeLabel} onClose={onClose} disabled={!onClose} />
            </div>
            <div className={styles.body}>{children}</div>
            {footer ? <div className={styles.footer} data-staff-dialog-footer="">{footer}</div> : null}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
