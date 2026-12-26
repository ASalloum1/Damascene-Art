// Proposed gallery for product requests (branch add/edit requests, reviewer adjustments): the
// approved #98 card grid in proposal mode. One gallery shows «مضافة» additions and
// «مطلوب حذفها» removals of saved photos with «إبقاء الصورة»; removals keep their slot in
// the manifest (the server requires every saved photo) but never count or become primary.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import ProductGalleryGrid from './ProductGalleryGrid.jsx';
import { addDraftSceneToImages, buildProposalSubmission, normalizeImages, proposalEntriesToImages, requiredPhotoMessage } from './productGallery.mjs';
import styles from './ProductGalleryEditor.module.css';

/**
 * @param baseFingerprint saved-gallery fingerprint the proposal was made against (null for a new product)
 * @param baseRevision proposal revision; when it changes, entries in `initialEntries` that are not
 *   shown yet (for example a scene the server added as a draft image) are appended
 * @param initialEntries `{ product_image_id | draft_image_id, image_url, source, is_primary, removed }[]`
 * @param onChange `({ manifest: { base_fingerprint, revision, entries }, files }, images) => void`;
 *   each manifest entry is `{ product_image_id | draft_image_id | new_image_index, removed, is_primary }`;
 *   `images` (gallery images) can feed MarketingSceneSection. A generated request scene reaches
 *   this gallery as a server `draft_image_id` entry: pass it in `initialEntries` and bump
 *   `baseRevision`; a URL-only image cannot be submitted and is left out of the manifest.
 * @param heading grid title; description optional hint under it
 * @param required shows the 1-photo minimum hint while the gallery is empty
 * @param refused the form was sent without a photo: the hint is now an error
 * @param readOnly view-only (decided requests)
 * @param appendImages add-window scenes (`draftSceneImage`) to append once each, last and never
 *   primary, without changing the revision (a new request's manifest stays at revision 0); a new
 *   add-window scene replaces an earlier one; pass a new array for each hand-over
 * @param showChanges overrides when «مضافة» / «مطلوب حذفها» badges show; by default they show
 *   against a saved gallery (a base fingerprint or any saved image)
 */
const NO_IMAGES = [];

export default function ProposalGalleryEditor({
  baseFingerprint = null,
  baseRevision = 0,
  initialEntries = [],
  onChange,
  heading,
  description,
  required = false,
  refused = false,
  readOnly = false,
  busy = false,
  productName,
  showChanges: showChangesOverride,
  appendImages = NO_IMAGES,
}) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const showChanges = showChangesOverride ?? (baseFingerprint != null || initialEntries.some((entry) => entry.product_image_id != null));
  const [images, setImages] = useState(() => proposalEntriesToImages(initialEntries, { showChanges }));
  const [syncedRevision, setSyncedRevision] = useState(baseRevision);
  const [appendedRevision, setAppendedRevision] = useState(baseRevision);
  const emittedRevision = useRef(baseRevision);
  const [syncedAppend, setSyncedAppend] = useState(appendImages);
  const [appendTick, setAppendTick] = useState(0);
  const emittedAppendTick = useRef(0);

  const emit = useCallback((next) => {
    setImages(next);
    onChange?.(buildProposalSubmission(next, { baseFingerprint, baseRevision }), next);
  }, [baseFingerprint, baseRevision, onChange, setImages]);

  // A new revision may carry entries the server added (for example a generated scene); append
  // the ones not shown yet during render, then report the new manifest after commit.
  if (baseRevision !== syncedRevision) {
    setSyncedRevision(baseRevision);
    const incoming = proposalEntriesToImages(initialEntries, { showChanges });
    const shown = new Set(images.map((image) => image.id));
    const additions = incoming.filter((image) => !shown.has(image.id)).map((image) => ({ ...image, isPrimary: false }));
    if (additions.length) {
      setImages(normalizeImages([...images, ...additions]));
      setAppendedRevision(baseRevision);
    }
  }

  // Add-window scenes the window hands over are appended during render, then reported after commit.
  if (appendImages !== syncedAppend) {
    setSyncedAppend(appendImages);
    let next = images;
    for (const image of appendImages) next = addDraftSceneToImages(next, showChanges ? { ...image, reviewChange: 'added' } : image).nextImages;
    if (next !== images) {
      setImages(next);
      setAppendTick((tick) => tick + 1);
    }
  }

  useEffect(() => {
    if (emittedAppendTick.current === appendTick) return;
    emittedAppendTick.current = appendTick;
    onChange?.(buildProposalSubmission(images, { baseFingerprint, baseRevision }), images);
  }, [appendTick, baseFingerprint, baseRevision, images, onChange]);

  useEffect(() => {
    if (emittedRevision.current === appendedRevision) return;
    emittedRevision.current = appendedRevision;
    onChange?.(buildProposalSubmission(images, { baseFingerprint, baseRevision }), images);
  }, [appendedRevision, baseFingerprint, baseRevision, images, onChange]);

  const title = heading || (english ? 'Proposed Product Photos' : 'صور المنتج المقترحة');

  return (
    <div className={styles.editor}>
      <ProductGalleryGrid
        images={images}
        onChange={emit}
        readOnly={readOnly}
        busy={busy}
        english={english}
        title={title}
        productName={productName}
        addedChange={showChanges ? 'added' : null}
      />
      {description ? <p className={styles.status}>{description}</p> : null}
      {required && images.length === 0 ? (
        <p className={styles.required} role={refused ? 'alert' : undefined} data-refused={refused}>{requiredPhotoMessage(english)}</p>
      ) : null}
    </div>
  );
}
