// Product gallery state transitions, ported from the approved #98 prototype
// (`prototype/product-multi-images` @ e13c4f18, productMultiImagesPrototypeData.js).
//
// A gallery image is `{ id: string, url, isPrimary, sortOrder, source, name?, nameEn?,
// reviewChange?: 'added' | 'removed', keepOnRemove?, file?, ...payload }`.
// Staff order is kept exactly as arranged; the primary flag is independent of position
// (spec #131 ordering decision). Images marked `removed` are proposal-only: they never
// count toward the limit and never become primary.

export function requiredPhotoMessage(english) {
  return english ? 'Add at least one photo to create this product.' : 'أضف صورة واحدة على الأقل لإنشاء المنتج.';
}

export const MAX_GALLERY_IMAGES = 5;
export const MAX_GALLERY_IMAGE_BYTES = 5 * 1024 * 1024;
export const GALLERY_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const GALLERY_ACCEPT = GALLERY_IMAGE_TYPES.join(',');

let idCounter = 0;
function nextImageId(prefix) {
  idCounter += 1;
  const random = globalThis.crypto?.randomUUID?.();
  return `${prefix}-${random || `${Date.now()}-${idCounter}`}`;
}

const isRemoved = (image) => image?.reviewChange === 'removed';

export function activeImagesCount(list = []) {
  return Array.isArray(list) ? list.filter((image) => !isRemoved(image)).length : 0;
}

/** Contiguous sortOrder and exactly one primary among active images. */
export function normalizeImages(list = []) {
  if (!Array.isArray(list) || list.length === 0) return [];
  let seenPrimary = false;
  const mapped = list.map((image, index) => {
    const primary = !isRemoved(image) && Boolean(image.isPrimary) && !seenPrimary;
    if (primary) seenPrimary = true;
    return { ...image, sortOrder: index, isPrimary: primary };
  });
  if (!seenPrimary) {
    const firstActive = mapped.findIndex((image) => !isRemoved(image));
    if (firstActive !== -1) mapped[firstActive] = { ...mapped[firstActive], isPrimary: true };
  }
  return mapped;
}

/**
 * Validates picked files one by one and appends the accepted ones.
 * Errors are `{ code: 'type' | 'size' | 'limit', fileName, size }`; see galleryErrorMessage.
 */
export function addFilesToImages(current = [], files = [], options = {}) {
  const {
    maxImages = MAX_GALLERY_IMAGES,
    createUrl = (file) => URL.createObjectURL(file),
    reviewChange = null,
  } = options;
  const errors = [];
  const added = [];
  let count = activeImagesCount(current);

  for (const file of files) {
    const fileName = file?.name || '';
    const size = Number(file?.size ?? 0);
    if (!GALLERY_IMAGE_TYPES.includes(file?.type || '')) {
      errors.push({ code: 'type', fileName, size });
      continue;
    }
    if (size > MAX_GALLERY_IMAGE_BYTES) {
      errors.push({ code: 'size', fileName, size });
      continue;
    }
    if (count >= maxImages) {
      errors.push({ code: 'limit', fileName, size });
      continue;
    }
    const url = createUrl(file);
    if (!url) continue;
    added.push({
      id: nextImageId('draft'),
      url,
      file,
      isPrimary: count === 0,
      source: 'uploaded',
      name: fileName,
      fileSizeBytes: size,
      ...(reviewChange ? { reviewChange } : {}),
    });
    count += 1;
  }

  return { nextImages: normalizeImages([...current, ...added]), added, errors, addedCount: added.length };
}

/** Validation only, for the live editor that uploads accepted files itself. */
export function acceptGalleryFiles(current = [], files = [], options = {}) {
  const { added, errors } = addFilesToImages(current, files, { ...options, createUrl: () => 'pending' });
  return { accepted: added.map((image) => image.file), errors };
}

export function setPrimaryImage(list = [], id) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const target = list.find((image) => image.id === id);
  if (!target || isRemoved(target)) return normalizeImages(list);
  return list.map((image, index) => ({ ...image, sortOrder: index, isPrimary: image.id === id }));
}

export function moveImage(list = [], fromIndex, toIndex) {
  if (!Array.isArray(list)) return [];
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length || fromIndex === toIndex) {
    return normalizeImages(list);
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return normalizeImages(copy);
}

/** Applies a full id order from drag and drop; an incomplete order is ignored. */
export function reorderImages(list = [], ids = []) {
  const byId = new Map(list.map((image) => [String(image.id), image]));
  const ordered = ids.map((id) => byId.get(String(id))).filter(Boolean);
  if (ordered.length !== list.length || new Set(ordered).size !== list.length) return normalizeImages(list);
  return normalizeImages(ordered);
}

