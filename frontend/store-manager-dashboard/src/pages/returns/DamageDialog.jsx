import { useRef, useState } from 'react';
import { LayoutGrid, ShieldAlert } from 'lucide-react';
import { focusFirstInvalid } from '../../../../shared/focusFirstInvalid.mjs';
import { productCode } from '../../../../shared/productCode.mjs';
import StaffCatalogPicker, { PickerFooter } from '../../../../shared/StaffCatalogPicker.jsx';
import { Resource } from '../../../../shared/staff-orders/Desk.jsx';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import Thumb from '../../../../shared/ui/Thumb.jsx';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import useProductPicker from '../../../../shared/useProductPicker.js';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './DamageDialog.module.css';

/**
 * Takes pieces of the branch's stock out of sale as damaged. Mount it while it is open: it keeps nothing after it closes.
 *
 * @param {(damage: object) => Promise<'unavailable' | undefined>} onSave — «unavailable» when the free stock is too small
 */
export default function DamageDialog({ catalog, products, saving, onSave, onClose }) {
  const { t, english, theme } = useDesk();
  const { picking, trigger, openPicker, closePicker } = useProductPicker();
  const form = useRef(null);
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('in_store_damage');
  const [note, setNote] = useState('');
  const [wrong, setWrong] = useState(null);
  const product = products.find((row) => String(row.id) === productId) ?? null;
  const edited = Boolean(productId || note || quantity !== '1' || reason !== 'in_store_damage');
  const { requestClose } = useUnsavedChanges(edited, onClose);
  const wrongText = {
    invalid: t('أدخل كمية صحيحة من 1 إلى 100.', 'Enter a whole number from 1 to 100.'),
    unavailable: t('الكمية المتاحة بعد الحجوزات لا تكفي لهذا التالف.', 'Insufficient available stock after reservations.'),
  }[wrong];

  function refuse(why) {
    setWrong(why);
    focusFirstInvalid(form);
  }

  async function submit(event) {
    event.preventDefault();
    const pieces = Number(quantity);
    if (!Number.isInteger(pieces) || pieces < 1 || pieces > 100) {
      refuse('invalid');
      return;
    }
    setWrong(null);
    const why = await onSave({ product_id: Number(productId), quantity: pieces, reason, note: note.trim() || null });
    if (why) refuse(why);
  }

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : requestClose}
      title={picking ? t('اختيار المنتج', 'Choose Product') : t('تسجيل تلف داخل الفرع', 'Record in-store damage')}
      size="lg"
      theme={theme}
      dir={english ? 'ltr' : 'rtl'}
      closeLabel={t('إغلاق', 'Close')}
      initialFocus={trigger}
      footer={picking ? <PickerFooter Button={Button} english={english} onBack={closePicker} /> : (
        <div className={styles.actions}>
          <Button variant="ghost" disabled={saving} onClick={requestClose}>{t('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="branch-damage-form" icon={ShieldAlert} loading={saving} disabled={!productId}>
            {t('تسجيل التالف وخصمه', 'Record and deduct damage')}
          </Button>
        </div>
      )}
    >
      {picking ? (
        <Resource loading={catalog.isLoading} error={catalog.error} retry={catalog.refresh}>
          <StaffCatalogPicker products={products} selectedId={product?.id} imageFor={resolveImageUrl} english={english}
            onPick={(picked) => { setProductId(String(picked.id)); closePicker(); }} />
        </Resource>
      ) : (
        <form ref={form} id="branch-damage-form" className={styles.form} data-edited={edited} onSubmit={submit} noValidate>
          <div className={styles.product}>
            {product ? (
              <>
                <Thumb src={resolveImageUrl(product.image)} size={48} />
                <span>
                  <strong><bdi dir="auto">{product.name}</bdi></strong>
                  <small><bdi dir="ltr" translate="no">{productCode(product.id)}</bdi></small>
                </span>
              </>
            ) : <strong>{t('المنتج', 'Product')}</strong>}
            <button ref={trigger} type="button" className={styles.pick} disabled={saving} onClick={openPicker}>
              <LayoutGrid size={16} strokeWidth={1.75} aria-hidden="true" />
              {product ? t('تغيير المنتج', 'Change product') : t('اختر المنتج', 'Choose product')}
            </button>
          </div>
          <div className={styles.pair}>
            <label>
              <span>{t('الكمية المتضررة', 'Damaged quantity')}</span>
              <input className={styles.input} type="number" min="1" max="100" name="quantity" autoComplete="off" required value={quantity}
                aria-invalid={Boolean(wrong)} aria-describedby={wrong ? 'damage-quantity-error' : undefined}
                onChange={(event) => { setWrong(null); setQuantity(event.target.value); }} />
              {wrong ? <span id="damage-quantity-error" className={styles.wrong} role="alert">{wrongText}</span> : null}
            </label>
            <label>
              <span>{t('سبب التلف', 'Cause of damage')}</span>
              <select className={styles.input} name="damageReason" autoComplete="off" value={reason} onChange={(event) => setReason(event.target.value)}>
                <option value="in_store_damage">{t('تلف داخل الفرع', 'In-store damage')}</option>
                <option value="handling_damage">{t('تلف أثناء المناولة', 'Handling damage')}</option>
                <option value="other">{t('سبب آخر', 'Other')}</option>
              </select>
            </label>
          </div>
          <label>
            <span>{t('ملاحظة اختيارية', 'Optional note')}</span>
            <textarea className={`growing-note ${styles.input}`} dir="auto" placeholder=" " name="damageNote" autoComplete="off" rows={1} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <p>{t('تُخصم الكمية من المتاح بعد الحجوزات، ولا يمكن تصنيف القطع المحجوزة كتالف.', 'Only available stock can be classified as damaged. Reserved quantities are excluded.')}</p>
        </form>
      )}
    </Modal>
  );
}
