import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import styles from './PrototypeImageLightbox.module.css';

export default function PrototypeImageLightbox({ src, alt, title, onClose, lang = 'ar' }) {
  const isEn = lang === 'en';
  const titleId = useId();
  const closeButtonRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    closeButtonRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current?.();
      }

      if (event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        closeButtonRef.current?.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, []);

  return createPortal(
    <div
      className={styles.backdrop}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className={styles.header}>
          <h2 id={titleId}>{title}</h2>
          <button ref={closeButtonRef} type="button" onClick={onClose} aria-label={isEn ? 'Close preview' : 'إغلاق المعاينة'}>
            <X size={19} strokeWidth={2.2} color="var(--color-navy)" aria-hidden="true" />
          </button>
        </header>
        <div className={styles.imageStage}>
          <img src={src} alt={alt} />
        </div>
        <p className={styles.caption}>{alt}</p>
      </section>
    </div>,
    document.body,
  );
}