/**
 * Deletes an image. Saved catalog images in a proposal (`keepOnRemove`) are marked
 * `removed` instead of dropped. Deleting the primary promotes the first remaining
 * active image by order; the last active image cannot be deleted.
 */
export function removeImage(list = [], id) {
  const current = Array.isArray(list) ? list : [];
  const target = current.find((image) => image.id === id);
  if (!target) return { blocked: false, nextImages: normalizeImages(current), promotedImage: null, error: null };

  if (isRemoved(target)) {
    if (target.keepOnRemove) {
      return { blocked: true, nextImages: normalizeImages(current), promotedImage: null, error: { code: 'keep-existing' } };
    }
    return { blocked: false, nextImages: normalizeImages(current.filter((image) => image.id !== id)), promotedImage: null, error: null };
  }

  if (activeImagesCount(current) <= 1) {
    return { blocked: true, nextImages: normalizeImages(current), promotedImage: null, error: { code: 'last-image' } };
  }

  const remaining = target.keepOnRemove
    ? current.map((image) => (image.id === id ? { ...image, isPrimary: false, reviewChange: 'removed' } : image))
    : current.filter((image) => image.id !== id);
  const nextImages = normalizeImages(remaining.map((image) => (target.isPrimary ? { ...image, isPrimary: false } : image)));
  const promotedImage = target.isPrimary ? nextImages.find((image) => image.isPrimary) ?? null : null;
  return { blocked: false, nextImages, promotedImage, error: null };
}

export function restoreImageFromRemoval(list = [], id, { maxImages = MAX_GALLERY_IMAGES } = {}) {
  if (activeImagesCount(list) >= maxImages) {
    return { blocked: true, nextImages: normalizeImages(list), error: { code: 'limit' } };
  }
  const nextImages = normalizeImages(list.map((image) => {
    if (image.id !== id) return image;
    const rest = { ...image };
    delete rest.reviewChange;
    return rest;
  }));
  return { blocked: false, nextImages, error: null };
}

/**
 * Appends a generated marketing scene once (matched by id or url). It never changes the
 * primary; the ordinary «تعيين كرئيسية» control can promote it later.
 */
export function addSceneToImages(list = [], scene, { maxImages = MAX_GALLERY_IMAGES } = {}) {
  const base = normalizeImages(list);
  if (!scene?.url) return { added: false, nextImages: base, error: null };
  const exists = base.some((image) => !isRemoved(image) && (image.id === scene.id || image.url === scene.url));
  if (exists) return { added: false, nextImages: base, error: null };
  if (activeImagesCount(base) >= maxImages) return { added: false, nextImages: base, error: { code: 'limit' } };
  const entry = { name: '', ...scene, id: String(scene.id ?? nextImageId('scene')), source: 'marketing_scene', isPrimary: base.length === 0 };
  return { added: true, nextImages: normalizeImages([...base, entry]), error: null };
}

/**
 * An add-window scene (a product-less draft from `POST /api/staff/scene/marketing`) as a gallery
 * image. Its `draftImageId` is the draft UUID, so a proposal manifest submits it as
 * `{ draft_image_id }` and a direct addition as `scene_draft_id`.
 */
export function draftSceneImage(draft) {
  return {
    id: `scene-${draft.id}`,
    url: draft.image_url,
    source: 'marketing_scene',
    sceneDraftId: draft.id,
    draftImageId: draft.id,
    name: 'مشهد تسويقي',
    nameEn: 'Marketing scene',
  };
}

/** The add-window scene currently in the gallery, if any (a submission carries at most one). */
export function gallerySceneDraftId(list = []) {
  return (list || []).find((image) => image.sceneDraftId && !isRemoved(image))?.sceneDraftId ?? null;
}

/** Appends an add-window scene like `addSceneToImages`, replacing an earlier add-window scene. */
export function addDraftSceneToImages(list = [], scene, options = {}) {
  const base = normalizeImages((list || []).filter((image) => !image.sceneDraftId || image.sceneDraftId === scene?.sceneDraftId));
  return addSceneToImages(base, scene, options);
}

/**
 * Multipart fields for a direct addition (`POST /{role}/product-requests/direct-add`):
 * `images[]` in gallery order, `primary_index` over the combined order and, with an add-window
 * scene, `scene_draft_id` and its `scene_index`.
 */
