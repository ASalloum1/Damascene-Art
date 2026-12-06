// «مشهد تسويقي» for add windows (#131: branch add, branch edit request, online add, Admin
// direct-add), as in the approved #98 prototype (`prototype/product-multi-images` @ e13c4f18,
// ProductIntakeDialogPrototype + MarketingSceneDraftPrototype). The scene is generated as a
// product-less staff draft before the card or request exists; «إضافة إلى المعرض» hands the window a
// gallery image (`draftSceneImage`) that it appends to its own gallery, last and never primary.
// The window's submission then references the draft (`scene_draft_id` / `draft_image_id`).
import { useRef, useState } from 'react';
import MarketingSceneSection from './MarketingSceneSection.jsx';
import { draftSceneImage, galleryErrorMessage } from './productGallery.mjs';
import { sceneSourceFile } from './sceneSource.mjs';

/**
 * @param images the window's gallery images (draft or proposal)
 * @param onAddScene `(sceneImage) => { added, error }`; the window appends the scene with
 *   `addDraftSceneToImages` (draft) or forwards it to `ProposalGalleryEditor`'s `appendImages`
 * @param api `{ fetchSceneThemes, generateMarketingScene }` from the app's `sceneMarketingApi.js`
 */
export default function DraftMarketingScene({ images = [], onAddScene, api, english = false, busy = false }) {
  const [sourceImageId, setSourceImageId] = useState(null);
  const [scene, setScene] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const themeIdRef = useRef(null);
  const sceneAdded = scene ? images.some((image) => image.sceneDraftId === scene.sceneDraftId && image.reviewChange !== 'removed') : false;

  async function generate(sourceImage) {
    setGenerating(true);
    setError('');
    try {
      if (!themeIdRef.current) {
        const { themes } = await api.fetchSceneThemes();
        themeIdRef.current = themes?.[0]?.id ?? null;
        if (!themeIdRef.current) throw Object.assign(new Error('No scene themes are available.'), { status: 503 });
      }
      const imageFile = await sceneSourceFile(sourceImage, { origin: window.location.origin });
      const draft = await api.generateMarketingScene({ imageFile, themeId: themeIdRef.current });
      setScene(draftSceneImage(draft));
    } catch (generateError) {
      console.error('DraftMarketingScene.generate: scene generation failed', { status: generateError?.status, errorCode: generateError?.errorCode });
      setError(english ? 'The marketing scene could not be generated. Try again.' : 'تعذّر توليد المشهد التسويقي. حاول مجدداً.');
    } finally {
      setGenerating(false);
    }
  }

  function addToGallery() {
    if (!scene || sceneAdded) return;
    const result = onAddScene?.(scene);
    setError(result?.error ? galleryErrorMessage(result.error, english ? 'en' : 'ar') : '');
  }

  return (
    <MarketingSceneSection
      images={images}
      sourceImageId={sourceImageId}
      onSourceImageIdChange={setSourceImageId}
      sceneImage={scene?.url ?? ''}
      generating={generating || busy}
      error={error}
      onGenerate={generate}
      onAddSceneToGallery={addToGallery}
      sceneAdded={sceneAdded}
      english={english}
    />
  );
}
