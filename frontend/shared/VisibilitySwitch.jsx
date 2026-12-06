// The approved #86 online-visibility switch (ProductsManagementIntegrationPrototype, commit 24c50983).
import { Power } from 'lucide-react';
import styles from './productCatalog.module.css';

export default function VisibilitySwitch({ label, name, checked, disabled = false, disabledText, iconOnly = false, english = false, busy = false, onChange }) {
  const titleText = disabled
    ? disabledText || (english ? 'Store hidden' : 'المتجر مخفي بالكامل')
    : checked
      ? (english ? 'Online visible' : 'ظاهر أونلاين')
      : (english ? 'Hidden online' : 'مخفي أونلاين');
  return (
    <button
      type="button"
      role="switch"
      aria-label={name}
      aria-checked={checked}
      aria-busy={busy || undefined}
      title={titleText}
      disabled={disabled || busy}
      className={`${styles.visibilitySwitch} ${iconOnly ? styles.iconOnly : ''}`}
      onClick={onChange}
    >
      {!iconOnly && <span><strong>{label}</strong></span>}
      <Power size={20} className={styles.powerIndicator} aria-hidden="true" />
    </button>
  );
}
