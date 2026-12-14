// Read-only gallery for the product details window, ported from the approved #98 prototype
// (`prototype/product-multi-images` @ e13c4f18, ProductsManagementIntegrationPrototype.jsx
// "Product Details Modal"): main photo with primary/scene chips and zoom, a thumbnail strip that
// switches between product photos and the approved marketing scene, and the shared lightbox.
import { useMemo, useState } from 'react';
import { Crown, Maximize2, Sparkles } from 'lucide-react';
import ImageLightbox from './ImageLightbox.jsx';
import { imageDisplayLabel, imagesFromProductGallery, orderedGalleryForDisplay } from './productGallery.mjs';
import './approvedRestockTheme.css';
import styles from './ProductGalleryViewer.module.css';

function displayImages(images, fallbackImage, approvedScene, english) {
  const saved = Array.isArray(images) && images.length
    ? (images[0]?.image_url !== undefined || images[0]?.is_primary !== undefined ? imagesFromProductGallery(images) : images)
    : [];
  const list = saved.length
    ? saved
    : fallbackImage
      ? [{ id: 'primary', url: fallbackImage, isPrimary: true, source: 'uploaded', name: 'الصورة الأساسية', nameEn: 'Primary photo' }]
      : [];
  const withScene = approvedScene && !list.some((image) => image.url === approvedScene)
    ? [...list, { id: 'approved-scene', url: approvedScene, isPrimary: false, source: 'marketing_scene', name: 'مشهد تسويقي معتمد', nameEn: 'Approved marketing scene' }]
    : list;
  return orderedGalleryForDisplay(withScene)
    .filter((image) => image.url)
    .map((image, index) => ({ ...image, label: imageDisplayLabel(image, index, english ? 'en' : 'ar') }));
}

/**
 * @param images saved gallery rows (`{ id, image_url, is_primary, source, sort_order }`) or
 *   gallery images; shown primary first, then the rest in staff order
 * @param fallbackImage legacy single `products.image` when no gallery rows exist
 * @param approvedScene legacy approved marketing-scene URL, added as a scene thumbnail when it
 *   is not already in the gallery
 * @param productName alt text and lightbox title
 * @param english language (the details dialog passes its own flag)
 * @param placeholder node shown when there is no photo at all
 */
export default function ProductGalleryViewer({ images = [], fallbackImage = '', approvedScene = '', productName = '', english = false, placeholder = null }) {
  const gallery = useMemo(
    () => displayImages(images, fallbackImage, approvedScene, english),
    [approvedScene, english, fallbackImage, images],
  );
  const [selection, setSelection] = useState({ key: '', index: 0 });
  const [zoomOpen, setZoomOpen] = useState(false);
  const galleryKey = gallery.map((image) => image.url).join('|');
  const activeIndex = selection.key === galleryKey ? Math.min(selection.index, Math.max(0, gallery.length - 1)) : 0;
  const active = gallery[activeIndex];
  const select = (index) => setSelection({ key: galleryKey, index });

  if (!active) return placeholder;

  return (
    <div className={styles.gallery} dir={english ? 'ltr' : 'rtl'} lang={english ? 'en' : 'ar'}>
      <button
        type="button"
        className={styles.detailMainBtn}
        onClick={() => setZoomOpen(true)}
        aria-label={english ? 'Zoom product photo' : 'تكبير صورة الصنف'}
      >
        <img
          src={active.url}
          alt={active.label || productName}
        />
        {active.isPrimary && (
          <span className={styles.detailPrimaryChip}>
            <Crown size={11} aria-hidden="true" />
            {english ? 'Primary' : 'الأساسية'}
          </span>
        )}
        {active.source === 'marketing_scene' && (
          <span className={styles.detailSceneChip}>
            <Sparkles size={11} aria-hidden="true" />
            {english ? 'Marketing Scene' : 'مشهد تسويقي'}
          </span>
        )}
        <span className={styles.detailZoomHint}>
          <Maximize2 size={12} aria-hidden="true" />
          <span>{english ? 'Zoom' : 'تكبير'}</span>
        </span>
      </button>
      {gallery.length > 1 && (
        <div className={styles.detailThumbStrip} role="group" aria-label={english ? 'Product photo gallery' : 'معرض صور الصنف'}>
          {gallery.map((image, index) => (
            <button
              key={image.id || index}
              type="button"
              className={styles.detailThumbBtn}
              aria-pressed={activeIndex === index}
              aria-label={image.label}
              title={image.label}
              onClick={() => select(index)}
            >
              <img src={image.url} alt={image.label} />
              {image.isPrimary && (
                <span className={styles.detailThumbCrown} aria-hidden="true">
                  <Crown size={9} />
                </span>
              )}
              {image.source === 'marketing_scene' && (
                <span className={styles.detailThumbScene} aria-hidden="true">
                  <Sparkles size={9} />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {zoomOpen ? (
        <ImageLightbox
          english={english}
          src={active.url}
          alt={active.label}
          titleDir={productName ? 'auto' : undefined}
          title={productName || (english ? 'Product Photo Preview' : 'معاينة صورة المنتج')}
          gallery={gallery.map((image) => ({ ...image, alt: image.label }))}
          activeIndex={activeIndex}
          onIndexChange={select}
          onClose={() => setZoomOpen(false)}
        />
      ) : null}
    </div>
  );
}
