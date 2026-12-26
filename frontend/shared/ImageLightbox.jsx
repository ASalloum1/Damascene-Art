// Shared image lightbox, ported from the approved #98 prototype
// (`prototype/product-multi-images` @ e13c4f18, PrototypeImageLightbox.jsx).
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Crown, Sparkles, X } from 'lucide-react';
import './approvedRestockTheme.css';
import styles from './ImageLightbox.module.css';

/**
 * Full-size preview over every dialog. Escape closes, arrow keys browse (reading
 * direction aware), Tab stays inside, and focus returns to the opener on close.
 *
 * @param src / alt single-image mode
 * @param gallery optional `{ id, url, alt, isPrimary, source }[]`; with 2+ items it adds
 *   previous/next buttons, the "n / total" caption and a thumbnail strip
 * @param activeIndex / onIndexChange controlled gallery position
 */
export default function ImageLightbox({
  src,
  alt,
  title,
  onClose,
  portalTarget = document.body,
  english = false,
  gallery = null,
  activeIndex = 0,
  onIndexChange = null,
}) {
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
  const currentItem = Array.isArray(gallery) && gallery.length
    ? gallery[Math.min(Math.max(0, activeIndex), gallery.length - 1)]
    : null;
  const resolvedSrc = currentItem?.url || currentItem?.src || src;
  const resolvedAlt = currentItem?.alt || currentItem?.label || alt;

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
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
        && Array.isArray(galleryRef.current)
        && galleryRef.current.length > 1
        && onIndexChangeRef.current
      ) {
        event.preventDefault();
        event.stopPropagation();
        const length = galleryRef.current.length;
        const forward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
        onIndexChangeRef.current((activeIndexRef.current + (forward ? 1 : -1) + length) % length);
        return;
      }

      if (event.key === 'Tab') {
        const dialog = closeButtonRef.current?.closest('[role="dialog"]');
        const buttons = dialog ? Array.from(dialog.querySelectorAll('button:not([disabled])')) : [];
        event.preventDefault();
        event.stopPropagation();
        if (buttons.length <= 1) {
          closeButtonRef.current?.focus();
          return;
        }
        const index = buttons.indexOf(document.activeElement);
        const next = event.shiftKey ? (index <= 0 ? buttons.length - 1 : index - 1) : (index + 1) % buttons.length;
        buttons[next]?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) previouslyFocused.focus();
    };
  }, [english]);

  const PrevIcon = english ? ChevronLeft : ChevronRight;
  const NextIcon = english ? ChevronRight : ChevronLeft;

  return createPortal(
    <div
      className={styles.backdrop}
      data-approved-theme=""
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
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
                {english ? 'Primary' : 'رئيسية'}
              </span>
            )}
            {currentItem?.source === 'marketing_scene' && (
              <span className={styles.sceneTag}>
                <Sparkles size={12} aria-hidden="true" />
                {english ? 'Marketing Scene' : 'مشهد تسويقي'}
              </span>
            )}
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label={english ? 'Close preview' : 'إغلاق المعاينة'}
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
              aria-label={english ? 'Previous photo' : 'الصورة السابقة'}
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
              aria-label={english ? 'Next photo' : 'الصورة التالية'}
            >
              <NextIcon size={20} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className={styles.footerBar}>
          <p className={styles.caption} aria-live="polite">
            {hasGallery ? `${activeIndex + 1} ${english ? 'of' : 'من'} ${gallery.length} · ${resolvedAlt}` : resolvedAlt}
          </p>
          {hasGallery && (
            <div className={styles.thumbStrip} role="group" aria-label={english ? 'Gallery thumbnails' : 'صور المعرض'}>
              {gallery.map((item, idx) => (
                <button
                  key={item.id || idx}
                  type="button"
                  className={`${styles.thumbBtn} ${idx === activeIndex ? styles.thumbBtnActive : ''}`}
                  aria-label={english ? `View photo ${idx + 1}` : `عرض الصورة ${idx + 1}`}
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
    portalTarget,
  );
}
