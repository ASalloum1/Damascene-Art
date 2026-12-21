// R-IMG Hub e13c4f18, edit form. Direct galleries persist independently of the card fields.
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { GalleryDeleteContext, GalleryPreviewContext } from './galleryDeleteContext.js';
import { ArrowLeft, ArrowRight, Images, Send, Trash2 } from 'lucide-react';
import { ProductFields, ProductSummary } from './ProductIntakeDialog.jsx';
import styles from './ProductForm.module.css';

function TabbedEditor({ Tabs, english, onSubmit, fields, gallery }) {
  const [active, setActive] = useState('product-info');
  const information = useRef(null);
  const focusError = useRef(false);
  const photos = active === 'product-photos';
  const tabs = [
    { id: 'product-info', label: english ? 'Information' : 'المعلومات' },
    { id: 'product-photos', label: english ? 'Photos & scene' : 'الصور والمشهد' },
  ];

  async function submit(event) {
    const invalid = await onSubmit(event);
    if (invalid && Object.keys(invalid).length) {
      focusError.current = true;
      setActive('product-info');
    }
  }

  useLayoutEffect(() => {
    if (!focusError.current || photos) return;
    const error = information.current.querySelector('[role="alert"]');
    if (!error) return;
    focusError.current = false;
    const field = error.closest(`.${styles.field}`) ?? error.parentElement;
    field.querySelector('input, textarea, [role="combobox"]')?.focus();
  });

  return (
    <div className={styles.editPanels}>
      <Tabs tabs={tabs} activeTab={active} onChange={setActive} />
      <div role="tabpanel" id="tabpanel-product-info" aria-label={tabs[0].label} hidden={photos} ref={information}>
        <form id="product-image-edit-form" className={`${styles.editForm} ${styles.form}`} onSubmit={submit}
          onInvalidCapture={() => {
            // Reveal the field before the browser focuses it for native validation.
            if (photos) flushSync(() => setActive('product-info'));
          }}>
          {fields}
        </form>
      </div>
      <div role="tabpanel" id="tabpanel-product-photos" aria-label={tabs[1].label} hidden={!photos}>
        <div className={styles.editPanels}>{gallery}</div>
      </div>
    </div>
  );
}

export default function ProductEditDialog({
  ui, english, theme, selected, imageSrc, branch = false, includesScene = false,
  draft, change, errors, onSubmit, onClose, busy, disabled, metadata, withEnglishName = false, categories, children, editVariant, deleteMode, Tabs,
}) {
  const { Button, Modal, ConfirmModal, QrCodePreview } = ui;
  const [deletion, setDeletion] = useState(null);
  const deleting = useRef(false);
  const [photoDialog, setPhotoDialog] = useState('unopened');
  const back = useRef(null);
  const showFields = () => setPhotoDialog('closed');
  const managePhotos = english ? 'Manage photos & scene' : 'إدارة الصور والمشهد';
  const gallery = (
    <GalleryDeleteContext.Provider value={setDeletion}>
      {editVariant ? <GalleryPreviewContext.Provider value={deleteMode}>{children}</GalleryPreviewContext.Provider> : children}
    </GalleryDeleteContext.Provider>
  );
  const fields = (
    <ProductFields draft={draft} change={change} errors={errors} english={english} detailsRequired={!metadata} withEnglishName={withEnglishName}
      categories={categories} theme={theme} busy={busy} withOrderLimit={!branch} editVariant={editVariant}
      priceLabel={branch ? (english ? 'Proposed Price' : 'السعر المقترح') : (english ? 'Price' : 'السعر')} />
  );

  async function confirmDeletion() {
    if (busy || deleting.current) return;
    deleting.current = true;
    setDeletion({ ...deletion, pending: true });
    try {
      await deletion.remove();
    } finally {
      deleting.current = false;
      setDeletion(null);
    }
  }

  return (
    <>
      <Modal
        isOpen
        suspended={Boolean(deletion) || photoDialog === 'open'}
        preserveLayout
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
        {editVariant === 'v2' ? (
          <TabbedEditor Tabs={Tabs} english={english} fields={fields} gallery={gallery} onSubmit={onSubmit} />
        ) : (
          <form id="product-image-edit-form" className={`${styles.editForm} ${styles.form}`} onSubmit={onSubmit}>
            {imageSrc !== undefined && (
              <ProductSummary selected={selected} english={english} imageSrc={imageSrc} QrCodePreview={QrCodePreview} />
            )}
            {editVariant === 'v1' ? (
              <Button variant="outline" className={styles.photoAction} icon={Images} disabled={busy} onClick={() => setPhotoDialog('open')}>
                {managePhotos}
              </Button>
            ) : gallery}
            {fields}
            {metadata && <div className={styles.fields}>{metadata}</div>}
          </form>
        )}
      </Modal>
      {editVariant === 'v1' && photoDialog !== 'unopened' && (
        <Modal
          isOpen
          suspended={photoDialog !== 'open' || Boolean(deletion)}
          preserveLayout
          variant="approved-restock"
          theme={theme}
          size="lg"
          dir={english ? 'ltr' : 'rtl'}
          closeLabel={english ? 'Close' : 'إغلاق'}
          onClose={showFields}
          initialFocus={back}
          headerStart={(
            <Button ref={back} variant="outline" className={styles.backAction} icon={english ? ArrowLeft : ArrowRight} onClick={showFields}>
              {english ? 'Back' : 'رجوع'}
            </Button>
          )}
          title={<>{managePhotos}: <bdi>{selected.name}</bdi></>}
        >
          <div className={styles.editPanels}>{gallery}</div>
        </Modal>
      )}
      {deletion && (
        <ConfirmModal
          isOpen
          focusCancel
          closeOnFocusExit
          title={<>{english ? 'Confirm deleting photo' : 'تأكيد حذف الصورة'} <bdi dir="ltr">{deletion.position}</bdi></>}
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
