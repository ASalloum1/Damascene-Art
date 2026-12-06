import { useEffect, useRef, useState } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import ProductGalleryGrid from './ProductGalleryGrid.jsx';
import styles from './ProductGalleryEditor.module.css';

const MAX_IMAGES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export default function ProductGalleryDraftEditor({ onChange, required = false, busy = false }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [images, setImages] = useState([]);
  const [error, setError] = useState('');
  const objectUrls = useRef(new Set());

  useEffect(() => () => {
    for (const url of objectUrls.current) URL.revokeObjectURL(url);
  }, []);

  function emit(nextImages) {
    setImages(nextImages);
    onChange?.(nextImages.map((image) => image.file));
  }

  function addFiles(files) {
    const next = [...images];
    let nextError = '';
    for (const file of files) {
      if (!ACCEPTED_TYPES.has(file.type)) {
        nextError = english ? 'Choose JPEG, PNG, or WebP images.' : 'اختر صورًا بصيغة JPEG أو PNG أو WebP.';
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        nextError = english ? 'Each image must be 5 MB or smaller.' : 'يجب ألا يتجاوز حجم الصورة 5 ميغابايت.';
        continue;
      }
      if (next.length >= MAX_IMAGES) {
        nextError = english ? `Keep no more than ${MAX_IMAGES} product images.` : `أبقِ خمس صور كحد أقصى للمنتج.`;
        continue;
      }
      const url = URL.createObjectURL(file);
      objectUrls.current.add(url);
      next.push({ id: `draft-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${next.length}`}`, file, url, isPrimary: next.length === 0 });
    }
    setError(nextError);
    if (next.length !== images.length) emit(next);
  }

  function setPrimary(id) {
    const next = images.map((image) => ({ ...image, isPrimary: image.id === id }));
    const primaryIndex = next.findIndex((image) => image.isPrimary);
    if (primaryIndex > 0) next.unshift(next.splice(primaryIndex, 1)[0]);
    emit(next);
  }

  function remove(id) {
    const next = images.filter((image) => image.id !== id);
    if (next.length === images.length) return;
    const removed = images.find((image) => image.id === id);
    if (removed) {
      URL.revokeObjectURL(removed.url);
      objectUrls.current.delete(removed.url);
    }
    if (removed?.isPrimary && next.length) next[0].isPrimary = true;
    emit(next);
  }

  function move(from, to) {
    if (to < 0 || to >= images.length) return;
    const next = [...images];
    [next[from], next[to]] = [next[to], next[from]];
    emit(next);
  }

  function reorder(ids) {
    const byId = new Map(images.map((image) => [image.id, image]));
    const next = ids.map((id) => byId.get(String(id))).filter(Boolean);
    if (next.length === images.length) emit(next);
  }

  const galleryImages = images.map((image, index) => ({
    id: image.id,
    url: image.url,
    label: `${english ? 'Image' : 'الصورة'} ${index + 1}`,
    source: 'uploaded',
    isPrimary: image.isPrimary,
    added: true,
    removed: false,
  }));

  return (
    <section className={styles.editor} data-auth-theme={preferences.theme} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} aria-labelledby="new-product-gallery-heading">
      <header className={styles.header}>
        <div>
          <h2 id="new-product-gallery-heading">{english ? 'Product gallery' : 'معرض صور المنتج'}</h2>
          <p>{english ? 'Add, arrange, and choose the primary image.' : 'أضف الصور ورتّبها واختر الصورة الأساسية.'}</p>
        </div>
        <span className={styles.count}>{images.length} / {MAX_IMAGES}</span>
      </header>
      {!images.length && required ? <p className={styles.status}>{english ? 'Add at least one image to create this product.' : 'أضف صورة واحدة على الأقل لإنشاء المنتج.'}</p> : null}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <ProductGalleryGrid
        images={galleryImages}
        english={english}
        busy={false}
        uploadDisabled={images.length >= MAX_IMAGES}
        title={english ? 'Product Photos' : 'صور المنتج'}
        onFiles={addFiles}
        onMakePrimary={setPrimary}
        onDelete={remove}
    busy={busy}
    primaryPinned
        onMove={move}
        onReorder={reorder}
      />
    </section>
  );
}
