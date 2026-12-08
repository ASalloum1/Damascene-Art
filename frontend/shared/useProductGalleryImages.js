// Saved gallery photos of one product for the «توليد المشهد التسويقي» pages (#97 §3), read through
// the app's staff-scoped `productImagesApi.list`. Only the picker fields are kept
// (`imagesFromProductGallery`), never raw rows.
import { useEffect, useState } from 'react';
import { imagesFromProductGallery } from './productGallery.mjs';

const NO_PRODUCT = { images: [], loading: false, error: false };

function galleryRows(result) {
  if (Array.isArray(result)) return result;
  return Array.isArray(result?.images) ? result.images : [];
}

/**
 * @param productId saved product id, or null before a product is chosen
 * @param listImages `(productId, { signal }) => Promise<{ images }>`; keep it stable (a module export)
 * @param reloadKey change it to read the gallery again, e.g. after a scene was saved to it
 * @returns `{ images, loading, error }`; a reload of the same product keeps its photos meanwhile
 */
export default function useProductGalleryImages(productId, listImages, reloadKey = 0) {
  const key = productId == null ? null : `${productId}:${reloadKey}`;
  const [loaded, setLoaded] = useState({ key: null, productId: null, images: [], error: false });

  useEffect(() => {
    if (key == null) return undefined;
    const controller = new AbortController();
    listImages(productId, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setLoaded({ key, productId, images: imagesFromProductGallery(galleryRows(result)), error: false });
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        console.error('useProductGalleryImages: gallery load failed', { productId, status: error?.status });
        setLoaded({ key, productId, images: [], error: true });
      });
    return () => controller.abort();
  }, [key, productId, listImages]);

  if (key == null) return NO_PRODUCT;
  const sameProduct = loaded.productId === productId;
  return {
    images: sameProduct ? loaded.images : [],
    loading: loaded.key !== key,
    error: loaded.key === key && loaded.error,
  };
}
