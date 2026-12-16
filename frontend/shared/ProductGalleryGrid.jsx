// Product gallery manager, ported from the approved #98 prototype design A
// (`prototype/product-multi-images` @ e13c4f18, ProductMultiImagesPrototype.jsx) without the
// sandbox tools. One card grid for add, edit and review: upload card last, lightbox, desktop
// drag (pointer + keyboard), earlier/later buttons, primary badge/pill, «تعيين كرئيسية» in
// place, delete with promotion, «مضافة» / «مطلوب حذفها» badges and «إبقاء الصورة».
import TruncatedValue from './TruncatedValue.jsx';
import { inlineValue } from './inlineValue.jsx';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  GripVertical,
  Info,
  Maximize2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import ImageLightbox from './ImageLightbox.jsx';
import { useAuthPreferences } from './authPreferencesContext.js';
import {
  GALLERY_ACCEPT,
  MAX_GALLERY_IMAGES,
  activeImagesCount,
  addFilesToImages,
  galleryErrorMessage,
  imageDisplayLabel,
  moveImage,
  removeImage,
  reorderImages,
  restoreImageFromRemoval,
  setPrimaryImage,
} from './productGallery.mjs';
import './approvedRestockTheme.css';
import styles from './ProductGalleryGrid.module.css';

function DeletePreview({ variant, image, index, english, cancel, confirm }) {
  const ref = useRef(null);
  const dialog = variant === 'B';
  const Container = dialog ? 'dialog' : 'div';
  useEffect(() => {
    const node = ref.current;
    if (dialog) node.showModal();
    node.querySelector('button:last-child').focus({ preventScroll: true });
    return () => { if (dialog) node.close(); };
  }, [dialog]);
  return (
    <Container ref={ref} className={dialog ? styles.confirmDialog : styles.confirmOverlay}
      role={dialog ? 'alertdialog' : 'group'}
      aria-label={english ? `Confirm deleting photo ${index + 1}` : `تأكيد حذف الصورة ${index + 1}`}
      onBlur={(event) => {
        if (!dialog && !event.currentTarget.contains(event.relatedTarget)) cancel(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          cancel(true);
        }
      }}
      onCancel={(event) => { event.preventDefault(); cancel(true); }}>
      {dialog && <img className={styles.confirmImage} src={image.url} alt="" />}
      <p className={styles.deleteConfirmText}>
        {english ? `Permanently delete photo ${index + 1} from the gallery?` : `حذف الصورة ${index + 1} من المعرض نهائياً؟`}
      </p>
      <div className={styles.deleteConfirmActions}>
        <button type="button" className={styles.deleteConfirmBtn} onClick={confirm}>
          <Trash2 size={14} aria-hidden="true" />{english ? 'Delete' : 'حذف'}
        </button>
        <button type="button" className={styles.deleteCancelBtn} onClick={() => cancel(true)}>
          {english ? 'Cancel' : 'إلغاء'}
        </button>
      </div>
    </Container>
  );
}

