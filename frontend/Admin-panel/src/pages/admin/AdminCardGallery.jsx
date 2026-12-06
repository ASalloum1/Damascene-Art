// Photos of a saved card in the Admin «تعديل البطاقة» window, ported from the approved #98 design A
// (`prototype/product-multi-images` @ e13c4f18, the direct edit window): the live gallery grid saved
// through `/api/admin/products/{product}/images…`, then the «مشهد تسويقي» section. A generated scene
// joins the gallery only on an explicit «إضافة إلى المعرض», last and never as the primary.
import { useCallback, useRef, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import MarketingSceneSection from '../../../../shared/MarketingSceneSection.jsx';
import ProductGalleryEditor from '../../../../shared/ProductGalleryEditor.jsx';
import * as productImagesApi from '../../api/productImagesApi.js';
import { fetchSceneThemes, generateMarketingScene, saveMarketingScene } from '../../api/sceneMarketingApi.js';

const EMPTY_SCENE = { id: null, url: '' };

/** Saved gallery URLs point at the backend's public disk; read them through this origin's `/storage` proxy. */
function sameOriginImageUrl(url) {
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.pathname.startsWith('/storage/') ? `${parsed.pathname}${parsed.search}` : url;
  } catch {
    return url;
  }
}

async function sourceImageFile(image) {
  if (image.file) return image.file;
  const response = await fetch(sameOriginImageUrl(image.url), { credentials: 'same-origin' });
  if (!response.ok) throw Object.assign(new Error(`Source photo request failed with status ${response.status}`), { status: response.status });
  const blob = await response.blob();
  const extension = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
  return new File([blob], `source-${image.productImageId ?? 'photo'}.${extension}`, { type: blob.type || 'image/jpeg' });
}

/**
 * @param product the saved card ({ id, name })
 * @param onGalleryChanged called after the saved gallery changed (an edit or an added scene),
 *   so the catalog can refresh its primary photo when the window closes
 */
export default function AdminCardGallery({ product, onGalleryChanged }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [images, setImages] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [sourceImageId, setSourceImageId] = useState(null);
  const [scene, setScene] = useState(EMPTY_SCENE);
  const [sceneAdded, setSceneAdded] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [sceneError, setSceneError] = useState('');
  const loadsRef = useRef(0);
  const themeIdRef = useRef(null);

  const handleGalleryChange = useCallback((next) => {
    setImages(next);
    // The first call is the initial load; every later one follows a saved edit or reload.
    loadsRef.current += 1;
    if (loadsRef.current > 1) onGalleryChanged?.();
  }, [onGalleryChanged]);

  async function generate(sourceImage) {
    setGenerating(true);
    setSceneError('');
    try {
      if (!themeIdRef.current) {
        const { themes } = await fetchSceneThemes();
        themeIdRef.current = themes[0]?.id ?? null;
        if (!themeIdRef.current) throw Object.assign(new Error('No scene themes are available.'), { status: 503 });
      }
      const imageFile = await sourceImageFile(sourceImage);
      const generated = await generateMarketingScene({ imageFile, themeId: themeIdRef.current, productId: product.id });
      setScene({ id: generated.id, url: generated.image_url });
      setSceneAdded(false);
    } catch (error) {
      console.error('AdminCardGallery.generate: scene generation failed', { productId: product.id, status: error?.status, errorCode: error?.errorCode });
      setSceneError(english ? 'The marketing scene could not be generated. Try again.' : 'تعذّر توليد المشهد التسويقي. حاول مجدداً.');
    } finally {
      setGenerating(false);
    }
  }

  async function addSceneToGallery() {
    if (!scene.id || sceneAdded) return;
    // Shown as added (and disabled) while the save runs; a failed save restores the button.
    setSceneAdded(true);
    setSceneError('');
    try {
      await saveMarketingScene(scene.id);
      setReloadKey((key) => key + 1);
    } catch (error) {
      setSceneAdded(false);
      console.error('AdminCardGallery.addSceneToGallery: scene save failed', { productId: product.id, sceneId: scene.id, status: error?.status });
      setSceneError(error?.status === 422
        ? (english ? 'The gallery already has 5 photos. Delete one, then add the scene.' : 'اكتمل المعرض بخمس صور. احذف صورة ثم أضف المشهد.')
        : (english ? 'The scene could not be added to the gallery. Try again.' : 'تعذّرت إضافة المشهد إلى المعرض. حاول مجدداً.'));
    }
  }

  return (
    <>
      <ProductGalleryEditor
        productId={product.id}
        api={productImagesApi}
        onChange={handleGalleryChange}
        reloadKey={reloadKey}
        title={english ? 'Manage Product Photos' : 'إدارة صور المنتج'}
        productName={product.name}
      />
      <MarketingSceneSection
        images={images}
        sourceImageId={sourceImageId}
        onSourceImageIdChange={setSourceImageId}
        sceneImage={scene.url}
        generating={generating}
        error={sceneError}
        onGenerate={generate}
        onAddSceneToGallery={addSceneToGallery}
        sceneAdded={sceneAdded}
        english={english}
      />
    </>
  );
}
