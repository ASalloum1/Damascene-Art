import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  GripVertical,
  Maximize2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuthPreferences } from './authPreferencesContext.js';
import styles from './ProductGalleryGrid.module.css';

function GalleryCard({
  image,
  index,
  count,
  activeCount,
  english,
  busy,
  primaryPinned,
  onMakePrimary,
  onRestore,
  onDelete,
  onMove,
  onZoom,
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: String(image.id),
    disabled: busy || image.orderLocked || (primaryPinned && image.isPrimary),
  });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const EarlierIcon = english ? ChevronLeft : ChevronRight;
  const LaterIcon = english ? ChevronRight : ChevronLeft;
  const canDelete = image.removed || activeCount > 1;

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`${styles.card} ${image.isPrimary ? styles.cardPrimary : ''} ${image.removed ? styles.cardRemoved : ''} ${isDragging ? styles.dragging : ''}`}
      aria-label={english ? `Product photo ${index + 1}` : `صورة المنتج رقم ${index + 1}`}
    >
      <div className={styles.thumbWrap}>
        <button
          type="button"
          className={styles.thumbTrigger}
          onClick={() => onZoom(String(image.id))}
          aria-label={english ? `Zoom photo ${index + 1}: ${image.label}` : `تكبير الصورة ${index + 1}: ${image.label}`}
        >
          {image.url ? <img src={image.url} alt={image.label} className={styles.thumb} draggable="false" /> : null}
        </button>
          {!image.orderLocked && !image.removed ? (
          <button
            type="button"
            className={styles.dragChip}
            aria-label={english ? `Drag to reorder photo ${index + 1}` : `اسحب لإعادة ترتيب الصورة ${index + 1}`}
            title={english ? 'Drag to reorder' : 'اسحب لإعادة الترتيب'}
            disabled={busy || (primaryPinned && image.isPrimary)}
            {...attributes}
            {...listeners}
          >
            <GripVertical size={15} aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          className={styles.zoomChip}
          onClick={() => onZoom(String(image.id))}
          aria-label={english ? `Open full preview for photo ${index + 1}` : `معاينة مكبّرة للصورة ${index + 1}`}
          title={english ? 'Full preview' : 'تكبير الصورة'}
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>
        <div className={styles.badgeStack}>
          {image.isPrimary && !image.removed ? <span className={styles.primaryBadge}><Crown size={12} aria-hidden="true" />{english ? 'Primary' : 'رئيسية'}</span> : null}
          {image.source === 'marketing_scene' ? <span className={styles.sceneBadge}><Sparkles size={11} aria-hidden="true" />{english ? 'Marketing Scene' : 'مشهد تسويقي'}</span> : null}
          {image.added ? <span className={styles.addedBadge}><Plus size={12} aria-hidden="true" />{english ? 'Added' : 'مضافة'}</span> : null}
          {image.removed ? <span className={styles.removedBadge}><Trash2 size={12} aria-hidden="true" />{english ? 'To Remove' : 'مطلوب حذفها'}</span> : null}
        </div>
      </div>

      <div className={styles.cardBody}>
        <div className={styles.metaRow}>
          <span className={styles.orderBadge}>#{index + 1}</span>
          <span className={styles.fileName} title={image.label}>{image.label}</span>
          <div className={styles.moveGroup}>
            {!image.orderLocked ? (
              <>
                <button
                  type="button"
                  className={styles.moveButton}
                  disabled={busy || index === 0 || (primaryPinned && index === 1)}
                  onClick={() => onMove(index, index - 1)}
                  aria-label={english ? `Move photo ${index + 1} earlier` : `تقديم الصورة ${index + 1}`}
                  title={english ? 'Move earlier' : 'تقديم'}
                ><EarlierIcon size={14} aria-hidden="true" /></button>
                <button
                  type="button"
                  className={styles.moveButton}
                  disabled={busy || index === count - 1 || (primaryPinned && index === 0)}
                  onClick={() => onMove(index, index + 1)}
                  aria-label={english ? `Move photo ${index + 1} later` : `تأخير الصورة ${index + 1}`}
                  title={english ? 'Move later' : 'تأخير'}
                ><LaterIcon size={14} aria-hidden="true" /></button>
              </>
            ) : null}
          </div>
        </div>

        <div className={styles.actionsRow}>
          {image.removed ? (
            <button type="button" className={styles.restoreButton} disabled={busy} onClick={() => onRestore(image.id)}>
              <RotateCcw size={14} aria-hidden="true" /><span>{english ? 'Keep Photo' : 'إبقاء الصورة'}</span>
            </button>
          ) : image.isPrimary ? (
            <span className={styles.primaryPill}><Check size={14} aria-hidden="true" /><span>{english ? 'Primary Photo' : 'الصورة الأساسية'}</span></span>
          ) : (
            <button type="button" className={styles.setPrimaryButton} disabled={busy} onClick={() => onMakePrimary(image.id)}>
              <Crown size={14} aria-hidden="true" /><span>{english ? 'Set as Primary' : 'تعيين كرئيسية'}</span>
            </button>
          )}
          <button
            type="button"
            className={styles.deleteButton}
            disabled={busy || !canDelete}
            onClick={() => onDelete(image.id)}
            aria-label={image.removed
              ? (english ? `Discard removed photo ${index + 1} from draft` : `استبعاد الصورة ${index + 1} نهائياً`)
              : canDelete
                ? (english ? `Delete photo ${index + 1}` : `حذف الصورة ${index + 1}`)
                : (english ? 'Cannot delete the only photo' : 'لا يمكن حذف الصورة الوحيدة')}
            title={image.removed
              ? (english ? 'Remove from draft' : 'استبعاد من المسودة')
              : canDelete
                ? (english ? 'Remove photo' : 'حذف الصورة')
                : (english ? 'At least 1 photo is required' : 'يجب بقاء صورة واحدة على الأقل')}
          ><Trash2 size={15} aria-hidden="true" /></button>
        </div>
      </div>
    </li>
  );
}

