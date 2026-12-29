// R-IMG Hub e13c4f18, edit form. Direct galleries persist independently of the card fields.
import SendIcon from './SendIcon.jsx';
import { ProductFields, ProductForm } from './ProductIntakeDialog.jsx';
import { unkeptScene, useUnsavedChanges } from './unsavedChanges.js';
import useProductDraftCheck from './useProductDraftCheck.js';
import styles from './ProductForm.module.css';

export default function ProductEditDialog({
  ui, english, theme, selected, branch = false, includesScene = false,
  draft, change, errors: refusals, edited, onSubmit, onClose, busy, disabled, refusal, metadata, withEnglish = false, categories, children, Tabs,
}) {
  const { Button, Modal } = ui;
  const { requestClose } = useUnsavedChanges(edited, onClose, unkeptScene);
  const { errors, check } = useProductDraftCheck(draft, refusals, { english, fields: ['name', 'price', ...(metadata ? [] : ['details'])] });
  return (
    <Modal
      isOpen
      variant="approved-restock"
      theme={theme}
      closeLabel={english ? 'Close' : 'إغلاق'}
      dir={english ? 'ltr' : 'rtl'}
      closeOnBackdrop={!busy}
      onClose={busy ? undefined : requestClose}
      title={<>{branch ? (english ? 'Request Edit' : 'طلب تعديل') : (english ? 'Edit Product & Photos' : 'تعديل المنتج وصوره')}: <bdi>{selected.name}</bdi></>}
      size="wide"
      footer={(
        <div className={styles.formFooter}>
          <span>
            {branch
              ? (includesScene
                ? (english ? 'The scene will appear in the product gallery after approval.' : 'سيظهر المشهد في معرض المنتج بعد اعتماد التعديل.')
                : (english ? 'Edits are reviewed before updating the shared product card.' : 'تُراجع التعديلات قبل تحديث المنتج.'))
              : (english ? 'Photos are saved as you change them, everything else with the button.' : 'تُحفظ الصور فور تغييرها، وباقي المعلومات بزر الحفظ.')}
          </span>
          <Button type="submit" form="product-image-edit-form" icon={SendIcon} loading={busy} disabled={disabled}>
            {branch ? (english ? 'Submit Edit Request' : 'إرسال طلب التعديل') : (english ? 'Save Changes' : 'حفظ التعديلات')}
          </Button>
        </div>
      )}
    >
      {refusal}
      <ProductForm id="product-image-edit-form" className={`${styles.editForm} ${styles.form}`}
        english={english} Tabs={Tabs} branch={branch} gallery={children}
        edited={edited} check={check} onSubmit={onSubmit}>
        <ProductFields draft={draft} change={change} errors={errors} english={english} detailsRequired={!metadata} withEnglish={withEnglish}
          categories={categories} busy={busy} withOrderLimit={!branch}
          priceLabel={branch ? (english ? 'Proposed Price' : 'السعر المقترح') : (english ? 'Price' : 'السعر')} />
        {metadata && <div className={styles.fields}>{metadata}</div>}
      </ProductForm>
    </Modal>
  );
}
