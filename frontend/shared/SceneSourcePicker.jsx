// Quick picker of the product photo a marketing scene is generated from (#97 §3), moved from the
// approved «مشهد تسويقي» section (#98 prototype @ e13c4f18) so the product windows and the
// «توليد المشهد التسويقي» pages share it: one thumb per photo, a crown on the primary, `#n` order.
import { Crown } from 'lucide-react';
import { imageDisplayLabel } from './productGallery.mjs';
import styles from './SceneSourcePicker.module.css';

/**
 * @param images gallery images (`{ id, url, isPrimary }`) in gallery order
 * @param selectedId the source photo's id, or null when none is selected (e.g. an upload is used)
 * @param onSelect `(id) => void`
 */
export default function SceneSourcePicker({ images, selectedId, onSelect, english = false }) {
  const lang = english ? 'en' : 'ar';
  return (
    <div className={styles.sourcePicker}>
      <span className={styles.sourcePickerLabel}>
        {english ? 'Source photo for scene generation (defaults to Primary):' : 'صورة المصدر لتوليد المشهد (الأساسية افتراضياً):'}
      </span>
      <div className={styles.sourceThumbs} role="group" aria-label={english ? 'Choose source photo for marketing scene' : 'اختيار صورة المصدر للمشهد التسويقي'}>
        {images.map((image, index) => {
          const selected = selectedId === image.id;
          const label = imageDisplayLabel(image, index, lang);
          return (
            <button
              key={image.id}
              type="button"
              aria-pressed={selected}
              className={`${styles.sourceThumbBtn} ${selected ? styles.sourceThumbBtnActive : ''}`}
              onClick={() => onSelect(image.id)}
              title={label}
            >
              <img src={image.url} alt={label} />
              {image.isPrimary ? (
                <span className={styles.sourceCrown} title={english ? 'Primary photo' : 'الصورة الأساسية'}>
                  <Crown size={10} aria-hidden="true" />
                </span>
              ) : null}
              <span className={styles.sourceIdx}><bdi dir="ltr">#{index + 1}</bdi></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Step «صورة المصدر» of the «توليد المشهد التسويقي» pages: the chosen product's photos with the
 * primary preselected, or why there are none. The page keeps its upload zone after it as the fallback.
 * @param gallery `useProductGalleryImages` result
 * @param source the active gallery source (`activeSceneSource`), or null
 * @param uploaded true while an uploaded file overrides the gallery source
 * @param t the page copy (`marketingSceneCopy`)
 */
export function SceneSourceStep({ productSelected, gallery, source, uploaded, onSelect, english, t }) {
  if (!productSelected) return <p className={styles.sourceNote}>{t.sourcePickProduct}</p>;
  if (gallery.images.length === 0) {
    if (gallery.loading) return <p className={styles.sourceNote} aria-live="polite">{t.sourceLoading}</p>;
    if (gallery.error) return <p className={styles.sourceNote} role="alert">{t.sourceLoadError}</p>;
    return <p className={styles.sourceNote}>{uploaded ? t.sourceUploaded : t.sourceNoPhotos}</p>;
  }
  return (
    <div className={styles.sourceStep}>
      <SceneSourcePicker images={gallery.images} selectedId={uploaded ? null : source?.id ?? null} onSelect={onSelect} english={english} />
      <p className={styles.sourceNote}>
        {uploaded ? t.sourceUploaded : source?.isPrimary ? t.sourcePrimary : t.sourcePicked}
      </p>
    </div>
  );
}