export function directAddGalleryFields(submission) {
  const fields = submission.files.map((file) => ['images[]', file]);
  fields.push(['primary_index', String(submission.primaryIndex)]);
  const sceneIndex = submission.entries.findIndex((entry) => entry.image?.sceneDraftId);
  if (sceneIndex !== -1) {
    fields.push(['scene_draft_id', submission.entries[sceneIndex].image.sceneDraftId]);
    fields.push(['scene_index', String(sceneIndex)]);
  }
  return fields;
}

/**
 * A review decision as sent by `ProductRequestReviewDialog`: JSON without a gallery, multipart when
 * the reviewer edited the proposal (`gallery` JSON string plus `images[]`).
 */
export function reviewRequestBody(payload) {
  if (!payload.gallery) return payload;
  const body = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (key === 'images') value.forEach((file) => body.append('images[]', file));
    else if (key === 'max_quantity_per_order' && value === null) body.append(key, '');
    else if (typeof value === 'boolean') body.append(key, value ? '1' : '0');
    else if (value !== undefined && value !== null) body.append(key, String(value));
  });
  return body;
}

/** Product details order: the primary first, then the others in staff order. */
export function orderedGalleryForDisplay(list = []) {
  const active = (list || []).filter((image) => !isRemoved(image));
  const primary = active.find((image) => image.isPrimary);
  return primary ? [primary, ...active.filter((image) => image !== primary)] : active;
}

export function imageDisplayLabel(image, index, lang = 'ar') {
  if (lang === 'en') return image?.nameEn || image?.name || `Photo ${index + 1}`;
  return image?.name || `صورة ${index + 1}`;
}

/** Saved `product_images` rows (live gallery routes) as gallery images in sort order. */
export function imagesFromProductGallery(rows = []) {
  return normalizeImages([...(rows || [])]
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (Number(a.row.sort_order ?? a.index) - Number(b.row.sort_order ?? b.index)) || a.index - b.index)
    .map(({ row }) => ({
      id: String(row.id),
      productImageId: row.id,
      url: row.image_url || row.url || row.image_path || '',
      isPrimary: Boolean(row.is_primary),
      source: row.source || 'uploaded',
    })));
}

/**
 * Draft gallery (add / direct-add forms): uploaded files in gallery order, the primary's
 * position among all entries, and every entry so a scene without a file keeps its place.
 */
export function draftGallerySubmission(list = []) {
  const images = normalizeImages(list).filter((image) => !isRemoved(image));
  return {
    files: images.filter((image) => image.file).map((image) => image.file),
    primaryIndex: Math.max(0, images.findIndex((image) => image.isPrimary)),
    entries: images.map((image) => ({ kind: image.file ? 'file' : image.source === 'marketing_scene' ? 'scene' : 'image', image })),
  };
}

/** Request proposal entries (ProposalGalleryEditor contract) as gallery images. */
export function proposalEntriesToImages(entries = [], { showChanges = true } = {}) {
  return normalizeImages((entries || []).map((entry, index) => {
    const existing = entry.product_image_id != null;
    const key = existing ? `image-${entry.product_image_id}` : entry.draft_image_id != null ? `draft-${entry.draft_image_id}` : `entry-${index}`;
    const removed = Boolean(entry.removed);
    const change = removed ? 'removed' : !existing && showChanges ? 'added' : null;
    return {
      id: key,
      url: entry.image_url ?? entry.image_path ?? '',
      source: entry.source ?? 'uploaded',
      isPrimary: Boolean(entry.is_primary) && !removed,
      keepOnRemove: existing,
      productImageId: entry.product_image_id ?? null,
      draftImageId: entry.draft_image_id ?? null,
      ...(change ? { reviewChange: change } : {}),
    };
  }));
}

/**
 * `{ manifest, files }` for a request proposal; new files are indexed by appearance. Images with
 * neither a saved id, a draft id nor a file cannot be submitted and are left out.
 */
export function buildProposalSubmission(list = [], { baseFingerprint = null, baseRevision = 0 } = {}) {
  const images = normalizeImages(list);
  const files = [];
  const submittable = images.filter((image) => image.productImageId != null || image.draftImageId != null || image.file);
  const entries = submittable.map((image) => {
    const value = image.productImageId != null
      ? { product_image_id: image.productImageId }
      : image.draftImageId != null
        ? { draft_image_id: image.draftImageId }
        : { new_image_index: files.push(image.file) - 1 };
    return { ...value, removed: isRemoved(image), is_primary: Boolean(image.isPrimary) };
  });
  return { manifest: { base_fingerprint: baseFingerprint ?? null, revision: baseRevision ?? 0, entries }, files };
}

