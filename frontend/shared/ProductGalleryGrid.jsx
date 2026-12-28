// Product gallery manager, ported from the approved #98 prototype design A
// (`prototype/product-multi-images` @ e13c4f18, ProductMultiImagesPrototype.jsx) without the
// sandbox tools. One card grid for add, edit and review: upload card last, lightbox, desktop
// pointer drag, position menu (the keyboard way to reorder), primary badge/pill, «تعيين كرئيسية» in
// place, delete with promotion, «مضافة» / «مطلوب حذفها» badges and «إبقاء الصورة».
import { inlineValue } from './inlineValue.jsx';
import { countWords } from './countWords.mjs';
import { GalleryModeContext } from './galleryModeContext.js';
import { memo, useContext, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertCircle,
  Check,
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
import { focusWasLost } from './focusWasLost.js';
import styles from './ProductGalleryGrid.module.css';

function MoveHandle({ index, total, english, busy, onMove, setActivatorNodeRef, listeners }) {
  const [open, setOpen] = useState(false);
  const handle = useRef(null);
  const restoreAfterMove = useRef(false);
  const menuId = useId();
  const label = english ? 'Move to position' : 'انقل إلى المكان';

  // Saving temporarily disables the handle, which can move keyboard focus to the body.
  useEffect(() => {
    if (busy || !restoreAfterMove.current) return;
    restoreAfterMove.current = false;
    if (focusWasLost()) handle.current?.focus();
  }, [busy]);

  function close() {
    setOpen(false);
    handle.current?.focus({ preventScroll: true });
  }

  function navigate(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    const items = event.currentTarget.querySelectorAll('[role="menuitemradio"]');
    const current = Array.from(items).indexOf(event.target);
    const step = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: english ? -1 : 1, ArrowRight: english ? 1 : -1 }[event.key];
    const target = { Home: 0, End: total - 1 }[event.key] ?? (step ? (current + step + total) % total : undefined);
    if (target === undefined) return;
    event.preventDefault();
    items[target].focus();
  }

  return (
    <div onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button
        ref={(node) => { handle.current = node; setActivatorNodeRef(node); }}
        type="button"
        className={styles.dragChip}
        aria-label={english ? `Move photo ${index + 1} of ${total}` : `نقل الصورة ${index + 1} من ${total}`}
        title={label}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        disabled={busy || total < 2}
        onPointerDown={listeners?.onPointerDown}
        onClick={() => setOpen(!open)}
      >
        <GripVertical size={15} aria-hidden="true" />
      </button>
      {open && (
        <div className={styles.positionMenu} id={menuId} role="menu" aria-label={label} aria-orientation="horizontal" onKeyDown={navigate}>
          {Array.from({ length: total }, (_, position) => (
            <button type="button" key={position} role="menuitemradio" aria-checked={position === index}
              tabIndex={-1} autoFocus={position === index} disabled={busy}
              onClick={() => {
                close();
                if (position === index) return;
                restoreAfterMove.current = true;
                onMove(index, position);
              }}>
              {position + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const VariantACard = memo(function VariantACard({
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
  const { listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({
    id: image.id,
    disabled: readOnly || busy,
  });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const lang = english ? 'en' : 'ar';
  const label = imageDisplayLabel(image, index, lang);
  const isAdded = image.reviewChange === 'added';
  const isRemoved = image.reviewChange === 'removed';
  const canDelete = isRemoved ? !image.keepOnRemove : activeTotal > 1;
  const mode = useContext(GalleryModeContext);
  const savedPhoto = image.productImageId != null && !image.keepOnRemove && !isRemoved;
  const asksBeforeDelete = mode !== 'direct' || savedPhoto;
  const [confirming, setConfirming] = useState(false);
  const deleting = useRef(false);
  const deleteButtonRef = useRef(null);
  const focusOnMount = useCallback((node) => node?.focus({ preventScroll: true }), []);

  function cancelDelete() {
    setConfirming(false);
    deleteButtonRef.current?.focus({ preventScroll: true });
  }

  async function confirmDelete(event) {
    if (busy || deleting.current) return;
    deleting.current = true;
    // Keep Escape inside the confirmation while its buttons are disabled.
    event.currentTarget.closest('[role="group"]').focus({ preventScroll: true });
    try {
      await onDelete(image.id, index);
    } finally {
      deleting.current = false;
      setConfirming(false);
    }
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
          <MoveHandle index={index} total={total} english={english} busy={busy} onMove={onMove}
            setActivatorNodeRef={setActivatorNodeRef} listeners={listeners} />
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
        {!readOnly && confirming && (
          <div
            className={styles.confirmOverlay}
            onBlur={(event) => {
              if (deleting.current || event.currentTarget.contains(event.relatedTarget)) return;
              if (event.currentTarget.closest('[role="dialog"]').contains(event.relatedTarget)) setConfirming(false);
              else cancelDelete();
            }}
            role="group"
            tabIndex={-1}
            dir={english ? 'ltr' : 'rtl'}
            aria-label={english ? `Confirm deleting photo ${index + 1}` : `تأكيد حذف الصورة ${index + 1}`}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                // The confirmation closes, not the window around the gallery.
                event.stopPropagation();
                if (!deleting.current) cancelDelete();
              }
            }}
          >
            <p className={styles.deleteConfirmText}>
              {mode === 'direct'
                ? (english ? `Permanently delete photo ${index + 1} from the gallery?` : `حذف الصورة ${index + 1} من المعرض نهائياً؟`)
                : image.keepOnRemove
                  ? (english ? `Request removal of photo ${index + 1} on approval?` : `طلب حذف الصورة ${index + 1} عند اعتماد التعديل؟`)
                  : (english ? `Remove photo ${index + 1} from this draft?` : `حذف الصورة ${index + 1} من المسودة؟`)}
            </p>
            <div className={styles.deleteConfirmActions}>
              <button
                type="button"
                className={styles.deleteConfirmBtn}
                disabled={busy}
                aria-busy={busy}
                onClick={confirmDelete}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>{mode === 'branch' && image.keepOnRemove
                  ? (english ? 'Request removal' : 'طلب الحذف')
                  : (english ? 'Delete' : 'حذف')}</span>
              </button>
              <button type="button" ref={focusOnMount} disabled={busy} className={styles.deleteCancelBtn} onClick={cancelDelete}>
                {english ? 'Cancel' : 'إلغاء'}
              </button>
            </div>
          </div>
        )}
        {!readOnly ? (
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
              ref={deleteButtonRef}
              type="button"
              className={styles.deleteIconBtn}
              disabled={busy || !canDelete}
              onClick={() => asksBeforeDelete ? setConfirming(true) : onDelete(image.id, index)}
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
  const gridRef = useRef(null);
  const focusAfterDelete = useRef(null);
  const [deleteSettled, setDeleteSettled] = useState(0);
  const remaining = Math.max(0, maxImages - activeCount);

  // A deleted card unmounts with its focused control, and a refused one keeps its buttons
  // disabled until the save ends. Once the gallery is idle, focus the delete button now in the
  // deleted card's place (the same card after a refusal), or the nearest enabled control.
  const deleteFromCard = useCallback(async (id, index) => {
    try {
      return await onDelete(id);
    } finally {
      focusAfterDelete.current = { id, index };
      setDeleteSettled((count) => count + 1);
    }
  }, [onDelete]);

  useEffect(() => {
    const request = focusAfterDelete.current;
    const grid = gridRef.current;
    if (!request || busy || !grid) return;
    focusAfterDelete.current = null;
    const active = document.activeElement;
    if (!focusWasLost() && !grid.contains(active)) return;
    const cards = Array.from(grid.children).filter((node) => node.tagName === 'ARTICLE');
    const kept = images.findIndex((image) => image.id === request.id);
    const card = cards[kept >= 0 ? kept : Math.min(request.index, cards.length - 1)];
    const controls = Array.from(grid.querySelectorAll('button, [role="button"]'))
      // Not the menu or the question inside a card. The window around the gallery may be in a group of its own.
      .filter((node) => !grid.contains(node.closest('[role="group"]')));
    const anchor = card ? controls.indexOf(card.querySelector(`.${styles.deleteIconBtn}`)) : controls.length - 1;
    const enabled = (node) => node && !node.disabled && node.getAttribute('aria-disabled') !== 'true';
    for (let distance = 0; distance < controls.length; distance += 1) {
      const target = [controls[anchor - distance], controls[anchor + distance]].find(enabled);
      if (target) {
        target.focus({ preventScroll: true });
        return;
      }
    }
  }, [busy, deleteSettled, images]);

  const galleryFull = activeCount >= maxImages;
  const fullLabel = isEn ? `Gallery full (${maxImages} of ${maxImages})` : `اكتمل الحد الأقصى للصور (${maxImages} من ${maxImages})`;

  return (
    <div className={styles.variantRoot}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <div className={styles.aGrid} ref={gridRef}>
            {images.map((image, idx) => (
              <VariantACard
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
                onDelete={deleteFromCard}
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
                aria-label={galleryFull ? fullLabel : isEn ? 'Upload product photos by dragging or clicking' : 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار'}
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
                    ? fullLabel
                    : busy
                      ? (isEn ? 'Saving photos…' : 'جارٍ حفظ الصور…')
                      : (isEn ? 'Drag photos here or click to upload' : 'اسحب الصور هنا أو انقر للاختيار')}
                </strong>
                <small className={styles.aDropMeta}>
                  {isEn
                    ? `JPEG, PNG, WebP · max 5 MB each · ${remaining} of ${maxImages} slots left`
                    : `JPEG · PNG · WebP · حد أقصى 5\u00A0MB · متبقّي ${remaining} من ${maxImages}`}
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
 * `{ type: 'add', files, added }`, `{ type: 'set-primary', id }`, `{ type: 'remove', id }`,
 * `{ type: 'restore', id }` or `{ type: 'reorder', ids }`. Draft and proposal editors keep
 * `nextImages`; the live editor returns the server's gallery or false on failure.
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
  // Drafts change locally. A live edit resolves to false on failure, even if a reload
  // happens to return the same number of photos as the edit would have left.
  const change = useCallback(async (next, action, text) => {
    setStatus({ text: '', count: 0 });
    const saved = await onChange?.(next, action);
    if (saved === false) return;
    const savedImages = Array.isArray(saved) ? saved : null;
    setStatus({
      text: typeof text === 'function' ? text(savedImages) : text,
      count: activeImagesCount(savedImages ?? next),
    });
  }, [onChange]);
  const [zoomIndex, setZoomIndex] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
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
      const addedFiles = result.added.map((image) => image.file);
      const afterCount = activeImagesCount(result.nextImages);
      void change(result.nextImages, { type: 'add', files: addedFiles, added: result.added }, english
        ? `Added ${countWords('photo', result.addedCount, 'en')} (${afterCount}/${maxImages}).`
        : `تمت إضافة ${countWords('photo', result.addedCount, 'ar', { afterPreposition: true })} (${afterCount}/${maxImages}).`);
    }
  }, [addedChange, change, english, images, maxImages, messageFor]);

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
    const index = next.findIndex((image) => image.id === id);
    const label = imageDisplayLabel(next[index], index, lang);
    return change(next, { type: 'set-primary', id }, english
      ? <>"<bdi>{label}</bdi>" is now the primary photo.</>
      : <>تم تعيين "<bdi>{label}</bdi>" كصورة أساسية للمنتج.</>);
  }, [change, english, images, lang]);

  const handleRestore = useCallback((id) => {
    const result = restoreImageFromRemoval(images, id, { maxImages });
    if (result.blocked) {
      setErrors([messageFor(result.error)]);
      return;
    }
    setErrors([]);
    return change(result.nextImages, { type: 'restore', id }, english
      ? 'Kept existing photo in the approved product gallery.'
      : 'تم الإبقاء على الصورة في معرض المنتج المعتمد.');
  }, [change, english, images, maxImages, messageFor]);

  const handleDelete = useCallback((id) => {
    const result = removeImage(images, id);
    if (result.blocked) {
      setErrors([messageFor(result.error)]);
      return;
    }
    setErrors([]);
    return change(result.nextImages, { type: 'remove', id }, (savedImages) => {
      const gallery = savedImages ?? result.nextImages;
      const index = gallery.findIndex((image) => image.isPrimary);
      if (!result.promotedImage || index < 0) {
        return english ? 'Photo removed from gallery.' : 'تمت إزالة الصورة من المعرض.';
      }
      const label = imageDisplayLabel(gallery[index], index, lang);
      if (!savedImages) {
        return english
          ? <>Primary photo removed. "<bdi>{label}</bdi>" was automatically promoted to primary.</>
          : <>تم حذف الصورة الأساسية، وترقية "<bdi>{label}</bdi>" تلقائياً لتصبح الصورة الأساسية.</>;
      }
      return english
        ? <>Photo removed. "<bdi>{label}</bdi>" is now the primary photo.</>
        : <>تم حذف الصورة. الصورة الأساسية الآن هي "<bdi>{label}</bdi>".</>;
    });
  }, [change, english, images, lang, messageFor]);

  const handleMove = useCallback((fromIndex, toIndex) => {
    setErrors([]);
    const next = moveImage(images, fromIndex, toIndex);
    return change(next, { type: 'reorder', ids: next.map((image) => image.id) }, english
      ? `Updated photo order (#${fromIndex + 1} moved to #${toIndex + 1}).`
      : `تم تحديث ترتيب الصور (انتقلت الصورة من #${fromIndex + 1} إلى #${toIndex + 1}).`);
  }, [change, english, images]);

  const handleDragEnd = useCallback((event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(active.id);
    const newIndex = ids.indexOf(over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const order = arrayMove(ids, oldIndex, newIndex);
    setErrors([]);
    const next = reorderImages(images, order);
    return change(next, { type: 'reorder', ids: order }, english
      ? `Reordered photos (#${oldIndex + 1} to #${newIndex + 1}).`
      : `تمت إعادة ترتيب الصور (من #${oldIndex + 1} إلى #${newIndex + 1}).`);
  }, [change, english, ids, images]);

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
