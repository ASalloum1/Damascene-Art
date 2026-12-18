// Quick picker of the product photo a marketing scene is generated from (#97 §3), moved from the
// approved «مشهد تسويقي» section (#98 prototype @ e13c4f18) for the product windows' scene section:
// one thumb per photo, a crown on the primary, `#n` order.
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