export function GalleryLightbox({ images, imageId, onClose, onSelect, english, title }) {
  const closeButtonRef = useRef(null);
  const currentIndex = images.findIndex((image) => String(image.id) === imageId);
  const image = images[currentIndex];
  const galleryRef = useRef(images);
  const indexRef = useRef(currentIndex);
  const selectRef = useRef(onSelect);
  const closeRef = useRef(onClose);

  useEffect(() => {
    galleryRef.current = images;
    indexRef.current = currentIndex;
    selectRef.current = onSelect;
    closeRef.current = onClose;
  }, [currentIndex, images, onClose, onSelect]);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    closeButtonRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current?.();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const gallery = galleryRef.current;
        if (gallery.length < 2) return;
        event.preventDefault();
        event.stopPropagation();
        const forward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
        const nextIndex = (indexRef.current + (forward ? 1 : -1) + gallery.length) % gallery.length;
        selectRef.current?.(String(gallery[nextIndex].id));
      } else if (event.key === 'Tab') {
        const dialog = closeButtonRef.current?.closest('[role="dialog"]');
        const buttons = dialog ? Array.from(dialog.querySelectorAll('button:not([disabled])')) : [];
        const index = buttons.indexOf(document.activeElement);
        const next = event.shiftKey ? (index <= 0 ? buttons.length - 1 : index - 1) : (index + 1) % buttons.length;
        event.preventDefault();
        buttons[next]?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus();
    };
  }, [english]);

  if (!image) return null;
  const PreviousIcon = english ? ChevronLeft : ChevronRight;
  const NextIcon = english ? ChevronRight : ChevronLeft;

  return createPortal(
    <div className={styles.lightboxBackdrop} dir={english ? 'ltr' : 'rtl'} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={styles.lightboxDialog} role="dialog" aria-modal="true" aria-label={english ? 'Product photo preview' : 'معاينة صور المنتج'}>
        <header className={styles.lightboxHeader}>
          <div className={styles.lightboxTitle}>
            <h2>{title}</h2>
            {image.isPrimary ? <span className={styles.lightboxPrimary}><Crown size={12} aria-hidden="true" />{english ? 'Primary' : 'رئيسية'}</span> : null}
            {image.source === 'marketing_scene' ? <span className={styles.lightboxScene}><Sparkles size={12} aria-hidden="true" />{english ? 'Marketing Scene' : 'مشهد تسويقي'}</span> : null}
          </div>
          <button ref={closeButtonRef} type="button" className={styles.lightboxClose} onClick={onClose} aria-label={english ? 'Close preview' : 'إغلاق المعاينة'}><X size={19} aria-hidden="true" /></button>
        </header>
        <div className={styles.lightboxStage}>
          {images.length > 1 ? <button type="button" className={`${styles.lightboxNav} ${styles.lightboxPrev}`} onClick={() => onSelect(String(images[(currentIndex - 1 + images.length) % images.length].id))} aria-label={english ? 'Previous photo' : 'الصورة السابقة'}><PreviousIcon size={20} aria-hidden="true" /></button> : null}
          <img src={image.url} alt={image.label} />
          {images.length > 1 ? <button type="button" className={`${styles.lightboxNav} ${styles.lightboxNext}`} onClick={() => onSelect(String(images[(currentIndex + 1) % images.length].id))} aria-label={english ? 'Next photo' : 'الصورة التالية'}><NextIcon size={20} aria-hidden="true" /></button> : null}
        </div>
        <footer className={styles.lightboxFooter}>
          <p className={styles.lightboxCaption}>{currentIndex + 1} / {images.length} · {image.label}</p>
          {images.length > 1 ? <div className={styles.lightboxThumbs} aria-label={english ? 'Gallery thumbnails' : 'صور المعرض'}>
            {images.map((entry, index) => <button key={entry.id} type="button" className={`${styles.lightboxThumb} ${index === currentIndex ? styles.lightboxThumbActive : ''}`} aria-label={english ? `View photo ${index + 1}` : `عرض الصورة ${index + 1}`} aria-pressed={index === currentIndex} onClick={() => onSelect(String(entry.id))}><img src={entry.url} alt="" /></button>)}
          </div> : null}
        </footer>
      </section>
    </div>,
    document.body,
  );
}

