// Throwaway prototype data pool & pure state helpers for Issue #98 (multi-image product management).
import mosaicPhoto from '../assets/mosaic-box-prototype.png';
import vaseSource from '../assets/marketing-vase-source-prototype.png';
import platePhoto from '../assets/product-catalog-demo.png';
import vaseScene from '../assets/marketing-vase-scene-prototype.png';
import mosaicScene from '../assets/marketing-mosaic-scene-prototype.png';
import { prototypePhoto } from './productRequestPrototypePhotos.js';

export const MAX_PRODUCT_IMAGES = 5;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const SAMPLE_PHOTO_POOL = [
  {
    key: 'sample-mosaic',
    url: mosaicPhoto,
    nameAr: 'صندوق موزاييك (زاوية أمامية)',
    nameEn: 'Mosaic box (front angle)',
    type: 'image/png',
    size: 676011,
  },
  {
    key: 'sample-vase',
    url: vaseSource,
    nameAr: 'مزهرية زجاجية (لقطة استوديو)',
    nameEn: 'Glass vase (studio shot)',
    type: 'image/png',
    size: 1916120,
  },
  {
    key: 'sample-plate',
    url: platePhoto,
    nameAr: 'صحن نحاسي منقوش (تفصيل النقش)',
    nameEn: 'Engraved copper plate (motif detail)',
    type: 'image/png',
    size: 2723515,
  },
  {
    key: 'sample-vase-scene',
    url: vaseScene,
    nameAr: 'مشهد ديكوري للمزهرية',
    nameEn: 'Vase styled interior view',
    type: 'image/png',
    size: 2433172,
  },
  {
    key: 'sample-mosaic-scene',
    url: mosaicScene,
    nameAr: 'مشهد ديكوري لصندوق الموزاييك',
    nameEn: 'Mosaic box styled view',
    type: 'image/png',
    size: 2760951,
  },
];

let uidCounter = 100;
export function nextImageId(prefix = 'img') {
  uidCounter += 1;
  return `${prefix}-${Date.now()}-${uidCounter}`;
}

export function formatBytes(bytes, lang = 'ar') {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return lang === 'en' ? `${mb.toFixed(1)} MB` : `${mb.toFixed(1)} م.ب`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return lang === 'en' ? `${kb} KB` : `${kb} ك.ب`;
}

export function makePrototypeImage({
  id,
  url,
  isPrimary = false,
  sortOrder = 0,
  source = 'uploaded',
  name = '',
  nameEn = '',
  fileSizeBytes = 0,
  reviewChange = null,
}) {
  return {
    id: id || nextImageId(),
    url,
    isPrimary: reviewChange === 'removed' ? false : Boolean(isPrimary),
    sortOrder,
    source,
    name,
    nameEn,
    fileSizeBytes,
    ...(reviewChange ? { reviewChange } : {}),
  };
}

export function activeImagesCount(list = []) {
  if (!Array.isArray(list)) return 0;
  return list.filter((img) => img.reviewChange !== 'removed').length;
}

/**
 * Ensures contiguous sortOrder (0..n-1) and exactly one isPrimary image
 * among active (non-removed) items whenever active items exist.
 */
export function normalizeImages(list = []) {
  if (!Array.isArray(list) || list.length === 0) return [];
  let seenPrimary = false;
  const mapped = list.map((img, idx) => {
    const isRemoved = img.reviewChange === 'removed';
    const isPrim = !isRemoved && Boolean(img.isPrimary) && !seenPrimary;
    if (isPrim) seenPrimary = true;
    return {
      ...img,
      sortOrder: idx,
      isPrimary: isPrim,
    };
  });
  if (!seenPrimary) {
    const firstActiveIdx = mapped.findIndex((img) => img.reviewChange !== 'removed');
    if (firstActiveIdx !== -1) {
      mapped[firstActiveIdx] = { ...mapped[firstActiveIdx], isPrimary: true };
    }
  }
  return mapped;
}

/**
 * Validates and appends real File objects or synthetic sample items.
 * First added active image becomes primary automatically when active count was 0.
 */
