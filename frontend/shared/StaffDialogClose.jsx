import { X } from 'lucide-react';

export default function StaffDialogClose({ label, onClose, disabled }) {
  return (
    <button type="button" data-staff-dialog-close="" aria-label={label} onClick={onClose} disabled={disabled}>
      <X size={18} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
