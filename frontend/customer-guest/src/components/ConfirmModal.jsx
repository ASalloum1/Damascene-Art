import { useId } from 'react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import '../pages/customerAccount/accountSurface.css';
import { AlertTriangle } from 'lucide-react';
import Modal from './Modal.jsx';
import Button from './Button.jsx';
import styles from './ConfirmModal.module.css';

/**
 * ConfirmModal — destructive action confirmation dialog
 *
 * @param {boolean} isOpen
 * @param {function} onClose
 * @param {function} onConfirm
 * @param {string} title — e.g. "تأكيد الحذف"
 * @param {React.ReactNode} message — e.g. "هل أنت متأكد؟ لا يمكن التراجع عن هذا الإجراء."
 * @param {string} [confirmLabel='تأكيد']
 * @param {string} [cancelLabel='إلغاء']
 * @param {string} [closeLabel]
 * @param {React.RefObject} [cancelRef] — focus the safe action on open when supplied
 * @param {boolean} [danger=true] — confirm button is red
 * @param {boolean} [loading=false]
 * @param {import('react').ComponentType} [icon=AlertTriangle] — lucide icon in the tinted circle
 */
export default function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  closeLabel,
  cancelRef,
  danger = true,
  loading = false,
  icon = AlertTriangle,
}) {
  const Icon = icon;
  const { preferences } = useAuthPreferences();
  const messageId = useId();
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      closeLabel={closeLabel}
      descriptionId={messageId}
      initialFocusRef={cancelRef}
      surfaceClassName={`account-surface ${styles.surface}`}
      theme={preferences.theme}
      footer={
        <>
          <Button ref={cancelRef} className={styles.cancel} variant="ghost" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            className={danger ? styles.danger : undefined}
            variant={danger ? 'danger' : 'primary'}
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
        <p id={messageId} className={styles.message} dir="auto">{message}</p>
      </div>
    </Modal>
  );
}
