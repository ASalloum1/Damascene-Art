import { useId, useRef } from 'react';
import { useAuthPreferences } from '../authPreferencesContext.js';
import Modal from './Modal.jsx';
import Button from './Button.jsx';
import styles from './ConfirmModal.module.css';

/**
 * ConfirmModal — one question before an action: what will happen, and a button that names it.
 *
 * @param {string} title — e.g. "تأكيد الحذف"
 * @param {string} message
 * @param {boolean} [danger=true] — the confirm button is red
 * @param {boolean} [loading=false] — while it works the question cannot be closed
 * @param {boolean} [focusCancel=false] — the focus starts on the safe answer
 * @param {string} [size='sm'] — Modal size; 'discard' keeps the unsaved-changes question at the owner's 448px
 */
export default function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  danger = true,
  loading = false,
  focusCancel = false,
  closeLabel,
  theme,
  variant,
  children,
  closeOnBackdrop = true,
  size = 'sm',
  dialogProps,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const cancelRef = useRef(null);
  const messageId = useId();
  return (
    <Modal
      isOpen={isOpen}
      initialFocus={focusCancel ? cancelRef : undefined}
      describedBy={messageId}
      lang={preferences.language}
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={closeLabel ?? (english ? 'Close' : 'إغلاق')}
      closeOnBackdrop={closeOnBackdrop && !loading}
      theme={theme}
      variant={variant ?? (focusCancel ? 'staff-confirm' : undefined)}
      onClose={loading ? undefined : onClose}
      title={title}
      size={size}
      {...dialogProps}
      footer={
        <>
          <Button ref={cancelRef} variant="outline" onClick={onClose} disabled={loading}>{cancelLabel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} data-danger={danger || undefined} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p id={messageId} className={styles.message}>{message}</p>
      {children ? <div className={styles.more}>{children}</div> : null}
    </Modal>
  );
}
