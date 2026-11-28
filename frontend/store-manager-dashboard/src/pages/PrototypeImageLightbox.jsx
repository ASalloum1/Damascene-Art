import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Crown, Sparkles, X } from 'lucide-react';
import styles from './PrototypeImageLightbox.module.css';

export default function PrototypeImageLightbox({
  src,
  alt,
  title,
  onClose,
  lang = 'ar',
  gallery = null,
  activeIndex = 0,
  onIndexChange = null,
}) {
  const isEn = lang === 'en';
  const titleId = useId();
  const closeButtonRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const galleryRef = useRef(gallery);
  const activeIndexRef = useRef(activeIndex);
  const onIndexChangeRef = useRef(onIndexChange);

  useEffect(() => {
    onCloseRef.current = onClose;
    galleryRef.current = gallery;
    activeIndexRef.current = activeIndex;
    onIndexChangeRef.current = onIndexChange;
  }, [onClose, gallery, activeIndex, onIndexChange]);

  const hasGallery = Array.isArray(gallery) && gallery.length > 1;
  const currentItem = hasGallery ? gallery[Math.min(Math.max(0, activeIndex), gallery.length - 1)] : null;
  const resolvedSrc = currentItem?.url || currentItem?.src || src;
  const resolvedAlt = currentItem?.alt || currentItem?.name || alt;

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    closeButtonRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current?.();
        return;
      }

      if (
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
        Array.isArray(galleryRef.current) &&
        galleryRef.current.length > 1 &&
        onIndexChangeRef.current
      ) {
        event.preventDefault();
        event.stopPropagation();
        const len = galleryRef.current.length;
        const forward = isEn ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
        const nextIdx = (activeIndexRef.current + (forward ? 1 : -1) + len) % len;
        onIndexChangeRef.current(nextIdx);
        return;
      }

      if (event.key === 'Tab') {
        const dialog = closeButtonRef.current?.closest('[role="dialog"]');
        const buttons = dialog ? Array.from(dialog.querySelectorAll('button:not([disabled])')) : [];
        if (buttons.length <= 1) {
          event.preventDefault();
          event.stopPropagation();
          closeButtonRef.current?.focus();
          return;
        }
        const idx = buttons.indexOf(document.activeElement);
        const nextIdx = event.shiftKey
          ? (idx <= 0 ? buttons.length - 1 : idx - 1)
          : (idx + 1) % buttons.length;
        event.preventDefault();
        event.stopPropagation();
        buttons[nextIdx]?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [isEn]);

  const PrevIcon = isEn ? ChevronLeft : ChevronRight;
  const NextIcon = isEn ? ChevronRight : ChevronLeft;

  return createPortal(
    <div
      className={styles.backdrop}
      dir={isEn ? 'ltr' : 'rtl'}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className={styles.header}>
          <div className={styles.titleBlock}>
            <h2 id={titleId}>{title}</h2>
            {currentItem?.isPrimary && (
              <span className={styles.primaryTag}>
                <Crown size={12} aria-hidden="true" />
                {isEn ? 'Primary' : 'رئيسية'}
              </span>
            )}
            {currentItem?.source === 'marketing_scene' && (
              <span className={styles.sceneTag}>
                <Sparkles size={12} aria-hidden="true" />
                {isEn ? 'Marketing Scene' : 'مشهد تسويقي'}
              </span>
            )}
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label={isEn ? 'Close preview' : 'إغلاق المعاينة'}
          >
            <X size={19} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </header>
        <div className={styles.imageStage}>
          {hasGallery && (
            <button
              type="button"
              className={`${styles.navBtn} ${styles.navPrev}`}
              onClick={() => onIndexChange?.((activeIndex - 1 + gallery.length) % gallery.length)}
              aria-label={isEn ? 'Previous photo' : 'الصورة السابقة'}
            >
              <PrevIcon size={20} aria-hidden="true" />
            </button>
          )}
          <img src={resolvedSrc} alt={resolvedAlt} />
          {hasGallery && (
            <button
              type="button"
              className={`${styles.navBtn} ${styles.navNext}`}
              onClick={() => onIndexChange?.((activeIndex + 1) % gallery.length)}
              aria-label={isEn ? 'Next photo' : 'الصورة التالية'}
            >
              <NextIcon size={20} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className={styles.footerBar}>
          <p className={styles.caption}>
            {hasGallery ? `${activeIndex + 1} / ${gallery.length} · ${resolvedAlt}` : resolvedAlt}
          </p>
          {hasGallery && (
            <div className={styles.thumbStrip} aria-label={isEn ? 'Gallery thumbnails' : 'صور المعرض'}>
              {gallery.map((item, idx) => (
                <button
                  key={item.id || idx}
                  type="button"
                  className={`${styles.thumbBtn} ${idx === activeIndex ? styles.thumbBtnActive : ''}`}
                  aria-label={isEn ? `View photo ${idx + 1}` : `عرض الصورة ${idx + 1}`}
                  aria-pressed={idx === activeIndex}
                  onClick={() => onIndexChange?.(idx)}
                >
                  <img src={item.url || item.src} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