const VariantACard = memo(function VariantACard({
  confirmVariant,
  image,
  index,
  total,
  activeTotal,
  english,
  readOnly,
  busy,
  onSetPrimary,
  onRestore,
  onMove,
  onDelete,
  onZoom,
}) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({
    id: image.id,
    disabled: readOnly || busy,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const lang = english ? 'en' : 'ar';
  const label = imageDisplayLabel(image, index, lang);
  const isAdded = image.reviewChange === 'added';
  const isRemoved = image.reviewChange === 'removed';
  const canDelete = isRemoved ? !image.keepOnRemove : activeTotal > 1;
  const EarlierIcon = english ? ChevronLeft : ChevronRight;
  const LaterIcon = english ? ChevronRight : ChevronLeft;
  // #243: deleting a saved photo of the live gallery is permanent, so the card asks first (inline,
  // like the coupon cards). Draft photos and a proposal's saved photos stay one tap: they are
  // reversible until the form is sent.
  const asksBeforeDelete = image.productImageId != null && !image.keepOnRemove && !isRemoved;
  const [confirming, setConfirming] = useState(false);
  const previewDeleteRef = useRef(null);
  const returnFocusRef = useRef(false);
  const focusOnMount = useCallback((node) => node?.focus(), []);
  const deleteButtonRef = useCallback((node) => {
    if (node && returnFocusRef.current) {
      returnFocusRef.current = false;
      node.focus();
    }
  }, []);

  function cancelDelete() {
    returnFocusRef.current = true;
    setConfirming(false);
  }

  let deleteLabel;
  let deleteTitle;
  if (isRemoved) {
    deleteLabel = canDelete
      ? (english ? `Discard removed photo ${index + 1} from draft` : `استبعاد الصورة ${index + 1} نهائياً`)
      : (english ? `Saved photo ${index + 1} stays in the request` : `تبقى الصورة ${index + 1} المحفوظة ضمن الطلب`);
    deleteTitle = canDelete
      ? (english ? 'Remove from draft' : 'استبعاد من المسودة')
      : (english ? 'Use Keep Photo to cancel the removal' : 'استخدم «إبقاء الصورة» لإلغاء الحذف');
  } else {
    deleteLabel = canDelete
      ? (english ? `Delete photo ${index + 1}` : `حذف الصورة ${index + 1}`)
      : (english ? 'Cannot delete the only photo' : 'لا يمكن حذف الصورة الوحيدة');
    deleteTitle = canDelete
      ? (english ? 'Remove photo' : 'حذف الصورة')
      : (english ? 'At least 1 photo is required' : 'يجب بقاء صورة واحدة على الأقل');
  }

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={[
        styles.aCard,
        image.isPrimary ? styles.aCardPrimary : '',
        isRemoved ? styles.aCardRemoved : '',
        isDragging ? styles.draggingCard : '',
      ].filter(Boolean).join(' ')}
      aria-label={english ? `Product photo ${index + 1}` : `صورة المنتج رقم ${index + 1}`}
    >
      <div className={styles.aThumbWrap}>
        <button
          type="button"
          className={styles.aThumbTrigger}
          onClick={() => onZoom(index)}
          aria-label={english ? `Zoom photo ${index + 1}: ${label}` : `تكبير الصورة ${index + 1}: ${label}`}
        >
          {image.url ? <img src={image.url} alt={label} className={styles.aThumb} draggable={false} /> : null}
        </button>

        {!readOnly ? (
          <button
            type="button"
            ref={setActivatorNodeRef}
            className={styles.dragChip}
            aria-label={english ? `Drag to reorder photo ${index + 1}` : `اسحب لإعادة ترتيب الصورة ${index + 1}`}
            disabled={busy}
            {...attributes}
            {...listeners}
          >
            <GripVertical size={15} aria-hidden="true" />
          </button>
        ) : null}

        <button
          type="button"
          className={styles.zoomChip}
          onClick={() => onZoom(index)}
          aria-label={english ? `Open full preview for photo ${index + 1}` : `معاينة مكبّرة للصورة ${index + 1}`}
          title={english ? 'Full preview' : 'تكبير الصورة'}
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>

        <div className={styles.aBadgeStack}>
          {image.isPrimary && !isRemoved ? (
            <span className={styles.primaryBadge}>
              <Crown size={12} aria-hidden="true" />
              <span>{english ? 'Primary' : 'رئيسية'}</span>
            </span>
          ) : null}
          {image.source === 'marketing_scene' ? (
            <span className={styles.sceneBadge}>
              <Sparkles size={11} aria-hidden="true" />
              <span>{english ? 'Marketing Scene' : 'مشهد تسويقي'}</span>
            </span>
          ) : null}
          {isAdded ? (
            <span className={styles.addedBadge}>
              <Plus size={12} aria-hidden="true" />
              <span>{english ? 'Added' : 'مضافة'}</span>
            </span>
          ) : null}
          {isRemoved ? (
            <span className={styles.removedBadge}>
              <Trash2 size={12} aria-hidden="true" />
              <span>{english ? 'To Remove' : 'مطلوب حذفها'}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className={styles.aCardBody}>
        <div className={styles.aMetaRow}>
          <span className={styles.orderBadge}><bdi dir="ltr">#{index + 1}</bdi></span>
          <span className={styles.fileName} title={label}>{image.name ? <TruncatedValue>{label}</TruncatedValue> : label}</span>
          {!readOnly && !isRemoved && total > 1 ? (
            <div className={styles.miniMoveGroup}>
              <button
                type="button"
                className={styles.miniIconBtn}
                disabled={busy || index === 0}
                onClick={() => onMove(index, index - 1)}
                aria-label={english ? `Move photo ${index + 1} earlier` : `تقديم الصورة ${index + 1}`}
                title={english ? 'Move earlier' : 'تقديم'}
              >
                <EarlierIcon size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.miniIconBtn}
                disabled={busy || index === total - 1}
                onClick={() => onMove(index, index + 1)}
                aria-label={english ? `Move photo ${index + 1} later` : `تأخير الصورة ${index + 1}`}
                title={english ? 'Move later' : 'تأخير'}
              >
                <LaterIcon size={14} aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        {!readOnly && confirming && confirmVariant && (
          <DeletePreview variant={confirmVariant} image={image} index={index} english={english}
            cancel={(restore) => {
              setConfirming(false);
              if (restore) requestAnimationFrame(() => previewDeleteRef.current?.focus({ preventScroll: true }));
            }}
            confirm={() => { setConfirming(false); onDelete(image.id); }} />
        )}
        {!readOnly && confirming && !confirmVariant ? (
          <div
            className={styles.deleteConfirm}
            role="group"
            aria-label={english ? `Confirm deleting photo ${index + 1}` : `تأكيد حذف الصورة ${index + 1}`}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                // The confirmation closes, not the window around the gallery.
                event.stopPropagation();
                cancelDelete();
              }
            }}
          >
            <p className={styles.deleteConfirmText}>
              {english ? 'Delete this photo from the gallery for good?' : 'حذف هذه الصورة من المعرض نهائياً؟'}
            </p>
            <div className={styles.deleteConfirmActions}>
              <button
                type="button"
                className={styles.deleteConfirmBtn}
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  onDelete(image.id);
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>{english ? 'Delete' : 'حذف'}</span>
              </button>
              <button type="button" ref={focusOnMount} className={styles.deleteCancelBtn} onClick={cancelDelete}>
                {english ? 'Cancel' : 'إلغاء'}
              </button>
            </div>
          </div>
        ) : !readOnly ? (
          <div className={styles.aActionsRow}>
            {isRemoved ? (
              <button type="button" className={styles.restoreBtn} disabled={busy} onClick={() => onRestore(image.id)}>
                <RotateCcw size={14} aria-hidden="true" />
                <span>{english ? 'Keep Photo' : 'إبقاء الصورة'}</span>
              </button>
            ) : image.isPrimary ? (
              <span className={styles.primaryActivePill}>
                <Check size={14} aria-hidden="true" />
                <span>{english ? 'Primary Photo' : 'الصورة الأساسية'}</span>
              </span>
            ) : (
              <button type="button" className={styles.setPrimaryBtn} disabled={busy} onClick={() => onSetPrimary(image.id)}>
                <Crown size={14} aria-hidden="true" />
                <span>{english ? 'Set as Primary' : 'تعيين كرئيسية'}</span>
              </button>
            )}
            <button
              ref={confirmVariant ? previewDeleteRef : deleteButtonRef}
              type="button"
              className={styles.deleteIconBtn}
              disabled={busy || !canDelete}
              onClick={() => (asksBeforeDelete ? setConfirming(true) : onDelete(image.id))}
              aria-label={deleteLabel}
              title={deleteTitle}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
});

function VariantAEditorialGrid({
  confirmVariant,
  images,
  activeCount,
  maxImages,
  lang,
  busy,
  ids,
  readOnly,
  isDropOver,
  dropDisabled,
  onOpenPicker,
  dropHandlers,
  onSetPrimary,
  onRestore,
  onMove,
  onDelete,
  onZoom,
  sensors,
  onDragEnd,
}) {
  const isEn = lang === 'en';
  const remaining = Math.max(0, maxImages - activeCount);
  const galleryFull = activeCount >= maxImages;

  return (
    <div className={styles.variantRoot}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <div className={styles.aGrid}>
            {images.map((image, idx) => (
              <VariantACard
                confirmVariant={confirmVariant}
                key={image.id}
                image={image}
                index={idx}
                total={images.length}
                activeTotal={activeCount}
                english={isEn}
                busy={busy}
                readOnly={readOnly}
                onSetPrimary={onSetPrimary}
                onRestore={onRestore}
                onMove={onMove}
                onDelete={onDelete}
                onZoom={onZoom}
              />
            ))}
            {!readOnly && (
              <div
                className={[
                  styles.aDropZone,
                  isDropOver ? styles.dropZoneOver : '',
                  dropDisabled ? styles.dropZoneDisabled : '',
                  busy ? styles.dropZoneBusy : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                role="button"
                tabIndex={dropDisabled ? -1 : 0}
                aria-disabled={dropDisabled}
                aria-busy={busy || undefined}
                aria-label={isEn ? 'Upload product photos by dragging or clicking' : 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار'}
                onClick={() => !dropDisabled && onOpenPicker()}
                onKeyDown={(e) => {
                  if (dropDisabled) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenPicker();
                  }
                }}
                {...dropHandlers}
              >
                <span className={styles.aDropIcon}>
                  <Upload size={22} aria-hidden="true" />
                </span>
                <strong className={styles.aDropTitle}>
                  {galleryFull
                    ? (isEn ? `Gallery full (${maxImages} of ${maxImages})` : `اكتمل الحد الأقصى للصور (${maxImages} من ${maxImages})`)
                    : busy
                      ? (isEn ? 'Saving photos…' : 'جارٍ حفظ الصور…')
                      : (isEn ? 'Drag photos here or click to upload' : 'اسحب الصور هنا أو انقر للاختيار')}
                </strong>
                <small className={styles.aDropMeta}>
                  {isEn
                    ? `JPEG, PNG, WebP · max 5 MB each · ${remaining} of ${maxImages} slots left`
                    : `JPEG · PNG · WebP · حد أقصى 5 MB · متبقّي ${remaining} من ${maxImages}`}
                </small>
                {!dropDisabled && (
                  <span className={styles.aDropCta} aria-hidden="true">
                    <Plus size={14} />
                    <span>{isEn ? 'Choose Photos' : 'اختيار ملفات'}</span>
                  </span>
                )}
              </div>
            )}

          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

/**
 * Controlled gallery manager. Every edit is computed with `productGallery.mjs` and reported
 * as `onChange(nextImages, action)`, where `action` is one of
 * `{ type: 'add', files, added }`, `{ type: 'set-primary', id }`, `{ type: 'remove', id, promotedId }`,
 * `{ type: 'restore', id }` or `{ type: 'reorder', ids }`. Draft and proposal editors keep
 * `nextImages`; the live editor turns `action` into an API call.
 *
 * @param images gallery images (see productGallery.mjs), in staff order
 * @param title header title; defaults to «صور المنتج»
 * @param productName used in the lightbox title
 * @param readOnly hides upload, drag and card actions
 * @param busy disables edits while a save is running
 * @param addedChange 'added' marks new uploads with «مضافة» (proposal review of a saved card)
 * @param english overrides the signed-in language preference
 * @param notice / error optional status and error text from the owner (for example a failed save)
 * @param headerAside optional node at the end of the header strip
 */
export default function ProductGalleryGrid({
  confirmVariant,
  images = [],
  onChange,
  title,
  productName = '',
  readOnly = false,
  busy = false,
  addedChange = null,
  maxImages = MAX_GALLERY_IMAGES,
  english: englishOverride,
  notice = '',
  error = '',
  onDismissError,
  headerAside = null,
}) {
  const { preferences } = useAuthPreferences();
  const english = englishOverride ?? preferences.language === 'en';
  const lang = english ? 'en' : 'ar';
  const inputId = useId();
  const fileInputRef = useRef(null);
  const dragDepthRef = useRef(0);
  const createdUrlsRef = useRef(new Set());

  const [isDropOver, setIsDropOver] = useState(false);
  const [errors, setErrors] = useState([]);
  // A status describes the gallery at one active count; once the count changes elsewhere (a scene
  // added from «مشهد تسويقي», a reload) it is stale and hidden.
  const [status, setStatus] = useState({ text: '', count: 0 });
  const announce = useCallback((text, nextImages) => setStatus({ text, count: activeImagesCount(nextImages) }), []);
  const [zoomIndex, setZoomIndex] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const activeCount = activeImagesCount(images);
  const galleryFull = activeCount >= maxImages;
  const dropDisabled = readOnly || busy || galleryFull;
  const resolvedTitle = title || (english ? 'Product Photos' : 'صور المنتج');
  const ids = useMemo(() => images.map((image) => image.id), [images]);
  const shownErrors = error ? [error, ...errors] : errors;

  // Revoke preview URLs this grid created once their image leaves the gallery.
  useEffect(() => {
    const present = new Set(images.map((image) => image.url));
    for (const url of createdUrlsRef.current) {
      if (!present.has(url)) {
        URL.revokeObjectURL(url);
        createdUrlsRef.current.delete(url);
      }
    }
  }, [images]);
  useEffect(() => {
    const created = createdUrlsRef.current;
    return () => {
      for (const url of created) URL.revokeObjectURL(url);
      created.clear();
    };
  }, []);

  const lightboxIndex = zoomIndex !== null && zoomIndex < images.length ? zoomIndex : null;

  const messageFor = useCallback((value) => value.fileName
    ? inlineValue((fileName) => galleryErrorMessage({ ...value, fileName }, lang, maxImages), <bdi>{value.fileName}</bdi>)
    : galleryErrorMessage(value, lang, maxImages), [lang, maxImages]);

  const processIncomingFiles = useCallback((fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    const result = addFilesToImages(images, files, {
      maxImages,
      reviewChange: addedChange,
      createUrl: (file) => {
        const url = URL.createObjectURL(file);
        createdUrlsRef.current.add(url);
        return url;
      },
    });
    setErrors(result.errors.map(messageFor));
    if (result.addedCount > 0) {
      onChange?.(result.nextImages, { type: 'add', files: result.added.map((image) => image.file), added: result.added });
      const afterCount = activeImagesCount(result.nextImages);
      announce(english
        ? `Added ${result.addedCount} ${result.addedCount === 1 ? 'photo' : 'photos'} (${afterCount}/${maxImages}).`
        : `تمت إضافة ${result.addedCount === 1 ? 'صورة واحدة' : `${result.addedCount} صور`} (${afterCount}/${maxImages}).`, result.nextImages);
    }
  }, [addedChange, announce, english, images, maxImages, messageFor, onChange]);

  const handleOpenPicker = useCallback(() => {
    if (!dropDisabled) fileInputRef.current?.click();
  }, [dropDisabled]);

  const dropHandlers = {
    onDragEnter: (event) => {
      if (dropDisabled) return;
      event.preventDefault();
      dragDepthRef.current += 1;
      setIsDropOver(true);
    },
    onDragOver: (event) => {
      if (dropDisabled) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (event) => {
      if (dropDisabled) return;
      event.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDropOver(false);
    },
    onDrop: (event) => {
      if (dropDisabled) return;
      event.preventDefault();
      event.stopPropagation();
      dragDepthRef.current = 0;
      setIsDropOver(false);
      processIncomingFiles(event.dataTransfer?.files);
    },
  };

  const handleSetPrimary = useCallback((id) => {
    setErrors([]);
    const next = setPrimaryImage(images, id);
    onChange?.(next, { type: 'set-primary', id });
    const index = next.findIndex((image) => image.id === id);
    const label = imageDisplayLabel(next[index], index, lang);
    announce(english ? <>"<bdi>{label}</bdi>" is now the primary photo.</> : <>تم تعيين "<bdi>{label}</bdi>" كصورة أساسية للمنتج.</>, next);
  }, [announce, english, images, lang, onChange]);

  const handleRestore = useCallback((id) => {
    const result = restoreImageFromRemoval(images, id, { maxImages });
    if (result.blocked) {
      setErrors([messageFor(result.error)]);
      return;
    }
    setErrors([]);
    onChange?.(result.nextImages, { type: 'restore', id });
    announce(english ? 'Kept existing photo in the approved product gallery.' : 'تم الإبقاء على الصورة في معرض الصنف المعتمد.', result.nextImages);
  }, [announce, english, images, maxImages, messageFor, onChange]);

  const handleDelete = useCallback((id) => {
    const result = removeImage(images, id);
    if (result.blocked) {
      setErrors([messageFor(result.error)]);
      return;
    }
    setErrors([]);
    onChange?.(result.nextImages, { type: 'remove', id, promotedId: result.promotedImage?.id ?? null });
    if (result.promotedImage) {
      const index = result.nextImages.findIndex((image) => image.id === result.promotedImage.id);
      const label = imageDisplayLabel(result.promotedImage, index, lang);
      announce(english
        ? <>Primary photo removed. "<bdi>{label}</bdi>" was automatically promoted to primary.</>
        : <>تم حذف الصورة الأساسية، وترقية "<bdi>{label}</bdi>" تلقائياً لتصبح الصورة الأساسية.</>, result.nextImages);
    } else {
      announce(english ? 'Photo removed from gallery.' : 'تمت إزالة الصورة من المعرض.', result.nextImages);
    }
  }, [announce, english, images, lang, messageFor, onChange]);

  const handleMove = useCallback((fromIndex, toIndex) => {
    setErrors([]);
    const next = moveImage(images, fromIndex, toIndex);
    onChange?.(next, { type: 'reorder', ids: next.map((image) => image.id) });
    announce(english
      ? `Updated photo order (#${fromIndex + 1} moved to #${toIndex + 1}).`
      : `تم تحديث ترتيب الصور (انتقلت الصورة من #${fromIndex + 1} إلى #${toIndex + 1}).`, next);
  }, [announce, english, images, onChange]);

  const handleDragEnd = useCallback((event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(active.id);
    const newIndex = ids.indexOf(over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const order = arrayMove(ids, oldIndex, newIndex);
    setErrors([]);
    const next = reorderImages(images, order);
    onChange?.(next, { type: 'reorder', ids: order });
    announce(english
      ? `Reordered photos (#${oldIndex + 1} to #${newIndex + 1}).`
      : `تمت إعادة ترتيب الصور (من #${oldIndex + 1} إلى #${newIndex + 1}).`, next);
  }, [announce, english, ids, images, onChange]);

  const galleryForLightbox = useMemo(
    () => images.map((image, index) => ({ ...image, alt: imageDisplayLabel(image, index, lang) })),
    [images, lang],
  );

  const shownStatus = shownErrors.length ? '' : notice || (status.count === activeCount ? status.text : '');

  return (
    <section className={styles.managerRoot} data-approved-theme="" aria-label={resolvedTitle} dir={english ? 'ltr' : 'rtl'} lang={lang}>
      <div className={styles.headerStrip}>
        <div className={styles.headerTitleGroup}>
          <h3 className={styles.headerTitle}>{resolvedTitle}</h3>
          <span className={`${styles.countPill} ${galleryFull ? styles.countPillFull : ''}`}>
            <bdi dir="ltr">{activeCount} / {maxImages}</bdi>
          </span>
        </div>
        {headerAside}
      </div>

      {shownErrors.length > 0 ? (
        <div className={styles.errorAlert} role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <div className={styles.alertMessages}>
            {shownErrors.map((message, index) => <p key={index}>{message}</p>)}
          </div>
          <button
            type="button"
            className={styles.alertDismiss}
            onClick={() => {
              setErrors([]);
              onDismissError?.();
            }}
            aria-label={english ? 'Dismiss alert' : 'إغلاق التنبيه'}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {shownStatus ? (
        <div className={styles.statusNote} role="status" aria-live="polite">
          <Info size={15} aria-hidden="true" />
          <span>{shownStatus}</span>
        </div>
      ) : null}

      <input
        ref={fileInputRef}
        id={inputId}
        type="file"
        multiple
        accept={GALLERY_ACCEPT}
        className={styles.hiddenInput}
        onChange={(event) => {
          processIncomingFiles(event.target.files);
          event.target.value = '';
        }}
        disabled={dropDisabled}
        tabIndex={-1}
        aria-hidden="true"
        aria-label={english ? 'Choose gallery images' : 'اختيار صور المعرض'}
      />

      <VariantAEditorialGrid
        confirmVariant={confirmVariant}
        images={images} ids={ids} activeCount={activeCount} maxImages={maxImages}
        lang={lang} readOnly={readOnly} busy={busy} sensors={sensors}
        isDropOver={isDropOver} dropDisabled={dropDisabled} dropHandlers={dropHandlers}
        onOpenPicker={handleOpenPicker} onDragEnd={handleDragEnd} onZoom={setZoomIndex}
        onSetPrimary={handleSetPrimary} onRestore={handleRestore} onMove={handleMove} onDelete={handleDelete}
      />

      {lightboxIndex !== null ? (
        <ImageLightbox
          english={english}
          src={galleryForLightbox[lightboxIndex].url}
          alt={galleryForLightbox[lightboxIndex].alt}
          title={productName
            ? (english ? <>Photo preview: <bdi>{productName}</bdi></> : <>معاينة صور: <bdi>{productName}</bdi></>)
            : (english ? 'Product Photo Preview' : 'معاينة صورة المنتج')}
          gallery={galleryForLightbox}
          activeIndex={lightboxIndex}
          onIndexChange={setZoomIndex}
          onClose={() => setZoomIndex(null)}
        />
      ) : null}
    </section>
  );
}