export function addFilesToImages(current = [], files = [], lang = 'ar') {
  const isEn = lang === 'en';
  const errors = [];
  const added = [];
  let count = activeImagesCount(current);

  for (const file of files) {
    if (count >= MAX_PRODUCT_IMAGES) {
      errors.push(
        isEn
          ? `Maximum limit reached (${MAX_PRODUCT_IMAGES} images per product). Remove one to add another.`
          : `تم الوصول للحد الأقصى (${MAX_PRODUCT_IMAGES} صور لكل منتج). احذف صورة لإضافة أخرى.`
      );
      break;
    }

    const mime = file?.type || '';
    const size = Number(file?.size ?? 0);
    const displayFileName = file?.name || (isEn ? 'Image' : 'صورة');

    if (!ACCEPTED_IMAGE_TYPES.includes(mime)) {
      errors.push(
        isEn
          ? `Unsupported file type (${displayFileName}): only JPEG, PNG, and WebP are allowed.`
          : `صيغة الملف غير مدعومة (${displayFileName}): الصيغ المسموحة هي JPEG وPNG وWebP فقط.`
      );
      continue;
    }

    if (size > MAX_IMAGE_BYTES) {
      errors.push(
        isEn
          ? `File "${displayFileName}" exceeds 5 MB (${formatBytes(size, 'en')}).`
          : `حجم الملف "${displayFileName}" يتجاوز الحد الأقصى 5 MB (${formatBytes(size, 'ar')}).`
      );
      continue;
    }

    const url = file._sampleUrl || (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '');
    if (!url) continue;

    added.push(
      makePrototypeImage({
        id: nextImageId(),
        url,
        isPrimary: count === 0,
        sortOrder: current.length + added.length,
        source: file._source || 'uploaded',
        name: file.nameAr || file.name || '',
        nameEn: file.nameEn || file.name || '',
        fileSizeBytes: size,
      })
    );
    count += 1;
  }

  const nextImages = normalizeImages([...current, ...added]);
  return { nextImages, errors, addedCount: added.length };
}

export function setPrimaryImage(list = [], id) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const target = list.find((img) => img.id === id);
  if (!target || target.reviewChange === 'removed') return normalizeImages(list);
  return list.map((img, idx) => ({
    ...img,
    sortOrder: idx,
    isPrimary: img.id === id,
  }));
}

export function removeImage(list = [], id, lang = 'ar') {
  const isEn = lang === 'en';
  if (!Array.isArray(list)) {
    return { blocked: true, nextImages: [], promotedImage: null, message: '' };
  }
  const target = list.find((img) => img.id === id);
  if (!target) {
    return {
      blocked: false,
      nextImages: normalizeImages(list),
      promotedImage: null,
      notice: '',
    };
  }

  if (target.reviewChange === 'removed') {
    return {
      blocked: false,
      nextImages: normalizeImages(list.filter((img) => img.id !== id)),
      promotedImage: null,
      notice: isEn ? 'Removed deletion item from request.' : 'تم استبعاد طلب الحذف من القائمة.',
    };
  }

  const activeCount = activeImagesCount(list);
  if (activeCount <= 1) {
    return {
      blocked: true,
      nextImages: normalizeImages(list),
      promotedImage: null,
      message: isEn
        ? 'Cannot delete the last remaining photo: every product must keep at least 1 photo.'
        : 'لا يمكن حذف الصورة الوحيدة المتبقية: يجب أن يحتفظ كل منتج بصورة واحدة على الأقل.',
    };
  }

  const remaining = list.filter((img) => img.id !== id);
  const removedWasPrimary = Boolean(target.isPrimary);

  let promotedImage = null;
  if (removedWasPrimary) {
    const removedIdx = list.findIndex((img) => img.id === id);
    const activeRemaining = remaining.filter((img) => img.reviewChange !== 'removed');
    if (activeRemaining.length > 0) {
      const nextActiveAfter = remaining.slice(removedIdx).find((img) => img.reviewChange !== 'removed');
      const promotedTarget = nextActiveAfter || activeRemaining[activeRemaining.length - 1];
      const updated = normalizeImages(
        remaining.map((img) => ({
          ...img,
          isPrimary: img.id === promotedTarget.id,
        }))
      );
      const promotedIdx = updated.findIndex((img) => img.id === promotedTarget.id);
      promotedImage = updated[promotedIdx];
      const promotedLabel = isEn
        ? (promotedImage.nameEn || promotedImage.name || `Photo ${promotedIdx + 1}`)
        : (promotedImage.name || `الصورة رقم ${promotedIdx + 1}`);
      return {
        blocked: false,
        nextImages: updated,
        promotedImage,
        notice: isEn
          ? `Primary photo removed. "${promotedLabel}" was automatically promoted to primary.`
          : `تم حذف الصورة الأساسية، وترقية "${promotedLabel}" تلقائياً لتصبح الصورة الأساسية.`,
      };
    }
  }

  return {
    blocked: false,
    nextImages: normalizeImages(remaining),
    promotedImage: null,
    notice: isEn ? 'Photo removed from gallery.' : 'تمت إزالة الصورة من المعرض.',
  };
}

export function restoreImageFromRemoval(list = [], id, lang = 'ar') {
  const isEn = lang === 'en';
  if (activeImagesCount(list) >= MAX_PRODUCT_IMAGES) {
    return {
      blocked: true,
      nextImages: normalizeImages(list),
      message: isEn
        ? `Cannot keep photo: active gallery already has ${MAX_PRODUCT_IMAGES} photos.`
        : `لا يمكن الإبقاء على الصورة: المعرض النشط يحوي ${MAX_PRODUCT_IMAGES} صور بالفعل.`,
    };
  }
  const nextImages = normalizeImages(
    list.map((img) => {
      if (img.id !== id) return img;
      const rest = { ...img };
      delete rest.reviewChange;
      return rest;
    })
  );
  return {
    blocked: false,
    nextImages,
    notice: isEn ? 'Restored existing photo to the product gallery.' : 'تم الإبقاء على الصورة ضمن معرض الصنف.',
  };
}

