// #282: on /products/:id, compare the existing thumbnail row (?variant=A)
// with a single-photo carousel that moves the contact sheet into the viewer (?variant=B).
import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import GalleryPrototypeSwitcher from '../../../shared/GalleryPrototypeSwitcher.jsx';
import Modal from '../components/Modal.jsx';
import '../styles/smartSurface.css';
import search from './VisualSearchPage.module.css';
import styles from './ProductPage.module.css';

function Thumbnails({ images, current, select, english }) {
  return (
    <div className={styles.thumbnails} role="tablist" aria-label={english ? 'Product images' : 'صور المنتج'}>
      {images.map((src, index) => (
        <button key={src} type="button" role="tab" onClick={() => select(index)}
          aria-label={english ? `Image ${index + 1}` : `صورة ${index + 1}`}
          aria-selected={index === current} tabIndex={index === current ? 0 : -1}
          className={index === current ? styles.thumbActive : styles.thumb}>
          <img src={src} alt="" decoding="async" className={styles.thumbImg} />
        </button>
      ))}
    </div>
  );
}

function PhotoControls({ current, count, move, english }) {
  const Prev = english ? ChevronLeft : ChevronRight;
  const Next = english ? ChevronRight : ChevronLeft;
  return (
    <div className={styles.photoControls}>
      <button type="button" onClick={() => move(-1)} aria-label={english ? 'Previous photo' : 'الصورة السابقة'}>
        <Prev size={16} aria-hidden="true" />
      </button>
      <bdi dir="ltr" aria-live="polite">{current + 1} / {count}</bdi>
      <button type="button" onClick={() => move(1)} aria-label={english ? 'Next photo' : 'الصورة التالية'}>
        <Next size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

export default function ProductGalleryPrototype({ images, name, english, theme, variant, onReplaceUrl }) {
  const [current, select] = useState(0);
  const [open, setOpen] = useState(false);
  const start = useRef(null);
  const swiped = useRef(false);
  const count = images.length;
  const dir = english ? 'ltr' : 'rtl';
  const label = english ? 'Product images' : 'صور المنتج';
  const alt = english ? `${name}, photo ${current + 1}` : `${name}، صورة ${current + 1}`;
  const move = (delta) => select((index) => (index + delta + count) % count);

  function changeVariant(value) {
    const url = new URL(window.location.href);
    url.searchParams.set('variant', value);
    onReplaceUrl(url.pathname + url.search + url.hash);
  }

  function browse(event) {
    if (event.metaKey || event.altKey || event.ctrlKey || count < 2) return;
    let next;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const forward = english ? event.key === 'ArrowRight' : event.key === 'ArrowLeft';
      next = (current + (forward ? 1 : -1) + count) % count;
    } else return;
    event.preventDefault();
    select(next);
    const tabs = event.target.closest('[role="tablist"]');
    tabs?.querySelectorAll('button')[next]?.focus();
  }

  const gestures = {
    onPointerDown() { swiped.current = false; },
    onTouchStart(event) {
      start.current = event.touches.length === 1 ? event.touches[0] : null;
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd(event) {
      if (!start.current || count < 2) return;
      const dx = event.changedTouches[0].clientX - start.current.clientX;
      const dy = event.changedTouches[0].clientY - start.current.clientY;
      start.current = null;
      if (Math.abs(dx) < 36 || Math.abs(dx) <= Math.abs(dy)) return;
      swiped.current = true;
      move((english ? dx < 0 : dx > 0) ? 1 : -1);
    },
  };
  const thumbs = count > 1 && <Thumbnails {...{ images, current, select, english }} />;
  const controls = count > 1 && <PhotoControls {...{ current, count, move, english }} />;
  return (
    <>
      <div className={styles.gallerySurface} role="region" aria-label={label} data-gallery={variant}
        lang={english ? 'en' : 'ar'} dir={dir} data-auth-theme={theme} onKeyDown={browse}>
        <div className={styles.mainImage}>
          <button type="button" className={styles.openPhoto} {...gestures}
            aria-label={english ? `Enlarge ${alt}` : `تكبير ${alt}`}
            onClick={(event) => {
              if (!swiped.current || !event.detail) setOpen(true);
              swiped.current = false;
            }}>
            <img className={styles.mainImageImg} data-testid="product-gallery-primary"
              src={images[current]} alt={alt} fetchPriority="high" draggable={false} />
            <span className={search.zoomHint} aria-hidden="true"><Maximize2 size={14} /></span>
          </button>
          {variant === 'B' && controls}
        </div>
        {variant === 'A' && thumbs}
        <Modal isOpen={open} onClose={() => setOpen(false)} title={<bdi>{name}</bdi>}
          size="lg" surfaceClassName="smart-portal" theme={theme} closeLabel={english ? 'Close' : 'إغلاق'}>
          <div className={styles.viewer} dir={dir}>
            <div className={styles.fullPhoto} {...gestures}>
              <img src={images[current]} alt={alt} className={search.lightboxImage} />
              {controls}
            </div>
            {variant === 'B' && thumbs}
          </div>
        </Modal>
      </div>
      {!open && <GalleryPrototypeSwitcher variant={variant} english={english} onChange={changeVariant}
        names={english ? { A: 'Thumbnails', B: 'Carousel' } : { A: 'مصغّرات', B: 'صورة واحدة' }} />}
    </>
  );
}