function sizeText(bytes) {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * The name of the first file a 422 upload response rejects by a per-file rule
 * (`images.<index>`), '' when that file has no name, or null when no file was rejected.
 */
export function rejectedUploadName(errors, files = []) {
  const field = Object.keys(errors ?? {}).find((key) => /^images\.\d+$/.test(key));
  if (!field) return null;
  return files[Number(field.slice('images.'.length))]?.name ?? '';
}

// A 422 field from the live gallery routes (ProductImageGalleryController/Service) and the copy it gets.
// Per-file upload rules (`images.<n>`) are named by `rejectedUploadName`; the reorder route's per-entry
// rules answer on `order.<n>` and get the same copy as `order` (#243).
const SAVE_ERROR_CODES = { images: 'limit', image: 'last-image', order: 'gallery-changed', replacement_image_id: 'replacement' };

function saveErrorField(errors) {
  if (!errors) return null;
  for (const key of Object.keys(errors)) {
    const field = /^order\.\d+$/.test(key) ? 'order' : key;
    if (SAVE_ERROR_CODES[field]) return field;
  }
  return null;
}

/**
 * Staff copy for a failed save on the live gallery routes (`error` as the app's API client throws it:
 * `{ status, body: { errors } }`). The server's English text is never shown: the 422 field picks the
 * gallery's own message, and anything else gets its fallback.
 */
export function gallerySaveErrorMessage(error, files = [], lang = 'ar') {
  const errors = error?.status === 422 ? error.body?.errors : null;
  const rejectedName = rejectedUploadName(errors, files);
  if (rejectedName !== null) return galleryErrorMessage({ code: 'server-rejected', fileName: rejectedName }, lang);
  const field = saveErrorField(errors);
  return galleryErrorMessage({ code: field ? SAVE_ERROR_CODES[field] : 'save-failed' }, lang);
}

export function galleryErrorMessage(error, lang = 'ar', maxImages = MAX_GALLERY_IMAGES) {
  const en = lang === 'en';
  const name = error?.fileName || (en ? 'Image' : 'صورة');
  switch (error?.code) {
    case 'type':
      return en
        ? `Unsupported file type (${name}): only JPEG, PNG, and WebP are allowed.`
        : `صيغة الملف غير مدعومة (${name}): الصيغ المسموحة هي JPEG وPNG وWebP فقط.`;
    case 'size':
      return en
        ? `File "${name}" exceeds 5 MB (${sizeText(error.size)}).`
        : `حجم الملف "${name}" يتجاوز الحد الأقصى 5 MB (${sizeText(error.size)}).`;
    case 'server-rejected':
      return en
        ? `The server rejected "${name}": only JPEG, PNG, and WebP images up to 5 MB are allowed.`
        : `رفض الخادم الصورة "${name}": الصيغ المسموحة هي JPEG وPNG وWebP بحجم لا يتجاوز 5 MB.`;
    case 'limit':
      return en
        ? `Maximum limit reached (${maxImages} images per product). Remove one to add another.`
        : `تم الوصول للحد الأقصى (${maxImages} صور لكل منتج). احذف صورة لإضافة أخرى.`;
    case 'last-image':
      return en
        ? 'Cannot delete the last remaining photo: every product must keep at least 1 photo.'
        : 'لا يمكن حذف الصورة الوحيدة المتبقية: يجب أن يحتفظ كل منتج بصورة واحدة على الأقل.';
    case 'keep-existing':
      return en
        ? 'Saved product photos stay in the request. Use Keep Photo to cancel the removal.'
        : 'تبقى صور المنتج المحفوظة ضمن الطلب. استخدم «إبقاء الصورة» لإلغاء الحذف.';
    case 'gallery-changed':
      return en
        ? 'The gallery changed in another window. Check the photos shown now and try again.'
        : 'تغيّر المعرض في نافذة أخرى. راجع الصور المعروضة الآن ثم حاول مجدداً.';
    case 'replacement':
      return en
        ? 'Choose another photo in this gallery to become the primary.'
        : 'اختر صورة أخرى من هذا المعرض لتصبح الأساسية.';
    case 'save-failed':
      return en ? 'Could not save the gallery. Try again.' : 'تعذّر حفظ المعرض. حاول مجدداً.';
    default:
      return en ? 'The gallery could not be updated. Try again.' : 'تعذّر تحديث المعرض. حاول مجدداً.';
  }
}
