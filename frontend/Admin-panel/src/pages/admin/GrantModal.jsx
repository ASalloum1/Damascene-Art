// Owner-approved placement A (2026-12-05): set one product's online grant from its inventory row.
import { useState } from 'react';
import { Package, Save } from 'lucide-react';
import { productCode } from '../../../../shared/productCode.mjs';
import { grantProblem, grantProblemText } from '../../../../shared/warehouseGrant.mjs';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import GrantStepper from './GrantStepper.jsx';
import stepperStyles from './GrantStepper.module.css';
import { useToast } from '../../components/ui/Toast.jsx';
import { describeApiError, updateWarehouseAllowance } from '../../api/adminApi.js';
import { toLatinNum } from '../../utils/formatters.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from '../../../../store-manager-dashboard/src/pages/InventoryPage.module.css';

/** @param allowance row of GET /admin/warehouse-allowances; the parent keys this by product id */
export default function GrantModal({ allowance, english, onClose, onSaved }) {
  const { showToast } = useToast();
  const [value, setValue] = useState(String(allowance.granted_quantity));
  const [serverRejected, setServerRejected] = useState(false);
  const [saving, setSaving] = useState(false);
  const problem = grantProblem(value, allowance) ?? (serverRejected ? 'server' : null);
  const image = resolveImageUrl(allowance.image);
  const label = english
    ? { title: 'Online store grant', stock: 'Warehouse stock', current: 'Current grant', remaining: 'Remaining of grant', quantity: 'Granted quantity', hint: 'From 0 up to warehouse stock. No physical stock moves.', close: 'Close', save: 'Save grant' }
    : { title: 'منحة المتجر الإلكتروني', stock: 'رصيد المستودع', current: 'المنحة الحالية', remaining: 'المتبقي من المنحة', quantity: 'الكمية الممنوحة', hint: 'من 0 حتى رصيد المستودع. لا ينقل مخزوناً فعلياً.', close: 'إغلاق', save: 'حفظ المنحة' };

  async function save(event) {
    event.preventDefault();
    if (saving || grantProblem(value, allowance)) return;
    setSaving(true);
    setServerRejected(false);
    try {
      await updateWarehouseAllowance(allowance.id, Number(value));
      showToast({ message: english ? `Grant updated for ${allowance.name}` : `تم تحديث منحة ${allowance.name}`, type: 'success' });
      onSaved();
    } catch (error) {
      console.error(`GrantModal.save: failed for product ${allowance.id}`, { status: error?.status, message: error?.message });
      if (error?.status === 422) {
        setServerRejected(true);
        onSaved({ keepOpen: true });
      } else {
        showToast({ message: english ? 'Unable to save the grant.' : describeApiError(error, 'تعذّر حفظ المنحة'), type: 'error' });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={label.title}
      size="lg"
      variant="approved-restock"
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={label.close}
      closeOnBackdrop={!saving}
      footer={(
        <div className={styles.modalFooter}>
          <span className={styles.modalFooterHint}>{label.hint}</span>
          <div className={styles.modalFooterActions}>
            <Button variant="ghost" disabled={saving} onClick={onClose}>{label.close}</Button>
            <Button type="submit" form="grant-form" icon={Save} loading={saving} disabled={Boolean(grantProblem(value, allowance))}>{label.save}</Button>
          </div>
        </div>
      )}
    >
      <form id="grant-form" noValidate onSubmit={save} className={styles.modalForm} data-approved-theme="" data-approved-type-scale="">
        <article className={styles.modalItemRow}>
          <div className={styles.productCell}>
            {image
              ? <img className={styles.image} src={image} alt="" />
              : <span className={styles.imagePlaceholder} aria-hidden="true"><Package size={22} /></span>}
            <div>
              <strong>{allowance.name}</strong>
              <div className={styles.modalProductMeta}>
                <small dir="ltr">{productCode(allowance.id)}</small>
                <small>{label.stock}: {toLatinNum(allowance.warehouse_quantity)}</small>
                <small>{label.current}: {toLatinNum(allowance.granted_quantity)}</small>
                <small>{label.remaining}: {toLatinNum(allowance.remaining_quantity)}</small>
              </div>
            </div>
          </div>
          <div className={styles.modalItemControls}>
            <span className={styles.modalQtyLabel}>
              {label.quantity}
              <GrantStepper
                product={allowance}
                english={english}
                label={label.quantity}
                value={value}
                invalid={Boolean(problem)}
                describedBy={problem ? 'grant-problem' : undefined}
                onChange={(next) => { setValue(next); setServerRejected(false); }}
              />
            </span>
          </div>
          {problem ? <p id="grant-problem" className={stepperStyles.rowProblem} role="alert">{grantProblemText(problem, allowance, english)}</p> : null}
        </article>
      </form>
    </Modal>
  );
}
