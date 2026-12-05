// Owner-approved placement A (2026-12-05): set one product's online grant from its inventory row.
import { useState } from 'react';
import { Save } from 'lucide-react';
import { grantProblem, grantProblemText } from '../../../../shared/warehouseGrant.mjs';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import GrantRow from './GrantRow.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { describeApiError, updateWarehouseAllowance } from '../../api/adminApi.js';
import { toLatinNum } from '../../utils/formatters.js';
import styles from '../../../../store-manager-dashboard/src/pages/InventoryPage.module.css';

/** @param allowance row of GET /admin/warehouse-allowances; the parent keys this by product id */
export default function GrantModal({ allowance, english, onClose, onSaved }) {
  const { showToast } = useToast();
  const [value, setValue] = useState(String(allowance.granted_quantity));
  const [serverRejected, setServerRejected] = useState(false);
  const [saving, setSaving] = useState(false);
  // An untouched grant can exceed stock after online sales used part of it; only a requested change is judged.
  const unchanged = value === String(allowance.granted_quantity);
  const problem = (unchanged ? null : grantProblem(value, allowance)) ?? (serverRejected ? 'server' : null);
  const label = english
    ? { title: 'Online store grant', stock: 'Warehouse stock', current: 'Current grant', remaining: 'Remaining of grant', hint: 'From 0 up to warehouse stock. No physical stock moves.', close: 'Close', save: 'Save grant' }
    : { title: 'منحة المتجر الإلكتروني', stock: 'رصيد المستودع', current: 'المنحة الحالية', remaining: 'المتبقي من المنحة', hint: 'من 0 حتى رصيد المستودع. لا ينقل مخزوناً فعلياً.', close: 'إغلاق', save: 'حفظ المنحة' };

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
        <GrantRow
          product={allowance}
          english={english}
          caption
          meta={(
            <>
              <small>{label.stock}: {toLatinNum(allowance.warehouse_quantity)}</small>
              <small>{label.current}: {toLatinNum(allowance.granted_quantity)}</small>
              <small>{label.remaining}: {toLatinNum(allowance.remaining_quantity)}</small>
            </>
          )}
          value={value}
          error={problem ? grantProblemText(problem, allowance, english) : null}
          onChange={(next) => { setValue(next); setServerRejected(false); }}
        />
      </form>
    </Modal>
  );
}
