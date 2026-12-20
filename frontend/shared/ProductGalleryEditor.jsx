// Live product gallery for the «تعديل البطاقة» windows (Admin, online manager): the approved
// #98 card grid wired to the saved `product_images` routes. Deletion waits for confirmation
// from the server. A failed save restores the saved gallery, then reloads it from the server.
import { inlineValue } from './inlineValue.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { serverMessageOf } from './apiErrorMessages.mjs';
import { useAuthPreferences } from './authPreferencesContext.js';
import ProductGalleryGrid from './ProductGalleryGrid.jsx';
import { galleryErrorMessage, gallerySaveErrorMessage, imagesFromProductGallery, rejectedUploadName } from './productGallery.mjs';
import styles from './ProductGalleryEditor.module.css';

function galleryRows(result) {
  if (Array.isArray(result)) return result;
  return Array.isArray(result?.images) ? result.images : null;
}

/**
 * @param productId saved product id
 * @param api the app's `src/api/productImagesApi.js` module: `list(productId, { signal })`,
 *   `upload(productId, files)`, `reorder(productId, ids)`, `setPrimary(productId, imageId)`,
 *   `deleteImage(productId, imageId, replacementImageId)`; each resolves to `{ images }`
 * @param onChange optional `(images) => void` with the saved gallery (`imagesFromProductGallery`
 *   shape) after every load or save, for example to feed the «مشهد تسويقي» section
 * @param reloadKey change it to reload, for example after a scene was published to the gallery
 * @param title / productName forwarded to the grid header and lightbox
 * @param notify optional app toast (`({ message, type }) => void`): a failed save (upload, delete,
 *   reorder, main photo) is an operation error and shows there (#243, owner decisions 17.3 and Q52);
 *   without it the grid's alert shows it. A failed load and the grid's own file checks stay in the grid.
 */
export default function ProductGalleryEditor({ productId, api, onChange, reloadKey = 0, title, productName, notify }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [images, setImages] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const savedRef = useRef([]);
  const onChangeRef = useRef(onChange);
  const englishRef = useRef(english);
  const notifyRef = useRef(notify);

  useEffect(() => {
    onChangeRef.current = onChange;
    englishRef.current = english;
    notifyRef.current = notify;
  }, [english, notify, onChange]);

  const applySaved = useCallback((rows) => {
    const next = imagesFromProductGallery(rows);
    savedRef.current = next;
    setImages(next);
    onChangeRef.current?.(next);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadFailed(false);
    setError('');
    api.list(productId, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) applySaved(galleryRows(result) ?? []);
      })
      .catch((loadError) => {
        if (controller.signal.aborted) return;
        console.error('ProductGalleryEditor.load: gallery load failed', {
          productId,
          status: loadError?.status,
          serverMessage: serverMessageOf(loadError),
        });
        setLoadFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [api, productId, reloadKey, attempt, applySaved]);

  const save = useCallback(async (optimistic, request, operation, files = []) => {
    setImages(optimistic);
    setSaving(true);
    setError('');
    try {
      const result = await request();
      const rows = galleryRows(result) ?? galleryRows(await api.list(productId));
      applySaved(rows ?? []);
      return true;
    } catch (saveError) {
      console.error(`ProductGalleryEditor.${operation}: gallery save failed`, {
        productId,
        status: saveError?.status,
        serverMessage: serverMessageOf(saveError),
      });
      setImages(savedRef.current);
      // The gallery's own copy in the staff language, never the server's English text.
      const lang = englishRef.current ? 'en' : 'ar';
      const rejected = saveError?.status === 422 && rejectedUploadName(saveError.body?.errors, files);
      const message = rejected
        ? inlineValue((fileName) => galleryErrorMessage({ code: 'server-rejected', fileName }, lang), <bdi>{rejected}</bdi>)
        : operation === 'delete' && saveError?.status === 404
          ? galleryErrorMessage({ code: 'gallery-changed' }, lang)
          : gallerySaveErrorMessage(saveError, files, lang);
      if (notifyRef.current) notifyRef.current({ message, type: 'error' });
      else setError(message);
      // The gallery may have changed elsewhere (another window, a published request): show what is saved now.
      try {
        const rows = galleryRows(await api.list(productId));
        if (rows) applySaved(rows);
      } catch (reloadError) {
        setLoadFailed(true);
        console.error(`ProductGalleryEditor.${operation}: gallery reload failed`, { productId, status: reloadError?.status });
      }
      return false;
    } finally {
      setSaving(false);
    }
  }, [api, applySaved, productId]);

  const handleChange = useCallback((next, action) => {
    const productImageId = (id) => next.find((image) => image.id === id)?.productImageId
      ?? savedRef.current.find((image) => image.id === id)?.productImageId;
    switch (action.type) {
      case 'add':
        return save(next, () => api.upload(productId, action.files), 'upload', action.files);
      case 'set-primary':
        return save(next, () => api.setPrimary(productId, productImageId(action.id)), 'setPrimary');
      case 'remove':
        // No replacement was chosen. The server promotes from the current locked order (ADR 0022).
        return save(savedRef.current, () => api.deleteImage(productId, productImageId(action.id)), 'delete');
      case 'reorder':
        return save(next, () => api.reorder(productId, action.ids.map(productImageId)), 'reorder');
      default:
        return false;
    }
  }, [api, productId, save]);

  if (loadFailed) {
    return (
      <div className={styles.retry} role="alert">
        {english ? 'Could not load the product gallery.' : 'تعذّر تحميل معرض المنتج.'}
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          {english ? 'Retry' : 'إعادة المحاولة'}
        </button>
      </div>
    );
  }

  return (
    <div className={styles.editor}>
      {loading ? <p className={styles.status} role="status">{english ? 'Loading gallery…' : 'جارٍ تحميل المعرض…'}</p> : null}
      <ProductGalleryGrid
        images={images}
        onChange={handleChange}
        busy={loading || saving}
        english={english}
        title={title}
        productName={productName}
        error={error}
        onDismissError={() => setError('')}
      />
    </div>
  );
}
