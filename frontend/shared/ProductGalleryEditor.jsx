import { useEffect, useState } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import ProductGalleryGrid from './ProductGalleryGrid.jsx';
import styles from './ProductGalleryEditor.module.css';

const MAX_IMAGES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export default function ProductGalleryEditor({ productId, api, onChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const text = english ? {
    title: 'Product gallery',
    description: 'Choose a primary image and arrange up to five product images.',
    count: (count) => `${count} of ${MAX_IMAGES} images`,
    primary: 'Primary',
    loading: 'Loading gallery…',
    empty: 'No images have been added.',
    typeError: 'Choose JPEG, PNG, or WebP images.',
    sizeError: 'Each image must be 5 MB or smaller.',
    countError: `Keep no more than ${MAX_IMAGES} product images.`,
    loadError: 'Could not load the product gallery.',
    saveError: 'Could not save the gallery. Try again.',
  } : {
    title: 'معرض صور المنتج',
    description: 'اختر الصورة الأساسية ورتّب حتى خمس صور للمنتج.',
    count: (count) => `${count} من ${MAX_IMAGES} صور`,
    primary: 'أساسية',
    loading: 'جارٍ تحميل المعرض…',
    empty: 'لم تتم إضافة صور بعد.',
    typeError: 'اختر صورًا بصيغة JPEG أو PNG أو WebP.',
    sizeError: 'يجب ألا يتجاوز حجم الصورة 5 ميغابايت.',
    countError: `أبقِ خمس صور كحد أقصى للمنتج.`,
    loadError: 'تعذّر تحميل معرض المنتج.',
    saveError: 'تعذّر حفظ المعرض. حاول مجددًا.',
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api.list(productId, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        const next = Array.isArray(result?.images) ? result.images : [];
        setImages(next);
        onChange?.(next);
        setError('');
      })
      .catch((loadError) => {
        if (controller.signal.aborted) return;
        console.error('ProductGalleryEditor: gallery load failed', {
          productId,
          status: loadError?.status,
          message: loadError?.message,
        });
        setError(text.loadError);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, onChange, productId, text.loadError]);

  async function refreshGallery() {
    const result = await api.list(productId);
    const next = Array.isArray(result?.images) ? result.images : [];
    setImages(next);
    onChange?.(next);
  }

  async function mutate(action) {
    setSaving(true);
    setError('');
    try {
      const result = await action();
      if (Array.isArray(result?.images)) {
        setImages(result.images);
        onChange?.(result.images);
      } else {
        await refreshGallery();
      }
      return true;
    } catch (saveError) {
      console.error('ProductGalleryEditor: gallery mutation failed', {
        productId,
        status: saveError?.status,
        message: saveError?.message,
      });
      setError(text.saveError);
      return false;
    } finally {
      setSaving(false);
    }
  }

  function addImages(files) {
    if (files.length + images.length > MAX_IMAGES) {
      setError(text.countError);
      return;
    }
    if (files.some((file) => !ACCEPTED_TYPES.has(file.type))) {
      setError(text.typeError);
      return;
    }
    if (files.some((file) => file.size > MAX_FILE_BYTES)) {
      setError(text.sizeError);
      return;
    }
    void mutate(() => api.upload(productId, files));
  }

  function move(fromIndex, toIndex) {
    if (fromIndex < 1 || toIndex < 1 || toIndex >= images.length) return;
    const reordered = [...images];
    [reordered[fromIndex], reordered[toIndex]] = [reordered[toIndex], reordered[fromIndex]];
    void mutate(() => api.reorder(productId, reordered.map((image) => image.id)));
  }

  function reorder(ids) {
    const byId = new Map(images.map((image) => [String(image.id), image]));
    const ordered = ids.map((id) => byId.get(String(id))).filter(Boolean);
    if (ordered.length !== images.length) return;
    void mutate(() => api.reorder(productId, ordered.map((image) => image.id)));
  }

  function removeImage(id) {
    const index = images.findIndex((image) => image.id === id);
    const image = images[index];
    if (!image) return;
    const replacement = image.is_primary
      ? images[index + 1] || images[index - 1]
      : null;
    void mutate(() => api.deleteImage(productId, image.id, replacement?.id));
  }

  const galleryImages = images.map((image, index) => ({
    id: image.id,
    url: image.image_url || image.image_path,
    label: `${english ? 'Image' : 'الصورة'} ${index + 1}`,
    source: image.source,
    isPrimary: Boolean(image.is_primary),
    added: false,
    removed: false,
  }));

  return (
    <section
      className={`${styles.editor} auth-theme-surface`}
      data-auth-theme={preferences.theme}
      lang={english ? 'en' : 'ar'}
      dir={english ? 'ltr' : 'rtl'}
      aria-labelledby={`gallery-title-${productId}`}
    >
      <header className={styles.header}>
        <div>
          <h2 id={`gallery-title-${productId}`}>{text.title}</h2>
          <p>{text.description}</p>
        </div>
        <span className={styles.count}>{text.count(images.length)}</span>
      </header>
      {loading ? <p className={styles.status} role="status">{text.loading}</p> : null}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {!loading && images.length === 0 ? <p className={styles.status}>{text.empty}</p> : null}
      <ProductGalleryGrid
        images={galleryImages}
        english={english}
        busy={loading || saving}
        uploadDisabled={images.length >= MAX_IMAGES}
        primaryPinned
        title={text.title}
        onFiles={addImages}
        onMakePrimary={(id) => { void mutate(() => api.setPrimary(productId, id)); }}
        onDelete={removeImage}
        onMove={move}
        onReorder={reorder}
      />
    </section>
  );
}
