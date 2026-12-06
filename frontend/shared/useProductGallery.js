// The saved gallery of one card for the read-only details windows (#131), loaded per product and
// dropped when another product opens. A failed load leaves `null`, so the window keeps the card photo.
import { useEffect, useState } from 'react';

/**
 * @param productId the card whose gallery to load
 * @param load `(productId, signal) => Promise<{ images }>`; keep it referentially stable
 * @param logLabel the caller's function name for the error log, for example `ProductDetailsHost.loadGallery`
 * @returns the saved images for `productId`, or `null` until (or unless) they load
 */
export function useProductGallery(productId, load, logLabel) {
  const [gallery, setGallery] = useState({ productId: null, images: null });

  useEffect(() => {
    const controller = new AbortController();
    load(productId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setGallery({ productId, images: Array.isArray(result?.images) ? result.images : null });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error(`${logLabel}: gallery load failed`, { productId, status: error?.status });
      });
    return () => controller.abort();
  }, [load, logLabel, productId]);

  return gallery.productId === productId ? gallery.images : null;
}
