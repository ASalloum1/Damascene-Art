// Photos of a saved card in the Admin and online «تعديل البطاقة» windows, ported from the approved
// #98 design A (`prototype/product-multi-images` @ e13c4f18, the direct edit window): the live gallery
// grid saved through `/api/{admin|online-manager}/products/{product}/images…`, then the «مشهد تسويقي»
// section. A generated scene joins the gallery only on an explicit «إضافة إلى المعرض», last and never
// as the primary. Mount it with `key={productId}` so another card starts from a clean scene.
import { useCallback, useRef, useState } from 'react';
import MarketingSceneSection from './MarketingSceneSection.jsx';
import ProductGalleryEditor from './ProductGalleryEditor.jsx';
import { isPublicationPending } from './marketingSceneCopy.mjs';
import { useSceneDraft } from './useSceneDraft.js';
import { sceneSourceFile } from './sceneSource.mjs';
import useSceneAllowance from './marketingScene/useSceneAllowance.js';


/**
 * @param productId the saved card
 * @param productName used in the gallery's lightbox title
 * @param imagesApi the app's `src/api/productImagesApi.js` module (see ProductGalleryEditor)
 * @param sceneApi `{ fetchSceneAllowance, fetchSceneThemes, generateMarketingScene, saveMarketingScene }` from the app's `sceneMarketingApi.js`
 * @param onGalleryChanged called after the saved gallery changed (an edit or an added scene),
 *   so the catalog can refresh its primary photo when the window closes
 * @param notify the app's toast (`({ message, type }) => void`), where a failed gallery save shows (ADR 0034)
 */
export default function LiveCardGallery({ productId, productName, imagesApi, sceneApi, english = false, onGalleryChanged, notify }) {
  const [images, setImages] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [sceneAdded, setSceneAdded] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [sceneError, setSceneError] = useState('');
  // ADR 0011: the scene was approved but not yet copied to the gallery; the same save retries it.
  const [publicationPending, setPublicationPending] = useState(false);
  const { scene, generated: setGenerated, sourceImageId, select, cleared } = useSceneDraft(images, sceneAdded || publicationPending);
  const loadsRef = useRef(0);
  const themeIdRef = useRef(null);
  // #243: the gallery photo the added scene became, found on the first reload after the save.
  const [sceneImageId, setSceneImageId] = useState(null);
  const scenesBeforeSaveRef = useRef(null);

  const handleGalleryChange = useCallback((next) => {
    setImages(next);
    const before = scenesBeforeSaveRef.current;
    const saved = before && next.find((image) => image.source === 'marketing_scene' && !before.has(image.productImageId));
    if (saved) {
      scenesBeforeSaveRef.current = null;
      setSceneImageId(saved.productImageId);
    }
    // The first call is the initial load; every later one follows a saved edit or reload.
    loadsRef.current += 1;
    if (loadsRef.current > 1) onGalleryChanged?.();
  }, [onGalleryChanged]);

  const { allowance, refresh: refreshAllowance } = useSceneAllowance(sceneApi.fetchSceneAllowance);

  async function generate(sourceImage) {
    setGenerating(true);
    setSceneError('');
    try {
      // The approved section has no theme picker; the first configured theme is used.
      const [themeId, imageFile] = await Promise.all([
        themeIdRef.current ?? sceneApi.fetchSceneThemes().then(({ themes }) => themes?.[0]?.id ?? null),
        sceneSourceFile(sourceImage, { origin: window.location.origin }),
      ]);
      if (!themeId) throw Object.assign(new Error('No scene themes are available.'), { status: 503 });
      themeIdRef.current = themeId;
      const generated = await sceneApi.generateMarketingScene({ imageFile, themeId, productId });
      setGenerated({ id: generated.id, url: generated.image_url }, sourceImage);
      setSceneAdded(false);
      setSceneImageId(null);
      setPublicationPending(false);
    } catch (error) {
      console.error('LiveCardGallery.generate: scene generation failed', { productId, status: error?.status, errorCode: error?.errorCode });
      setSceneError(english ? 'The marketing scene could not be generated. Try again.' : 'تعذّر توليد المشهد التسويقي. حاول مجدداً.');
    } finally {
      setGenerating(false);
      refreshAllowance();
    }
  }

  // Deleting the scene's photo from the gallery leaves the generated scene stored (16.16): the
  // section keeps its preview, stops saying it was added, and can add it to the gallery again.
  const sceneRemoved = sceneImageId != null && !images.some((image) => image.productImageId === sceneImageId);
  const sceneInGallery = sceneAdded && !sceneRemoved;

  async function addSceneToGallery() {
    if (!scene?.id || sceneInGallery) return;
    // Shown as added (and disabled) while the save runs; a failed save restores the button.
    setSceneAdded(true);
    setSceneImageId(null);
    setSceneError('');
    scenesBeforeSaveRef.current = new Set(images.filter((image) => image.source === 'marketing_scene').map((image) => image.productImageId));
    try {
      await sceneApi.saveMarketingScene(scene.id);
      setPublicationPending(false);
      setReloadKey((key) => key + 1);
    } catch (error) {
      setSceneAdded(false);
      scenesBeforeSaveRef.current = null;
      console.error('LiveCardGallery.addSceneToGallery: scene save failed', { productId, sceneId: scene.id, status: error?.status });
      const pending = isPublicationPending(error);
      setPublicationPending(pending);
      setSceneError(pending
        ? (english
          ? 'The scene is approved but still waiting to publish to the gallery. Its image is saved: retry publishing.'
          : 'اعتُمد المشهد، لكنه ينتظر النشر في المعرض. بقيت صورته محفوظة: أكمل النشر.')
        : error?.status === 422
        ? (english ? 'The gallery already has 5 photos. Delete one, then add the scene.' : 'اكتمل المعرض بخمس صور. احذف صورة ثم أضف المشهد.')
        : (english ? 'The scene could not be added to the gallery. Try again.' : 'تعذّرت إضافة المشهد إلى المعرض. حاول مجدداً.'));
    }
  }

  return (
    <>
      <ProductGalleryEditor
        productId={productId}
        api={imagesApi}
        onChange={handleGalleryChange}
        reloadKey={reloadKey}
        title={english ? 'Manage Product Photos' : 'إدارة صور المنتج'}
        productName={productName}
        notify={notify}
      />
      <MarketingSceneSection
        images={images}
        sourceImageId={sourceImageId}
        onSourceImageIdChange={select}
        generatedFrom={scene?.generatedFrom}
        cleared={cleared}
        sceneImage={scene?.url ?? ''}
        generating={generating}
        error={sceneError}
        onGenerate={generate}
        onAddSceneToGallery={addSceneToGallery}
        sceneAdded={sceneInGallery}
        allowance={allowance}
        unkept={generating ? 'generating' : scene && !sceneInGallery ? 'picture' : null}
        addLabel={publicationPending ? (english ? 'Retry scene publishing' : 'إكمال نشر المشهد') : ''}
        english={english}
      />
    </>
  );
}