export function finalizeReviewedImages(list = []) {
  const kept = (list || [])
    .filter((img) => img.reviewChange !== 'removed')
    .map((img) => {
      const clean = { ...img };
      delete clean.reviewChange;
      return clean;
    });
  return normalizeImages(kept);
}

export function mergeSceneIntoImages(images = [], sceneUrl, { attach = false, promotePrimary = false } = {}) {
  const base = normalizeImages(images);
  if (!attach || !sceneUrl) return base;
  const existing = base.find((image) => image.url === sceneUrl && image.reviewChange !== 'removed');
  if (existing) return promotePrimary ? setPrimaryImage(base, existing.id) : base;
  if (activeImagesCount(base) >= MAX_PRODUCT_IMAGES) return base;
  const scene = makePrototypeImage({
    id: nextImageId('scene'), url: sceneUrl, sortOrder: base.length,
    source: 'marketing_scene', name: 'مشهد تسويقي', nameEn: 'Marketing scene',
  });
  const combined = normalizeImages([...base, scene]);
  return promotePrimary ? setPrimaryImage(combined, scene.id) : combined;
}

export function diffProposalImagesAgainstCard(proposalImages = [], cardImages = []) {
  const cardUrls = new Set((cardImages || []).map((img) => img.url));
  const proposalUrls = new Set((proposalImages || []).map((img) => img.url));
  const annotatedProposal = (proposalImages || []).map((img) => {
    const clean = { ...img };
    if (cardUrls.has(img.url)) {
      delete clean.reviewChange;
    } else {
      clean.reviewChange = 'added';
    }
    return clean;
  });
  const removedExisting = (cardImages || [])
    .filter((img) => !proposalUrls.has(img.url))
    .map((img) => ({
      ...img,
      id: `${img.id || nextImageId()}-rm`,
      isPrimary: false,
      reviewChange: 'removed',
    }));
  return normalizeImages([...annotatedProposal, ...removedExisting]);
}

export function moveImage(list = [], fromIndex, toIndex) {
  if (!Array.isArray(list)) return [];
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return normalizeImages(list);
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return normalizeImages(copy);
}

/**
 * Returns the primary image URL of a product card or request item,
 * falling back to the legacy single-image helper.
 */
export function primaryImageOf(item) {
  if (!item) return prototypePhoto({});
  if (Array.isArray(item.images) && item.images.length > 0) {
    const primary = item.images.find((img) => img.isPrimary) || item.images[0];
    if (primary?.url) return primary.url;
  }
  return prototypePhoto(item);
}

/**
 * Returns ordered images for display on Product Details (Primary first, then rest by sortOrder).
 */
export function orderedGalleryForDisplay(item) {
  if (!item) return [];
  if (Array.isArray(item.images) && item.images.length > 0) {
    const primary = item.images.find((img) => img.isPrimary);
    const others = item.images.filter((img) => !img.isPrimary);
    return primary ? [primary, ...others] : [...item.images];
  }
  const fallback = prototypePhoto(item);
  const list = [
    makePrototypeImage({
      id: `${item.id || 'item'}-primary`,
      url: fallback,
      isPrimary: true,
      sortOrder: 0,
      source: 'uploaded',
      name: 'الصورة الأساسية',
      nameEn: 'Primary photo',
    }),
  ];
  if (item.marketingScene) {
    list.push(
      makePrototypeImage({
        id: `${item.id || 'item'}-scene`,
        url: item.marketingScene,
        isPrimary: false,
        sortOrder: 1,
        source: 'marketing_scene',
        name: 'مشهد تسويقي معتمد',
        nameEn: 'Approved marketing scene',
      })
    );
  }
  return list;
}

export function areImageListsEqual(a = [], b = []) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].url !== b[i].url ||
      Boolean(a[i].isPrimary) !== Boolean(b[i].isPrimary) ||
      a[i].source !== b[i].source
    ) {
      return false;
    }
  }
  return true;
}

export function imageDisplayLabel(img, index, lang = 'ar') {
  const isEn = lang === 'en';
  if (isEn) {
    return img?.nameEn || img?.name || `Photo ${index + 1}`;
  }
  return img?.name || `صورة ${index + 1}`;
}

export function nextAvailableSample(current = []) {
  const usedUrls = new Set(current.map((img) => img.url));
  const fresh = SAMPLE_PHOTO_POOL.find((item) => !usedUrls.has(item.url));
  return fresh || SAMPLE_PHOTO_POOL[current.length % SAMPLE_PHOTO_POOL.length];
}
