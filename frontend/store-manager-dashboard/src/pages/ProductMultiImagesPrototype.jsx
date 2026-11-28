// Throwaway product image manager, retaining the selected A card grid for Issue #98.
import { memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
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
import PrototypeImageLightbox from './PrototypeImageLightbox.jsx';
import {
  MAX_PRODUCT_IMAGES,
  activeImagesCount,
  addFilesToImages,
  imageDisplayLabel,
  moveImage,
  nextAvailableSample,
  removeImage,
  restoreImageFromRemoval,
  setPrimaryImage,
} from './productMultiImagesPrototypeData.js';
import styles from './ProductMultiImagesPrototype.module.css';

/* ─── Variant A: Sortable Grid Card ──────────────────────── */
const VariantACard = memo(function VariantACard({
  image,
  index,
  total,
  activeTotal,
  lang,
  readOnly,
  onSetPrimary,
  onRestore,
  onMove,
  onDelete,
  onZoom,
}) {
  const isEn = lang === 'en';
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: image.id, disabled: readOnly });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const label = imageDisplayLabel(image, index, lang);
  const isAdded = image.reviewChange === 'added';
  const isRemoved = image.reviewChange === 'removed';
  const canDelete = isRemoved || activeTotal > 1;
  const EarlierIcon = isEn ? ChevronLeft : ChevronRight;
  const LaterIcon = isEn ? ChevronRight : ChevronLeft;

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={[
        styles.aCard,
        image.isPrimary ? styles.aCardPrimary : '',
        isRemoved ? styles.aCardRemoved : '',
        isDragging ? styles.draggingCard : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={isEn ? `Product photo ${index + 1}` : `صورة المنتج رقم ${index + 1}`}
    >
      <div className={styles.aThumbWrap}>
        <button
          type="button"
          className={styles.aThumbTrigger}
          onClick={() => onZoom(index)}
          aria-label={isEn ? `Zoom photo ${index + 1}: ${label}` : `تكبير الصورة ${index + 1}: ${label}`}
        >
          <img src={image.url} alt={label} className={styles.aThumb} draggable={false} />
        </button>

        {!readOnly && (
          <button
            type="button"
            className={styles.dragChip}
            aria-label={isEn ? `Drag to reorder photo ${index + 1}` : `اسحب لإعادة ترتيب الصورة ${index + 1}`}
            {...attributes}
            {...listeners}
          >
            <GripVertical size={15} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          className={styles.zoomChip}
          onClick={() => onZoom(index)}
          aria-label={isEn ? `Open full preview for photo ${index + 1}` : `معاينة مكبّرة للصورة ${index + 1}`}
          title={isEn ? 'Full preview' : 'تكبير الصورة'}
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>

        <div className={styles.aBadgeStack}>
          {image.isPrimary && !isRemoved && (
            <span className={styles.primaryBadge}>
              <Crown size={12} aria-hidden="true" />
              <span>{isEn ? 'Primary' : 'رئيسية'}</span>
            </span>
          )}
          {image.source === 'marketing_scene' && (
            <span className={styles.sceneBadge}>
              <Sparkles size={11} aria-hidden="true" />
              <span>{isEn ? 'Marketing Scene' : 'مشهد تسويقي'}</span>
            </span>
          )}
          {isAdded && (
            <span className={styles.addedBadge}>
              <Plus size={12} aria-hidden="true" />
              <span>{isEn ? 'Added' : 'مضافة'}</span>
            </span>
          )}
          {isRemoved && (
            <span className={styles.removedBadge}>
              <Trash2 size={12} aria-hidden="true" />
              <span>{isEn ? 'To Remove' : 'مطلوب حذفها'}</span>
            </span>
          )}
        </div>
      </div>

      <div className={styles.aCardBody}>
        <div className={styles.aMetaRow}>
          <span className={styles.orderBadge}>#{index + 1}</span>
          <span className={styles.fileName} title={label}>
            {label}
          </span>
          {!readOnly && !isRemoved && total > 1 && (
            <div className={styles.miniMoveGroup}>
              <button
                type="button"
                className={styles.miniIconBtn}
                disabled={index === 0}
                onClick={() => onMove(index, index - 1)}
                aria-label={isEn ? `Move photo ${index + 1} earlier` : `تقديم الصورة ${index + 1}`}
                title={isEn ? 'Move earlier' : 'تقديم'}
              >
                <EarlierIcon size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.miniIconBtn}
                disabled={index === total - 1}
                onClick={() => onMove(index, index + 1)}
                aria-label={isEn ? `Move photo ${index + 1} later` : `تأخير الصورة ${index + 1}`}
                title={isEn ? 'Move later' : 'تأخير'}
              >
                <LaterIcon size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {!readOnly && (
          <div className={styles.aActionsRow}>
            {isRemoved ? (
              <button
                type="button"
                className={styles.restoreBtn}
                onClick={() => onRestore?.(image.id)}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>{isEn ? 'Keep Photo' : 'إبقاء الصورة'}</span>
              </button>
            ) : image.isPrimary ? (
              <span className={styles.primaryActivePill}>
                <Check size={14} aria-hidden="true" />
                <span>{isEn ? 'Primary Photo' : 'الصورة الأساسية'}</span>
              </span>
            ) : (
              <button
                type="button"
                className={styles.setPrimaryBtn}
                onClick={() => onSetPrimary(image.id)}
              >
                <Crown size={14} aria-hidden="true" />
                <span>{isEn ? 'Set as Primary' : 'تعيين كرئيسية'}</span>
              </button>
            )}
            <button
              type="button"
              className={styles.deleteIconBtn}
              disabled={!canDelete}
              onClick={() => onDelete(image.id)}
              aria-label={
                isRemoved
                  ? (isEn ? `Discard removed photo ${index + 1} from draft` : `استبعاد الصورة ${index + 1} نهائياً`)
                  : canDelete
                    ? (isEn ? `Delete photo ${index + 1}` : `حذف الصورة ${index + 1}`)
                    : (isEn ? 'Cannot delete the only photo' : 'لا يمكن حذف الصورة الوحيدة')
              }
              title={
                isRemoved
                  ? (isEn ? 'Remove from draft' : 'استبعاد من المسودة')
                  : canDelete
                    ? (isEn ? 'Remove photo' : 'حذف الصورة')
                    : (isEn ? 'At least 1 photo is required' : 'يجب بقاء صورة واحدة على الأقل')
              }
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
});

export function VariantAEditorialGrid({
  images,
  activeCount,
  maxImages,
  lang,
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
  const ids = useMemo(() => images.map((img) => img.id), [images]);

  return (
    <div className={styles.variantRoot}>

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={ids} strategy={rectSortingStrategy}>
            <div className={styles.aGrid}>
              {images.map((image, idx) => (
                <VariantACard
                  key={image.id}
                  image={image}
                  index={idx}
                  total={images.length}
                  activeTotal={activeCount}
                  lang={lang}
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
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  role="button"
                  tabIndex={dropDisabled ? -1 : 0}
                  aria-disabled={dropDisabled}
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
                    {dropDisabled
                      ? (isEn ? `Gallery full (${maxImages} of ${maxImages})` : `اكتمل الحد الأقصى للصور (${maxImages} من ${maxImages})`)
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

/* ─── Main Multi-Image Manager Switcher Wrapper ──────────── */
export default function ProductMultiImagesPrototype({
  images = [],
  onChange,
  productName = '',
  lang = 'ar',
  title,
  readOnly = false,
  maxImages = MAX_PRODUCT_IMAGES,
  onNotice,
  showSandboxTools = true,
  onResetEmpty = null,
}) {
  const isEn = lang === 'en';
  const inputId = useId();
  const fileInputRef = useRef(null);
  const dragDepthRef = useRef(0);

  const [isDropOver, setIsDropOver] = useState(false);
  const [errors, setErrors] = useState([]);
  const [statusMessage, setStatusMessage] = useState('');
  const [zoomIndex, setZoomIndex] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const activeCount = activeImagesCount(images);
  const dropDisabled = readOnly || activeCount >= maxImages;
  const resolvedTitle = title || (isEn ? 'Product Photos' : 'صور المنتج');

  const notify = useCallback(
    (msg) => {
      setStatusMessage(msg);
      onNotice?.(msg);
    },
    [onNotice]
  );

  const processIncomingFiles = useCallback(
    (fileList) => {
      const files = Array.from(fileList || []);
      if (files.length === 0) return;
      const { nextImages, errors: nextErrors, addedCount } = addFilesToImages(images, files, lang);
      setErrors(nextErrors);
      if (addedCount > 0) {
        onChange?.(nextImages);
        const afterCount = activeImagesCount(nextImages);
        notify(
          isEn
            ? `Added ${addedCount} ${addedCount === 1 ? 'photo' : 'photos'} (${afterCount}/${maxImages}).`
            : `تمت إضافة ${addedCount === 1 ? 'صورة واحدة' : `${addedCount} صور`} (${afterCount}/${maxImages}).`
        );
      }
    },
    [images, lang, isEn, maxImages, onChange, notify]
  );

  const handleOpenPicker = useCallback(() => {
    if (!dropDisabled) fileInputRef.current?.click();
  }, [dropDisabled]);

  const handleInputChange = (event) => {
    processIncomingFiles(event.target.files);
    event.target.value = '';
  };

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
      dragDepthRef.current = 0;
      setIsDropOver(false);
      processIncomingFiles(event.dataTransfer?.files);
    },
  };

  const handleSetPrimary = useCallback(
    (id) => {
      setErrors([]);
      const next = setPrimaryImage(images, id);
      onChange?.(next);
      const targetIdx = next.findIndex((img) => img.id === id);
      const label = imageDisplayLabel(next[targetIdx], targetIdx, lang);
      notify(
        isEn
          ? `"${label}" is now the primary photo.`
          : `تم تعيين "${label}" كصورة أساسية للمنتج.`
      );
    },
    [images, lang, isEn, onChange, notify]
  );

  const handleRestore = useCallback(
    (id) => {
      const result = restoreImageFromRemoval(images, id, lang);
      if (result.blocked) {
        setErrors([result.message]);
        return;
      }
      setErrors([]);
      onChange?.(result.nextImages);
      notify(
        isEn
          ? 'Kept existing photo in the approved product gallery.'
          : 'تم الإبقاء على الصورة في معرض الصنف المعتمد.'
      );
    },
    [images, lang, isEn, onChange, notify]
  );

  const handleDelete = useCallback(
    (id) => {
      const result = removeImage(images, id, lang);
      if (result.blocked) {
        setErrors([result.message]);
        return;
      }
      setErrors([]);
      onChange?.(result.nextImages);
      if (result.notice) notify(result.notice);
    },
    [images, lang, onChange, notify]
  );

  const handleMove = useCallback(
    (fromIdx, toIdx) => {
      setErrors([]);
      const next = moveImage(images, fromIdx, toIdx);
      onChange?.(next);
      notify(
        isEn
          ? `Updated photo order (#${fromIdx + 1} moved to #${toIdx + 1}).`
          : `تم تحديث ترتيب الصور (انتقلت الصورة من #${fromIdx + 1} إلى #${toIdx + 1}).`
      );
    },
    [images, isEn, onChange, notify]
  );

  const handleDragEnd = useCallback(
    (event) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIndex = images.findIndex((img) => img.id === active.id);
      const newIndex = images.findIndex((img) => img.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;
      const reordered = arrayMove(images, oldIndex, newIndex).map((img, idx) => ({
        ...img,
        sortOrder: idx,
      }));
      setErrors([]);
      onChange?.(reordered);
      notify(
        isEn
          ? `Reordered photos (#${oldIndex + 1} to #${newIndex + 1}).`
          : `تمت إعادة ترتيب الصور (من #${oldIndex + 1} إلى #${newIndex + 1}).`
      );
    },
    [images, isEn, onChange, notify]
  );

  function addSamplePhoto() {
    const sample = nextAvailableSample(images);
    processIncomingFiles([
      {
        name: sample.nameAr,
        nameAr: sample.nameAr,
        nameEn: sample.nameEn,
        type: sample.type,
        size: sample.size,
        _sampleUrl: sample.url,
      },
    ]);
  }

  function simulateUnsupportedFile() {
    processIncomingFiles([
      {
        name: 'sketch-vector.svg',
        type: 'image/svg+xml',
        size: 42000,
      },
    ]);
  }

  function simulateOversizedFile() {
    processIncomingFiles([
      {
        name: 'studio-raw-photo.png',
        type: 'image/png',
        size: 6.4 * 1024 * 1024,
      },
    ]);
  }

  const galleryForLightbox = useMemo(
    () =>
      images.map((img, idx) => ({
        ...img,
        alt: imageDisplayLabel(img, idx, lang),
      })),
    [images, lang]
  );

  const sharedVariantProps = {
    images,
    activeCount,
    maxImages,
    lang,
    readOnly,
    isDropOver,
    dropDisabled,
    onOpenPicker: handleOpenPicker,
    dropHandlers,
    onSetPrimary: handleSetPrimary,
    onRestore: handleRestore,
    onMove: handleMove,
    onDelete: handleDelete,
    onZoom: (idx) => setZoomIndex(idx),
    sensors,
    onDragEnd: handleDragEnd,
  };

  return (
    <section
      className={styles.managerRoot}
      aria-label={resolvedTitle}
      dir={isEn ? 'ltr' : 'rtl'}
    >
      <div className={styles.headerStrip}>
        <div className={styles.headerTitleGroup}>
          <h3 className={styles.headerTitle}>{resolvedTitle}</h3>
          <span
            dir="ltr"
            className={`${styles.countPill} ${activeCount >= maxImages ? styles.countPillFull : ''}`}
          >
            {activeCount} / {maxImages}
          </span>
        </div>

        {!readOnly && showSandboxTools && (
          <div className={styles.sandboxTools}>
            <button
              type="button"
              className={styles.sandboxBtn}
              onClick={addSamplePhoto}
            >
              <Plus size={13} aria-hidden="true" />
              <span>{isEn ? 'Add Sample Photo' : 'إضافة صورة نموذجية'}</span>
            </button>
            <button
              type="button"
              className={styles.sandboxBtnMuted}
              onClick={simulateUnsupportedFile}
            >
              <span>{isEn ? 'Test Bad Format' : 'تجربة صيغة مرفوضة'}</span>
            </button>
            <button
              type="button"
              className={styles.sandboxBtnMuted}
              onClick={simulateOversizedFile}
            >
              <span>{isEn ? 'Test >5MB' : 'تجربة حجم > 5MB'}</span>
            </button>
            {onResetEmpty && images.length > 0 && (
              <button
                type="button"
                className={styles.sandboxBtnMuted}
                onClick={() => {
                  setErrors([]);
                  setStatusMessage('');
                  onResetEmpty();
                }}
              >
                <span>{isEn ? 'Start Empty (0/5)' : 'بدء من 0 صور'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {errors.length > 0 && (
        <div className={styles.errorAlert} role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <div className={styles.alertMessages}>
            {errors.map((err, i) => (
              <p key={i}>{err}</p>
            ))}
          </div>
          <button
            type="button"
            className={styles.alertDismiss}
            onClick={() => setErrors([])}
            aria-label={isEn ? 'Dismiss alert' : 'إغلاق التنبيه'}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {statusMessage && (
        <div className={styles.statusNote} role="status" aria-live="polite">
          <Info size={15} aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      <input
        ref={fileInputRef}
        id={inputId}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className={styles.hiddenInput}
        onChange={handleInputChange}
        disabled={dropDisabled}
        tabIndex={-1}
        aria-hidden="true"
      />

      <VariantAEditorialGrid {...sharedVariantProps} />

      {zoomIndex !== null && galleryForLightbox[zoomIndex] && (
        <PrototypeImageLightbox
          lang={lang}
          src={galleryForLightbox[zoomIndex].url}
          alt={galleryForLightbox[zoomIndex].alt}
          title={
            productName
              ? (isEn ? `Photo preview: ${productName}` : `معاينة صور: ${productName}`)
              : (isEn ? 'Product Photo Preview' : 'معاينة صورة المنتج')
          }
          gallery={galleryForLightbox}
          activeIndex={zoomIndex}
          onIndexChange={setZoomIndex}
          onClose={() => setZoomIndex(null)}
        />
      )}
    </section>
  );
}
