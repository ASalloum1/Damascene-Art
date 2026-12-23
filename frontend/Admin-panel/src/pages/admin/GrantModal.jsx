// Owner-approved placement A (2026-12-05): set one product's online grant from its inventory row.
import { useState } from 'react';
import { Save } from 'lucide-react';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import { grantProblem, grantProblemText } from '../../../../shared/warehouseGrant.mjs';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import GrantRow from './GrantRow.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { describeApiError, updateWarehouseAllowance } from '../../api/adminApi.js';
import { toLatinNum } from '../../utils/formatters.js';
import styles from '../../../../shared/inventoryTable.module.css';

/** @param allowance row of GET /admin/warehouse-allowances; the parent keys this by product id */
export default function GrantModal({ allowance, english, onClose, onSaved }) {
  const { showToast } = useToast();
  // Only what the admin typed. Until then the field shows the row's grant and follows it
  // when the row changes underneath, such as when the list reloads.
  const [typed, setTyped] = useState(null);
  const value = typed ?? String(allowance.offered_quantity);
  const edited = value !== String(allowance.offered_quantity);
  const { asking, requestClose } = useUnsavedChanges(edited, onClose);
  const [serverRejected, setServerRejected] = useState(false);
  const [saving, setSaving] = useState(false);
  const problem = grantProblem(value, allowance) ?? (serverRejected ? 'server' : null);
  const label = english
    ? { title: 'Online store grant', stock: 'Available in warehouse', current: 'Current grant', hint: 'From 0 up to what is available in the warehouse. No physical stock moves.', close: 'Close', save: 'Save grant' }
    : { title: 'منحة المتجر الإلكتروني', stock: 'المتاح في المستودع', current: 'المنحة الحالية', hint: 'من 0 حتى المتاح في المستودع. لا ينقل مخزوناً فعلياً.', close: 'إغلاق', save: 'حفظ المنحة' };

  async function save(event) {
    event.preventDefault();
    if (saving || grantProblem(value, allowance)) return;
    setSaving(true);
    setServerRejected(false);
    try {
      const result = await updateWarehouseAllowance(allowance.id, Number(value));
      showToast({ message: english ? <>Grant updated for <bdi>{allowance.name}</bdi></> : <>تم تحديث منحة <bdi>{allowance.name}</bdi></>, type: 'success' });
      onSaved({ row: { ...allowance, ...result?.allowance } });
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
      suspended={asking}
      onClose={saving ? undefined : requestClose}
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
            <Button variant="ghost" disabled={saving} onClick={requestClose}>{label.close}</Button>
            <Button type="submit" form="grant-form" icon={Save} loading={saving} disabled={Boolean(grantProblem(value, allowance))}>{label.save}</Button>
          </div>
        </div>
      )}
    >
      <form id="grant-form" noValidate data-edited={edited} onSubmit={save} className={styles.modalForm} data-approved-theme="" data-approved-type-scale="">
        <GrantRow
          product={allowance}
          english={english}
          caption
          meta={(
            <>
              <small>{label.stock}: {toLatinNum(allowance.available_quantity)}</small>
              <small>{label.current}: {toLatinNum(allowance.offered_quantity)}</small>
            </>
          )}
          value={value}
          error={problem ? grantProblemText(problem, allowance, english) : null}
          onChange={(next) => { setTyped(next); setServerRejected(false); }}
        />
      </form>
    </Modal>
  );
}
