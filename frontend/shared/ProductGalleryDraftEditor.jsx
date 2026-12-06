// Draft product gallery for windows that create a product with its photos in one submit
// (online add, Admin direct-add): the approved #98 card grid over local files.
import { useCallback } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import ProductGalleryGrid from './ProductGalleryGrid.jsx';
import { draftGallerySubmission } from './productGallery.mjs';
import styles from './ProductGalleryEditor.module.css';

/**
 * Controlled: the window owns `images` so the «مشهد تسويقي» section can read the same list
 * and append a scene with `addSceneToImages`. Keep this editor mounted while the draft lives;
 * the grid revokes the preview URLs it created when it unmounts.
 *
 * @param images draft gallery images (start with `[]`)
 * @param onChange `(nextImages, submission) => void`; `submission` is
 *   `draftGallerySubmission(nextImages)`: `{ files, primaryIndex, entries }` where `files` are the
 *   uploads in gallery order, `primaryIndex` is the primary's position among all `entries`, and
 *   `entries[i].kind` is `'file'`, `'scene'` or `'image'` (a scene keeps its payload, e.g. a token)
 * @param required shows the 1-photo minimum hint while the gallery is empty
 * @param busy disables edits during the window's submit
 */
export default function ProductGalleryDraftEditor({ images = [], onChange, required = false, busy = false, title, productName }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';

  const handleChange = useCallback((next) => {
    onChange?.(next, draftGallerySubmission(next));
  }, [onChange]);

  return (
    <div className={styles.editor}>
      <ProductGalleryGrid
        images={images}
        onChange={handleChange}
        busy={busy}
        english={english}
        title={title}
        productName={productName}
      />
      {required && images.length === 0 ? (
        <p className={styles.required}>{english ? 'Add at least one photo to create this product.' : 'أضف صورة واحدة على الأقل لإنشاء المنتج.'}</p>
      ) : null}
    </div>
  );
}
