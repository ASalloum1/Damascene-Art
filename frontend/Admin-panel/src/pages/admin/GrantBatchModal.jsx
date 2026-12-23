// Owner-approved placement B (2026-12-05): grant several products, preview them, save each on its own.
import { useEffect, useRef, useState } from 'react';
import { Search, Trash2, X } from 'lucide-react';
import { productCode } from '../../../../shared/productCode.mjs';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import { canBeGranted, grantProblem, grantProblemText } from '../../../../shared/warehouseGrant.mjs';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { describeApiError, updateWarehouseAllowances } from '../../api/adminApi.js';
import { toLatinNum } from '../../utils/formatters.js';
import GrantRow from './GrantRow.jsx';
import stepperStyles from './GrantStepper.module.css';
import styles from '../../../../shared/inventoryTable.module.css';

const without = (map, id) => Object.fromEntries(Object.entries(map).filter(([key]) => key !== String(id)));
const differs = (typed, offered) => !/^\d+$/.test(typed.trim()) || Number(typed) !== offered;
const quoted = (names, english) => names.map((name, index) => (
  <span key={index}>{index ? (english ? ', ' : '، ') : ''}{english ? '“' : '«'}<bdi>{name}</bdi>{english ? '”' : '»'}</span>
));

/** @param allowances rows of GET /admin/warehouse-allowances */
export default function GrantBatchModal({ allowances, english, onClose, onSaved }) {
  const { showToast } = useToast();
  const [typed, setTyped] = useState({});
  const [refused, setRefused] = useState({});
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState(false);
  const [note, setNote] = useState(null);
  const [saving, setSaving] = useState(false);
  const contentRef = useRef(null);
  const wasPreview = useRef(false);

  // The button that switched views is gone; keep keyboard focus inside the dialog.
  useEffect(() => {
    if (wasPreview.current !== preview) contentRef.current?.focus();
    wasPreview.current = preview;
  }, [preview]);

  // After a refusal the server's available figure is the limit, for the message and the stepper alike.
  const items = allowances
    .filter((row) => canBeGranted(row) || typed[row.id] !== undefined)
    .map((row) => (refused[row.id]?.available === undefined ? row : { ...row, available_quantity: refused[row.id].available }));
  const valueOf = (row) => typed[row.id] ?? String(row.offered_quantity);
  const pending = items.filter((row) => typed[row.id] !== undefined && differs(typed[row.id], row.offered_quantity));
  const edited = pending.length > 0;
  const { asking, requestClose } = useUnsavedChanges(edited, onClose);
  const problemOf = (row) => grantProblem(valueOf(row), row) ?? refused[row.id]?.code ?? null;
  // A 'failed' write can be retried as it is; every other problem needs a different number.
  const blocked = pending.some((row) => ![null, 'failed'].includes(problemOf(row)));
  const errorOf = (row) => {
    const problem = pending.includes(row) ? problemOf(row) : null;
    return problem ? grantProblemText(problem, row, english) : null;
  };
  const needle = query.trim().toLocaleLowerCase();
  const visible = needle
    ? items.filter((row) => `${row.name} ${row.id} QR-${productCode(row.id)}`.toLocaleLowerCase().includes(needle))
    : items;

  const label = english
    ? { title: 'Grant warehouse stock to the online store', previewTitle: 'Online grant preview', search: 'Search grant products', placeholder: 'Search by name or code...', clearSearch: 'Clear search', noMatch: 'No products match your search', stock: 'Available in warehouse', close: 'Close', preview: 'Preview', confirm: 'Confirm grants', change: 'Change at least one product quantity', fix: 'Fix the marked quantities before previewing.', changedOnly: 'Only changed quantities are previewed.', separate: 'Each product is saved on its own. No physical stock moves.' }
    : { title: 'منح المتجر الإلكتروني من المستودع', previewTitle: 'معاينة منح المتجر الإلكتروني', search: 'بحث في منتجات المنحة', placeholder: 'بحث بالاسم أو الكود...', clearSearch: 'مسح البحث', noMatch: 'لا توجد منتجات مطابقة للبحث', stock: 'المتاح في المستودع', close: 'إغلاق', preview: 'معاينة', confirm: 'تأكيد المنح', change: 'عدّل كمية منتج واحد على الأقل', fix: 'صحّح الكميات المعلّمة قبل المعاينة.', changedOnly: 'تدخل المعاينة الكميات المتغيّرة فقط.', separate: 'يُحفظ كل منتج على حدة. لا ينقل مخزوناً فعلياً.' };

  const edit = (id, next) => {
    setTyped((current) => ({ ...current, [id]: next }));
    setRefused((current) => without(current, id));
  };
  const closePreview = () => {
    setPreview(false);
    setNote(null);
  };
  // Removing means "leave this product unchanged"; removing the last one goes straight back to the list.
  const remove = (row) => {
    setTyped((current) => without(current, row.id));
    setRefused((current) => without(current, row.id));
    if (pending.length === 1) return closePreview();
    setNote({ removed: row.name });
    contentRef.current?.focus();
  };

  async function confirm() {
    if (saving || blocked || !pending.length) return;
    setSaving(true);
    const names = new Map(pending.map((row) => [row.id, row.name]));
    try {
      const { results } = await updateWarehouseAllowances(pending.map((row) => ({ product_id: row.id, quantity: Number(typed[row.id]) })));
      const saved = results.filter((result) => result.saved);
      const gone = results.filter((result) => result.error_code === 'missing');
      const open = results.filter((result) => !result.saved && result.error_code !== 'missing');
      setTyped((current) => [...saved, ...gone].reduce((map, result) => without(map, result.product_id), current));
      setRefused(Object.fromEntries(open.map((result) => [result.product_id, { code: result.error_code, available: result.available_quantity }])));
      onSaved();
      if (!open.length && !gone.length) {
        showToast({ message: english ? `Grants updated: ${saved.length}` : `تم تحديث المنح: ${toLatinNum(saved.length)}`, type: 'success' });
        onClose();
        return;
      }
      setNote({ saved: saved.map((result) => names.get(result.product_id)), gone: gone.map((result) => names.get(result.product_id)), open: open.length });
      contentRef.current?.focus();
    } catch (error) {
      console.error('GrantBatchModal.confirm: batch request failed', { productIds: [...names.keys()], status: error?.status, message: error?.message });
      showToast({ message: english ? 'Unable to save the grants.' : describeApiError(error, 'تعذّر حفظ المنح'), type: 'error' });
    } finally {
      setSaving(false);
    }
  }

  const row = (product, extra) => (
    <GrantRow
      key={product.id}
      product={product}
      english={english}
      value={valueOf(product)}
      error={errorOf(product)}
      onChange={(next) => edit(product.id, next)}
      {...extra}
    />
  );
  const count = toLatinNum(pending.length);

  return (
    <Modal
      isOpen
      suspended={asking}
      onClose={saving ? undefined : preview ? closePreview : requestClose}
      title={preview ? label.previewTitle : label.title}
      size="lg"
      variant="approved-restock"
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={label.close}
      closeOnBackdrop={!saving}
      footer={(
        <div className={styles.modalFooter}>
          <span id="grant-preview-hint" className={styles.modalFooterHint}>
            {preview ? label.separate : !pending.length ? label.change : blocked ? label.fix : label.changedOnly}
          </span>
          <div className={styles.modalFooterActions}>
            <Button variant="ghost" disabled={saving} onClick={preview ? closePreview : requestClose}>{label.close}</Button>
            {preview
              ? <Button key="confirm" loading={saving} disabled={blocked || !pending.length} onClick={confirm}>{label.confirm} ({count})</Button>
              : <Button key="preview" disabled={blocked || !pending.length} aria-describedby="grant-preview-hint" onClick={() => setPreview(true)}>{label.preview} ({count})</Button>}
          </div>
        </div>
      )}
    >
      <div ref={contentRef} tabIndex={-1} className={`${styles.modalForm} ${stepperStyles.preview}`} data-edited={edited} data-approved-theme="" data-approved-type-scale="">
        {preview ? (
          <>
            {note?.removed ? <p className={stepperStyles.note} role="status">{english ? <>{quoted([note.removed], english)} was removed from this batch. Its grant is unchanged.</> : <>أُزيل {quoted([note.removed], english)} من هذه الدفعة. بقيت منحته كما هي.</>}</p> : null}
            {note?.saved?.length ? <p className={stepperStyles.noteSaved} role="status">{english ? `Saved ${note.saved.length}: ` : `حُفظت ${toLatinNum(note.saved.length)}: `}{quoted(note.saved, english)}.</p> : null}
            {note?.open ? <p className={stepperStyles.note} role="status">{english ? `${note.open} still needs fixing. Correct the quantity and confirm again, or remove the product.` : `يحتاج ${toLatinNum(note.open)} إلى تصحيح. صحّح الكمية ثم أكّد من جديد، أو احذف المنتج.`}</p> : null}
            {note?.gone?.length ? <p className={stepperStyles.note} role="alert">{english ? 'No longer available, not saved: ' : 'لم يعد موجوداً ولم يُحفظ: '}{quoted(note.gone, english)}.</p> : null}
            {pending.map((product) => {
              const leave = english ? `Leave ${product.name} unchanged` : `ترك ${product.name} دون تغيير`;
              return row(product, {
                action: (
                  <button type="button" className={stepperStyles.remove} disabled={saving} aria-label={leave} title={leave} onClick={() => remove(product)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                ),
              });
            })}
          </>
        ) : (
          <>
            <div className={stepperStyles.search}>
              <Search size={15} aria-hidden="true" className={styles.searchIcon} />
              <input dir="auto" type="search" className={`${styles.searchInput} ${query ? styles.searchInputHasValue : ''}`} aria-label={label.search} placeholder={label.placeholder} value={query} onChange={(event) => setQuery(event.target.value)} />
              {query ? <button type="button" aria-label={label.clearSearch} onClick={() => setQuery('')} className={styles.searchClearBtn}><X size={14} aria-hidden="true" /></button> : null}
            </div>
            {visible.map((product) => row(product, { meta: <small>{label.stock}: {toLatinNum(product.available_quantity)}</small> }))}
            {visible.length ? null : <p className={stepperStyles.note} role="status">{label.noMatch}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
