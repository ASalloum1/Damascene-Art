// R-IMG Hub e13c4f18, edit form. Direct galleries persist independently of the card fields.
import { useEffect, useRef, useState } from 'react';
import { GalleryDeleteContext } from './galleryDeleteContext.js';
import { Send, Trash2 } from 'lucide-react';
import { ProductFields, ProductSummary } from './ProductIntakeDialog.jsx';
import styles from './ProductForm.module.css';

export default function ProductEditDialog({
  ui, english, theme, selected, imageSrc, branch = false, includesScene = false,
  draft, change, errors, onSubmit, onClose, busy, disabled, metadata, withEnglishName = false, categories, children,
}) {
  const { Button, Modal, ConfirmModal, QrCodePreview } = ui;
  const [deletion, setDeletion] = useState(null);
  const photoNumber = useRef(null);

  // Tab stays in the popup. Cancel if something else moves focus outside it.
  useEffect(() => {
    if (!deletion || deletion.pending) return;
    const popup = photoNumber.current?.closest('[role="dialog"]');
    function cancelOnExit(event) {
      if (popup && !popup.contains(event.target)) setDeletion(null);
    }
    document.addEventListener('focusin', cancelOnExit);
    return () => document.removeEventListener('focusin', cancelOnExit);
  }, [deletion]);

  async function confirmDeletion() {
    if (busy || deletion.pending) return;
    setDeletion({ ...deletion, pending: true });
    try {
      await deletion.remove();
    } finally {
      setDeletion(null);
    }
  }

  return (
    <>
      <Modal
        isOpen
        suspended={Boolean(deletion)}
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
          <GalleryDeleteContext.Provider value={setDeletion}>
            {children}
          </GalleryDeleteContext.Provider>
          <ProductFields draft={draft} change={change} errors={errors} english={english} detailsRequired={!metadata} withEnglishName={withEnglishName}
            categories={categories} theme={theme} busy={busy}
            priceLabel={branch ? (english ? 'Proposed Price' : 'السعر المقترح') : (english ? 'Price' : 'السعر')} />
          {metadata && <div className={styles.fields}>{metadata}</div>}
        </form>
      </Modal>
      {deletion && (
        <ConfirmModal
          isOpen
          focusCancel
          title={<>{english ? 'Confirm deleting photo' : 'تأكيد حذف الصورة'} <bdi dir="ltr" ref={photoNumber}>{deletion.position}</bdi></>}
          icon={Trash2}
          message={english ? 'Delete this photo from the gallery for good?' : 'حذف هذه الصورة من المعرض نهائياً؟'}
          confirmLabel={english ? 'Delete' : 'حذف'}
          cancelLabel={english ? 'Cancel' : 'إلغاء'}
          loading={busy || deletion.pending}
          onClose={() => setDeletion(null)}
          onConfirm={confirmDeletion}
        />
      )}
    </>
  );
}
