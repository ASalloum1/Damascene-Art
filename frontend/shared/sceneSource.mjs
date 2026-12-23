// Shared by the «مشهد تسويقي» windows (#131): reading a gallery photo as the scene source, and the
// toast a direct addition shows when its approved scene still awaits publication (ADR 0011).

const SAME_ORIGIN_PATH = /^\/(storage|api)\//;
const EXTENSIONS = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };

/** Saved image URLs may name the backend origin; read `/storage` and `/api` paths through this origin's proxy. */
export function sameOriginImagePath(url, origin) {
  try {
    const parsed = new URL(url, origin);
    return SAME_ORIGIN_PATH.test(parsed.pathname) ? `${parsed.pathname}${parsed.search}` : url;
  } catch {
    return url;
  }
}

/**
 * The gallery photo a scene is generated from (#97 §3): the picked one while it is still in the
 * gallery, otherwise the primary, otherwise the first photo; null without photos.
 */
export function activeSceneSource(images, sourceImageId) {
  if (!Array.isArray(images) || images.length === 0) return null;
  if (sourceImageId != null) {
    const picked = images.find((image) => image.id === sourceImageId);
    if (picked) return picked;
  }
  return images.find((image) => image.isPrimary) || images[0];
}

/**
 * The chosen gallery photo as a `File` for scene generation: a local upload as is, a saved photo
 * fetched through this origin.
 */
export async function sceneSourceFile(image, { origin, fetcher = (...args) => fetch(...args) } = {}) {
  if (image.file) return image.file;
  const response = await fetcher(sameOriginImagePath(image.url, origin), { credentials: 'same-origin' });
  if (!response.ok) throw Object.assign(new Error(`Source photo request failed with status ${response.status}`), { status: response.status });
  const blob = await response.blob();
  const type = blob.type || 'image/jpeg';
  return new File([blob], `scene-source-${image.productImageId ?? 'photo'}.${EXTENSIONS[type] ?? 'jpg'}`, { type });
}

/**
 * @param result the direct-add response (`{ request }`)
 * @param success `{ en, ar }` the window's own confirmation
 * @returns `{ message, type }` for the app's toast
 */
export function directAddResultToast(result, { english, success }) {
  if (result?.request?.scene_publication_pending) {
    return {
      message: english
        ? 'The product was added, but its marketing scene could not be published yet. Add it again from «Edit Product & Photos».'
        : 'أُضيف المنتج، لكن تعذّر نشر المشهد التسويقي بعد. أضفه مجدداً من «تعديل المنتج وصوره».',
      type: 'warning',
    };
  }
  return { message: english ? success.en : success.ar, type: 'success' };
}