export default function ProductGalleryGrid({
  images,
  english,
  busy = false,
  uploadDisabled = false,
  primaryPinned = false,
  title,
  onFiles,
  onMakePrimary,
  onRestore,
  onDelete,
  onMove,
  onReorder,
}) {
  const { preferences } = useAuthPreferences();
  const inputRef = useRef(null);
  const dragDepth = useRef(0);
  const [dropOver, setDropOver] = useState(false);
  const [lightboxId, setLightboxId] = useState(null);
  const maxImages = 5;
  const activeCount = images.filter((image) => !image.removed).length;
  const disabled = busy || uploadDisabled || activeCount >= maxImages;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    if (lightboxId && !images.some((image) => String(image.id) === lightboxId)) setLightboxId(null);
  }, [images, lightboxId]);

  function receiveFiles(files) {
    if (!disabled && files?.length) onFiles?.(Array.from(files));
  }

  function moveTo(ids, from, to) {
    const primaryId = images.find((image) => image.isPrimary && !image.removed)?.id;
    const requested = arrayMove(ids, from, to);
    const order = primaryPinned && primaryId != null
      ? [String(primaryId), ...requested.filter((id) => id !== String(primaryId))]
      : requested;
    onReorder?.(order);
  }

  function handleDragEnd(event) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    if (primaryPinned && (String(active.id) === String(images.find((image) => image.isPrimary)?.id) || String(over.id) === String(images.find((image) => image.isPrimary)?.id))) return;
    const ids = images.map((image) => String(image.id));
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) moveTo(ids, from, to);
  }

  const lightboxImages = images.filter((image) => image.url).map((image) => ({ ...image, label: image.label || title }));

  return (
    <div className={styles.root} data-auth-theme={preferences.theme}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={images.map((image) => String(image.id))} strategy={rectSortingStrategy}>
          <ol className={styles.grid} aria-label={english ? 'Product photo gallery' : 'معرض صور المنتج'}>
            {images.map((image, index) => <GalleryCard
              key={image.id}
              image={image}
              index={index}
              count={images.length}
              activeCount={activeCount}
              english={english}
              busy={busy}
              primaryPinned={primaryPinned}
              onMakePrimary={onMakePrimary}
              onRestore={onRestore}
              onDelete={onDelete}
              onMove={onMove}
              onZoom={setLightboxId}
            />)}
            {onFiles ? <li className={styles.uploadCell}>
              <label
                className={`${styles.dropZone} ${dropOver ? styles.dropZoneOver : ''} ${disabled ? styles.dropZoneDisabled : ''}`}
                aria-disabled={disabled}
                onDragEnter={(event) => {
                  if (disabled) return;
                  event.preventDefault();
                  dragDepth.current += 1;
                  setDropOver(true);
                }}
                onDragOver={(event) => {
                  if (disabled) return;
                  event.preventDefault();
                  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
                }}
                onDragLeave={(event) => {
                  if (disabled) return;
                  event.preventDefault();
                  dragDepth.current = Math.max(0, dragDepth.current - 1);
                  if (!dragDepth.current) setDropOver(false);
                }}
                onDrop={(event) => {
                  if (disabled) return;
                  event.preventDefault();
                  event.stopPropagation();
                  dragDepth.current = 0;
                  setDropOver(false);
                  receiveFiles(event.dataTransfer?.files);
                }}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={disabled}
                  aria-label={english ? 'Choose gallery images' : 'اختيار صور المعرض'}
                  onChange={(event) => {
                    receiveFiles(event.currentTarget.files);
                    event.currentTarget.value = '';
                  }}
                />
                <span className={styles.dropIcon}><Upload size={22} aria-hidden="true" /></span>
                <strong className={styles.dropTitle}>{disabled ? (english ? `Gallery full (${maxImages} of ${maxImages})` : `اكتمل الحد الأقصى للصور (${maxImages} من ${maxImages})`) : (english ? 'Drag photos here or click to upload' : 'اسحب الصور هنا أو انقر للاختيار')}</strong>
                <small className={styles.dropMeta}>{english ? `JPEG, PNG, WebP · max 5 MB each · ${maxImages - activeCount} of ${maxImages} slots left` : `JPEG · PNG · WebP · حد أقصى 5 MB · متبقّي ${maxImages - activeCount} من ${maxImages}`}</small>
                {!disabled ? <span className={styles.dropCta}><Plus size={14} aria-hidden="true" />{english ? 'Choose Photos' : 'اختيار ملفات'}</span> : null}
              </label>
            </li> : null}
          </ol>
        </SortableContext>
      </DndContext>
      {lightboxId ? <GalleryLightbox images={lightboxImages} imageId={lightboxId} onClose={() => setLightboxId(null)} onSelect={setLightboxId} english={english} title={english ? 'Product Photos' : 'صور المنتج'} /> : null}
    </div>
  );
}
