import { useEffect, useState } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import styles from './ProductGalleryEditor.module.css';

const MAX_IMAGES = 5;

export default function ProductGalleryEditor({ productId, api, onChange, icons }) {
  const { ArrowDown, ArrowUp, ImagePlus, Star, Trash2 } = icons;
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteId, setDeleteId] = useState(null);
  const [replacementId, setReplacementId] = useState('');

  const text = english
    ? {
        title: 'Product gallery',
        description: 'Choose a primary image and arrange up to five product images.',
        add: 'Add images',
        count: (count) => `${count} of ${MAX_IMAGES} images`,
        primary: 'Primary',
        makePrimary: 'Make primary',
        remove: 'Remove',
        moveEarlier: (name) => `Move ${name} earlier`,
        moveLater: (name) => `Move ${name} later`,
        chooseReplacement: 'Choose a replacement primary image',
        replacementRequired: 'Select a replacement before removing the primary image.',
        cancel: 'Cancel',
        confirmRemove: 'Remove image',
        empty: 'No images have been added.',
        loading: 'Loading gallery…',
        fileLimit: 'Choose no more than five images, up to 5 MB each.',
        loadError: 'Could not load the product gallery.',
        saveError: 'Could not save the gallery. Try again.',
      }
    : {
        title: 'معرض صور المنتج',
        description: 'اختر الصورة الأساسية ورتّب حتى خمس صور للمنتج.',
        add: 'إضافة صور',
        count: (count) => `${count} من ${MAX_IMAGES} صور`,
        primary: 'أساسية',
        makePrimary: 'اجعلها أساسية',
        remove: 'حذف',
        moveEarlier: (name) => `نقل ${name} للأعلى`,
        moveLater: (name) => `نقل ${name} للأسفل`,
        chooseReplacement: 'اختر صورة بديلة لتكون أساسية',
        replacementRequired: 'اختر صورة بديلة قبل حذف الصورة الأساسية.',
        cancel: 'إلغاء',
        confirmRemove: 'حذف الصورة',
        empty: 'لم تتم إضافة صور بعد.',
        loading: 'جارٍ تحميل المعرض…',
        fileLimit: 'اختر خمس صور كحد أقصى، وبحجم ٥ ميغابايت للصورة.',
        loadError: 'تعذّر تحميل معرض المنتج.',
        saveError: 'تعذّر حفظ المعرض. حاول مجددًا.',
      };

  async function refreshGallery(signal) {
    const result = await api.list(productId, { signal });
    const next = Array.isArray(result?.images) ? result.images : [];
    setImages(next);
    onChange?.(next);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.list(productId)
      .then((result) => {
        if (!active) return;
        const next = Array.isArray(result?.images) ? result.images : [];
        setImages(next);
        onChange?.(next);
        setError('');
      })
      .catch((loadError) => {
        if (!active) return;
        console.error('ProductGalleryEditor: gallery load failed', {
          productId,
          status: loadError?.status,
          message: loadError?.message,
        });
        setError(text.loadError);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, onChange, productId, text.loadError]);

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

  async function addImages(event) {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    if (!files.length) return;
    if (files.length + images.length > MAX_IMAGES || files.some((file) => file.size > 5 * 1024 * 1024)) {
      setError(text.fileLimit);
      return;
    }
    await mutate(() => api.upload(productId, files));
  }

  async function moveImage(index, direction) {
    const destination = index + direction;
    if (index === 0 || destination < 1 || destination >= images.length) return;
    const reordered = [...images];
    [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
    await mutate(() => api.reorder(productId, reordered.map((image) => image.id)));
  }

  async function removeImage() {
    const image = images.find((candidate) => candidate.id === deleteId);
    if (!image) return;
    if (image.is_primary && !replacementId) {
      setError(text.replacementRequired);
      return;
    }
    const deleted = await mutate(() => api.deleteImage(productId, image.id, replacementId || undefined));
    if (deleted) {
      setDeleteId(null);
      setReplacementId('');
    }
  }

  const deletingImage = images.find((image) => image.id === deleteId);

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

      <div className={styles.uploadRow}>
        <label className={styles.uploadButton}>
          <ImagePlus size={18} aria-hidden="true" />
          <span>{text.add}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            aria-label={text.add}
            disabled={saving || loading || images.length >= MAX_IMAGES}
            onChange={addImages}
          />
        </label>
      </div>

      {loading ? <p className={styles.status} role="status">{text.loading}</p> : null}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {!loading && images.length === 0 ? <p className={styles.status}>{text.empty}</p> : null}

      <ol className={styles.list}>
        {images.map((image, index) => {
          const name = `${english ? 'Image' : 'الصورة'} ${index + 1}`;
          return (
            <li className={styles.item} key={image.id}>
              <img className={styles.preview} src={image.image_url || image.image_path} alt={name} />
              <div className={styles.itemBody}>
                <div className={styles.itemHeading}>
                  <span className={styles.itemName}>{name}</span>
                  {image.is_primary ? <span className={styles.primary}><Star size={14} aria-hidden="true" />{text.primary}</span> : null}
                </div>
                <div className={styles.actions}>
                  {!image.is_primary ? (
                    <button type="button" disabled={saving} onClick={() => mutate(() => api.setPrimary(productId, image.id))}>
                      {text.makePrimary}
                    </button>
                  ) : null}
                  <button type="button" aria-label={text.moveEarlier(name)} disabled={saving || index <= 1} onClick={() => moveImage(index, -1)}>
                    <ArrowUp size={17} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={text.moveLater(name)} disabled={saving || index === 0 || index >= images.length - 1} onClick={() => moveImage(index, 1)}>
                    <ArrowDown size={17} aria-hidden="true" />
                  </button>
                  <button type="button" className={styles.danger} disabled={saving || images.length <= 1} onClick={() => { setDeleteId(image.id); setReplacementId(''); setError(''); }}>
                    <Trash2 size={16} aria-hidden="true" />{text.remove}
                  </button>
                </div>
                {deletingImage?.id === image.id ? (
                  <div className={styles.deletePanel}>
                    {image.is_primary ? (
                      <label>
                        <span>{text.chooseReplacement}</span>
                        <select value={replacementId} onChange={(event) => setReplacementId(event.target.value)}>
                          <option value="">{text.chooseReplacement}</option>
                          {images.filter((candidate) => candidate.id !== image.id).map((candidate) => (
                            <option value={candidate.id} key={candidate.id}>{english ? 'Image' : 'الصورة'} {images.indexOf(candidate) + 1}</option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    <div className={styles.actions}>
                      <button type="button" className={styles.danger} disabled={saving} onClick={removeImage}>{text.confirmRemove}</button>
                      <button type="button" disabled={saving} onClick={() => setDeleteId(null)}>{text.cancel}</button>
                    </div>
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
