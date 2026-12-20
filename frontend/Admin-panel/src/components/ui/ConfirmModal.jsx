import { useId, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import '../../../../shared/staffConfirmation.css';
import Modal from './Modal.jsx';
import Button from './Button.jsx';
import styles from './ConfirmModal.module.css';

/**
 * ConfirmModal — staff action confirmation dialog
 *
 * @param {boolean} isOpen
 * @param {function} onClose
 * @param {function} onConfirm
 * @param {string} title — e.g. "تأكيد الحذف"
 * @param {string} message — e.g. "هل أنت متأكد؟ لا يمكن التراجع عن هذا الإجراء."
 * @param {string} [confirmLabel='تأكيد']
 * @param {string} [cancelLabel='إلغاء']
 * @param {boolean} [danger=true] — confirm button is red
 * @param {boolean} [loading=false]
 * @param {import('react').ComponentType} [icon=AlertTriangle] — lucide icon in the tinted circle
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
  closeOnFocusExit = false,
  closeLabel,
  theme,
  variant,
  children,
  closeOnBackdrop = true,
  icon = AlertTriangle,
  size = 'sm',
  dialogProps,
}) {
  const Icon = icon;
  const { preferences } = useAuthPreferences();
  const cancelRef = useRef(null);
  const messageId = useId();
  return (
    <Modal
      isOpen={isOpen}
      initialFocus={focusCancel ? cancelRef : undefined}
      closeOnFocusExit={closeOnFocusExit}
      describedBy={messageId}
      lang={preferences.language}
      dir={preferences.language === 'en' ? 'ltr' : 'rtl'}
      closeLabel={closeLabel ?? (preferences.language === 'en' ? 'Close' : 'إغلاق')}
      closeOnBackdrop={closeOnBackdrop && !loading}
      theme={theme}
      variant={variant ?? (focusCancel ? 'staff-confirm' : undefined)}
      onClose={loading ? undefined : onClose}
      title={title}
      size={size}
      {...dialogProps}
      footer={
        <>
          <Button ref={cancelRef} variant="ghost" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            data-danger={danger || undefined}
            onClick={onConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className={styles.content}>
        <div className={[styles.iconWrapper, danger ? styles.iconDanger : styles.iconWarning].join(' ')}>
          <Icon size={28} strokeWidth={1.8} aria-hidden="true" />
        </div>
        <p id={messageId} className={size === 'discard' ? `${styles.message} ${styles.messageFullWidth}` : styles.message}>{message}</p>
        {children}
      </div>
    </Modal>
  );
}
