// R-IMG Hub e13c4f18, edit form. Direct galleries persist independently of the card fields.
import { Send } from 'lucide-react';
import { ProductFields, ProductSummary } from './ProductIntakeDialog.jsx';
import styles from './ProductForm.module.css';

export default function ProductEditDialog({
  ui, english, theme, selected, imageSrc, branch = false, includesScene = false,
  draft, change, errors, onSubmit, onClose, busy, disabled, metadata, withEnglishName = false, categoryPicker = null, children,
}) {
  const { Button, Modal, QrCodePreview } = ui;
  return (
    <Modal
      isOpen
      variant="approved-restock"
      theme={theme}
      closeLabel={english ? 'Close' : 'إغلاق'}
      dir={english ? 'ltr' : 'rtl'}
      closeOnBackdrop={!busy}
      onClose={busy ? undefined : onClose}
      title={<>{branch ? (english ? 'Request Edit' : 'طلب تعديل') : (english ? 'Edit Product & Photos' : 'تعديل المنتج وصوره')}: <bdi>{selected.name}</bdi></>}
      size="lg"
      footer={(
        <div className={styles.formFooter}>
          <span>
            {branch
              ? (includesScene
                ? (english ? 'The scene will appear in the product gallery after approval.' : 'سيظهر المشهد في معرض الصنف بعد اعتماد التعديل.')
                : (english ? 'Edits are reviewed before updating the shared product card.' : 'تُراجع التعديلات قبل تحديث الصنف.'))
              : (english ? 'Direct edit saves immediately to the shared product card.' : 'التعديل المباشر يحدّث بطاقة الصنف المشتركة وصوره فوراً.')}
          </span>
          <Button type="submit" form="product-image-edit-form" icon={Send} loading={busy} disabled={disabled}>
            {branch ? (english ? 'Submit Edit Request' : 'إرسال طلب التعديل') : (english ? 'Save Changes' : 'حفظ التعديلات')}
          </Button>
        </div>
      )}
    >
      <form id="product-image-edit-form" className={`${styles.editForm} ${styles.form}`} onSubmit={onSubmit}>
        {imageSrc !== undefined && (
          <ProductSummary selected={selected} english={english} imageSrc={imageSrc} QrCodePreview={QrCodePreview} />
        )}
        {children}
        <ProductFields draft={draft} change={change} errors={errors} english={english} detailsRequired={!metadata} withEnglishName={withEnglishName}
          categoryPicker={categoryPicker ? { ...categoryPicker, theme, disabled: busy } : null}
          priceLabel={branch ? (english ? 'Proposed Price' : 'السعر المقترح') : (english ? 'Price' : 'السعر')} />
        {metadata && <div className={styles.fields}>{metadata}</div>}
      </form>
    </Modal>
  );
}
