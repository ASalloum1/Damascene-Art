// Shared data helpers, theme visuals, variant metadata, and bilingual copy for the
// issue #280 «توليد المشهد التسويقي» redesign (Admin and Online Manager).
// Western digits 0-9 only (ADR 0037); no em dashes in user-facing copy.
import { sameOriginImagePath } from '../sceneSource.mjs';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
export const ACCEPTED_EXT_RX = /\.(jpe?g|png|webp)$/i;
export const SUBMIT_THROTTLE_MS = 5000;
export const MAX_GALLERY_PHOTOS = 5;

export const SCENE_VARIANTS = [
  {
    id: 'A',
    ar: 'استوديو متوازن',
    en: 'Balanced Studio',
  },
  {
    id: 'B',
    ar: 'مسرح واسع + شريط الأنماط',
    en: 'Wide Stage + Style Deck',
  },
  {
    id: 'C',
    ar: 'إطار موحّد + جدول المعرض',
    en: 'Unified Frame + Gallery Table',
  },
];

export function normalizeVariant(raw) {
  const value = String(raw || '').trim().toUpperCase();
  return SCENE_VARIANTS.some((item) => item.id === value) ? value : 'A';
}

export function numericProductId(rawId) {
  if (rawId == null) return null;
  if (typeof rawId === 'number') return Number.isFinite(rawId) ? rawId : null;
  const match = String(rawId).match(/\d+/);
  return match ? Number(match[0]) : null;
}

export function displayProductName(product, english) {
  if (!product) return '';
  if (english) return product.english_name || product.name_en || product.name || '';
  return product.name || product.english_name || product.name_en || '';
}

export function categoryNameOf(product) {
  if (!product) return '';
  return typeof product.category === 'string' ? product.category : product.category?.name || '';
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Returns every photo URL for a catalog product (primary first), resolved for the current app.
 */
export function productPhotoEntries(product, resolveImageUrl) {
  const rawList = Array.isArray(product?.images) && product.images.length > 0
    ? product.images
    : product?.image
      ? [product.image]
      : [];
  const seen = new Set();
  const entries = [];
  for (const raw of rawList) {
    const rawUrl = typeof raw === 'string' ? raw : raw?.url || raw?.image_url || '';
    const resolved = rawUrl ? resolveImageUrl(rawUrl) : '';
    if (!resolved || seen.has(resolved)) continue;
    seen.add(resolved);
    entries.push({
      key: `${product.id}:${entries.length}`,
      url: resolved,
      isPrimary: entries.length === 0,
      index: entries.length,
    });
  }
  return entries;
}

// Visual swatches & short lighting/surface cues matching ai-services/scene-generation/app/themes.py.
export const THEME_VISUALS = {
  old_damascus_wall: {
    background: 'linear-gradient(135deg, #C9A57A 0%, #8E6A45 55%, #4F3722 100%)',
    accent: '#E2C28F',
    cueAr: 'سطح جوزي أمام حجر دمشقي دافئ',
    cueEn: 'Walnut surface against aged limestone',
  },
  linen_and_daylight: {
    background: 'linear-gradient(135deg, #FBF6EC 0%, #EFE3CE 55%, #C9BCA5 100%)',
    accent: '#8B7E68',
    cueAr: 'كتّان كريمي مع ضوء نهار ناعم',
    cueEn: 'Cream linen in soft window daylight',
  },
  polished_marble: {
    background: 'linear-gradient(135deg, #FFFFFF 0%, #ECECEC 55%, #B7B7B7 100%)',
    accent: '#5C5C5C',
    cueAr: 'رخام أبيض مصقول بإضاءة موزّعة',
    cueEn: 'White Carrara marble, diffuse light',
  },
  ottoman_brass_tray: {
    background: 'linear-gradient(135deg, #E8C075 0%, #B07F2A 55%, #5A3A12 100%)',
    accent: '#F1D38A',
    cueAr: 'صينية نحاس مطروق وإضاءة دافئة',
    cueEn: 'Hammered brass tray, warm side light',
  },
  walnut_library_shelf: {
    background: 'linear-gradient(135deg, #6B4530 0%, #4A2D1E 55%, #2A170E 100%)',
    accent: '#D7A86E',
    cueAr: 'رفّ جوزي بجانب كتب جلدية ومصباح',
    cueEn: 'Walnut shelf with warm desk lamp',
  },
  andalusian_tile_floor: {
    background: 'linear-gradient(135deg, #2A6BA8 0%, #1B4778 50%, #C97247 100%)',
    accent: '#F2E6D6',
    cueAr: 'بلاط زليج أزرق وأبيض تحت شمس الفناء',
    cueEn: 'Cobalt zellige tile, courtyard sun',
  },
  gallery_spotlight: {
    background: 'radial-gradient(circle at 50% 35%, #D9B978 0%, #4A4339 35%, #15130F 75%)',
    accent: '#E5C57F',
    cueAr: 'قاعدة فحمية بإضاءة معرض مركّزة',
    cueEn: 'Charcoal pedestal, single spotlight',
  },
};

export function themeVisualFor(themeId) {
  return THEME_VISUALS[themeId] || {
    background: 'linear-gradient(135deg, #DCD2BD 0%, #B5A982 55%, #807454 100%)',
    accent: '#FFFFFF',
    cueAr: 'خلفية تسويقية للقطعة',
    cueEn: 'Editorial marketing backdrop',
  };
}

const MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function downloadSceneImage(url, id) {
  const safePath = sameOriginImagePath(url, window.location.origin);
  try {
    const response = await fetch(safePath, { credentials: 'same-origin' });
    if (!response.ok) throw new Error(`http_${response.status}`);
    const blob = await response.blob();
    const ext = MIME_EXTENSIONS[blob.type] || 'jpg';
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `damascene-marketing-scene-${id || 'preview'}.${ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    window.open(safePath, '_blank', 'noopener,noreferrer');
  }
}

const AR = {
  pageTitle: 'توليد المشهد التسويقي',
  pageSubtitle: 'ارفع صورة القطعة مباشرة أو اخترها من الكتالوج، ثم اختر النمط لتوليد مشهد جاهز للنشر أو التنزيل.',
  sourceTitle: 'مصدر الصورة',
  sourceHint: 'ارفع صورة من جهازك للتوليد السريع، أو اختر من الكتالوج لربط النتيجة بمنتج.',
  workspaceTitle: 'مساحة العمل',
  workspaceHint: 'المشهد أولاً والمنتج اختياري: يمكنك التوليد والتنزيل دون اختيار منتج.',
  dropTitle: 'اسحب صورة القطعة هنا أو انقر للاختيار',
  dropHere: 'أفلت الصورة هنا',
  dropFormats: 'JPEG، PNG، WebP، حتى 10 ميغابايت',
  replacePhoto: 'انقر أو اسحب لتغيير الصورة',
  removePhoto: 'إزالة الصورة',
  catalogButton: 'اختيار من الكتالوج',
  changeFromCatalog: 'تغيير من الكتالوج',
  linkedProductLabel: 'المنتج المرتبط',
  unlinkProduct: 'فصل المنتج (توليد بلا منتج)',
  noProductPill: 'بلا منتج (تنزيل فقط)',
  linkedProductPill: 'مرتبط بمنتج',
  galleryCount: (n) => `${n}/${MAX_GALLERY_PHOTOS} صور`,
  productGalleryThumbsLabel: 'صور المنتج المختار',
  stylesTitle: 'أنماط المشهد',
  stylesHint: 'اختر أحد الأنماط السبعة لتوليد المشهد التسويقي.',
  stylesLoading: 'جارٍ تحميل الأنماط…',
  stylesEmpty: 'لا توجد أنماط متاحة حالياً.',
  themesRetry: 'إعادة المحاولة',
  selectedStyleLabel: 'النمط المختار',
  noStyleChosen: 'اختر نمطاً من الشريط بالأسفل',
  generate: 'توليد المشهد',
  generating: 'جارٍ التوليد…',
  waitButton: (s) => `انتظر ${s} ث`,
  reset: 'إعادة تعيين',
  durationHint: 'قد تستغرق العملية بين 5 و30 ثانية.',
  needImage: 'اختر صورة القطعة أو ارفعها أولاً.',
  needTheme: 'اختر نمطاً للمشهد أولاً.',
  previewTitle: 'المعاينة',
  previewRegion: 'معاينة المشهد التسويقي',
  previewEmptyTitle: 'المعاينة جاهزة لصورة القطعة',
  previewEmptyHint: 'ارفع صورة أو اخترها من الكتالوج، ثم حدد النمط واضغط «توليد المشهد».',
  previewReadyHint: 'صورة المصدر جاهزة، اختر النمط واضغط «توليد المشهد».',
  previewLoadingTitle: 'جارٍ إنشاء المشهد التسويقي…',
  previewLoadingSub: 'نحافظ على تفاصيل القطعة الأصلية ونبني المشهد المختار (5 إلى 30 ثانية).',
  viewResult: 'النتيجة',
  viewOriginal: 'الأصل',
  viewToggleLabel: 'التبديل بين النتيجة والأصل',
  resultAlt: 'المشهد التسويقي المُولَّد',
  originalAlt: 'صورة المصدر الأصلية',
  download: 'تنزيل',
  downloadScene: 'تنزيل المشهد',
  saveToGallery: 'حفظ في معرض المنتج',
  saving: 'جارٍ الحفظ…',
  savedBadge: 'تم الحفظ في المعرض',
  savedToast: 'تم حفظ المشهد في معرض المنتج.',
  retryPublication: 'إكمال نشر المشهد',
  publicationPending: 'اعتُمد المشهد، لكنه ينتظر النشر في معرض المنتج. بقيت صورته محفوظة للمحاولة مجدداً.',
  discard: 'إزالة المعاينة',
  zoomImage: 'تكبير الصورة',
  zoomResultTitle: 'معاينة مكبّرة: النتيجة',
  zoomOriginalTitle: 'معاينة مكبّرة: الأصل',
  noProductFooterNote: 'نتيجة بلا منتج لا تُحفظ على الخادم، يمكنك تنزيلها مباشرة.',
  catalogTitle: 'اختيار صورة من الكتالوج',
  catalogSub: 'ابحث باسم المنتج أو رمزه، واختر أي صورة من معرضه.',
  catalogSearchLabel: 'البحث في الكتالوج',
  catalogSearchPlaceholder: 'ابحث باسم المنتج أو الرمز…',
  catalogModeProducts: 'حسب المنتج',
  catalogModeAllPhotos: 'كل الصور',
  catalogLoading: 'جارٍ تحميل الكتالوج…',
  catalogError: 'تعذّر تحميل قائمة المنتجات.',
  catalogEmpty: 'لا توجد منتجات مطابقة لبحثك.',
  catalogNoPhotos: 'لا توجد صور متاحة في الكتالوج.',
  catalogBackToProducts: 'العودة لكل المنتجات',
  catalogPhotosCount: (n) => (n === 1 ? 'صورة واحدة' : `${n} صور`),
  catalogPrimaryBadge: 'الأساسية',
  catalogPickPhotoHint: 'اضغط على أي صورة لاختيارها كمصدر للمشهد:',
  catalogSelectedBadge: 'مختارة',
  close: 'إغلاق',
  galleryTableTitle: 'معرض المنتج المختار',
  galleryTableHint: 'اختر أي صورة كمصدر، وتابع السعة المتاحة قبل حفظ مشهد جديد (الحد الأقصى 5 صور).',
  galleryTableEmpty: 'لا توجد صور محفوظة في معرض هذا المنتج بعد.',
  galleryTableFullNote: 'اكتمل المعرض بـ 5 صور. احذف صورة من صفحة المنتج قبل حفظ مشهد جديد.',
  colPhoto: 'الصورة',
  colRole: 'الترتيب',
  colSource: 'المصدر',
  colAction: 'الإجراء',
  sourceUploadedLabel: 'مرفوعة',
  sourceSceneLabel: 'مشهد تسويقي',
  additionalPhoto: (n) => `صورة #${n}`,
  useAsSource: 'استخدام كمصدر',
  activeSourcePill: 'المصدر الحالي',
  uploadedFilePill: 'ملف مرفوع',
  wrongType: 'نوع الملف غير مدعوم. اختر صورة JPEG أو PNG أو WEBP.',
  tooLarge: (size) => `حجم الصورة (${size}) يتجاوز الحد الأقصى 10 ميغابايت.`,
  sourceFetchFailed: 'تعذّر قراءة صورة المصدر. اختر صورة أخرى أو ارفعها من جهازك.',
  waitError: (s) => `انتظر ${s} ثانية قبل المحاولة من جديد.`,
  forbiddenTitle: 'ليست لديك الصلاحية',
  forbiddenSub: 'هذه الصفحة متاحة لمدير المتاجر ومدير الأونلاين فقط.',
  switcherLabel: 'مبدّل نماذج البروتوتايب',
  prevVariant: 'التصميم السابق',
  nextVariant: 'التصميم التالي',
};

const EN = {
  pageTitle: 'Marketing Scene Generator',
  pageSubtitle: 'Upload a piece photo directly or pick one from the catalog, then choose a style to generate a scene ready to publish or download.',
  sourceTitle: 'Source Photo',
  sourceHint: 'Upload a photo from your device for quick generation, or choose from the catalog to link a product.',
  workspaceTitle: 'Workspace',
  workspaceHint: 'Scene first, product optional: generate and download without picking a product.',
  dropTitle: 'Drag a photo here or click to choose',
  dropHere: 'Drop the photo here',
  dropFormats: 'JPEG, PNG, WebP, up to 10 MB',
  replacePhoto: 'Click or drop to replace the photo',
  removePhoto: 'Remove photo',
  catalogButton: 'Choose from Catalog',
  changeFromCatalog: 'Change from Catalog',
  linkedProductLabel: 'Linked Product',
  unlinkProduct: 'Unlink product (generate without product)',
  noProductPill: 'No product (download only)',
  linkedProductPill: 'Linked to product',
  galleryCount: (n) => `${n}/${MAX_GALLERY_PHOTOS} photos`,
  productGalleryThumbsLabel: 'Selected product photos',
  stylesTitle: 'Scene Styles',
  stylesHint: 'Choose one of the 7 styles to generate the marketing scene.',
  stylesLoading: 'Loading styles…',
  stylesEmpty: 'No styles are available right now.',
  themesRetry: 'Try again',
  selectedStyleLabel: 'Selected Style',
  noStyleChosen: 'Pick a style from the deck below',
  generate: 'Generate Scene',
  generating: 'Generating…',
  waitButton: (s) => `Wait ${s}s`,
  reset: 'Reset',
  durationHint: 'This can take 5 to 30 seconds.',
  needImage: 'Choose or upload a source photo first.',
  needTheme: 'Choose a scene style first.',
  previewTitle: 'Preview',
  previewRegion: 'Marketing scene preview',
  previewEmptyTitle: 'Preview is ready for your piece',
  previewEmptyHint: 'Upload a photo or pick one from the catalog, choose a style, then press Generate Scene.',
  previewReadyHint: 'Source photo ready. Pick a style and press Generate Scene.',
  previewLoadingTitle: 'Creating marketing scene…',
  previewLoadingSub: 'Preserving your piece details and building the chosen setting (5 to 30 seconds).',
  viewResult: 'Result',
  viewOriginal: 'Original',
  viewToggleLabel: 'Switch between Result and Original',
  resultAlt: 'Generated marketing scene',
  originalAlt: 'Original source photo',
  download: 'Download',
  downloadScene: 'Download Scene',
  saveToGallery: 'Save to Product Gallery',
  saving: 'Saving…',
  savedBadge: 'Saved to Gallery',
  savedToast: 'The scene was saved to the product gallery.',
  retryPublication: 'Retry Scene Publishing',
  publicationPending: 'The scene is approved but waiting to publish to the product gallery. Its image is kept for a retry.',
  discard: 'Clear preview',
  zoomImage: 'Zoom image',
  zoomResultTitle: 'Zoomed preview: Result',
  zoomOriginalTitle: 'Zoomed preview: Original',
  noProductFooterNote: 'Results without a product are not saved on the server; download directly.',
  catalogTitle: 'Choose a Photo from the Catalog',
  catalogSub: 'Search by product name or code, and pick any photo from its gallery.',
  catalogSearchLabel: 'Search catalog',
  catalogSearchPlaceholder: 'Search by product name or code…',
  catalogModeProducts: 'By Product',
  catalogModeAllPhotos: 'All Photos',
  catalogLoading: 'Loading catalog…',
  catalogError: 'Products could not be loaded.',
  catalogEmpty: 'No products match your search.',
  catalogNoPhotos: 'No catalog photos are available.',
  catalogBackToProducts: 'Back to all products',
  catalogPhotosCount: (n) => (n === 1 ? '1 photo' : `${n} photos`),
  catalogPrimaryBadge: 'Primary',
  catalogPickPhotoHint: 'Click any photo to use it as the scene source:',
  catalogSelectedBadge: 'Selected',
  close: 'Close',
  galleryTableTitle: 'Selected Product Gallery',
  galleryTableHint: 'Click any photo to use as source and check available slots before saving (max 5 photos).',
  galleryTableEmpty: 'This product has no saved gallery photos yet.',
  galleryTableFullNote: 'Gallery reached 5 photos. Remove one from the product page before saving a new scene.',
  colPhoto: 'Photo',
  colRole: 'Order',
  colSource: 'Source',
  colAction: 'Action',
  sourceUploadedLabel: 'Uploaded',
  sourceSceneLabel: 'Marketing scene',
  additionalPhoto: (n) => `Photo #${n}`,
  useAsSource: 'Use as source',
  activeSourcePill: 'Active source',
  uploadedFilePill: 'Uploaded file',
  wrongType: 'Unsupported file type. Choose a JPEG, PNG, or WEBP image.',
  tooLarge: (size) => `The photo (${size}) exceeds the 10 MB limit.`,
  sourceFetchFailed: 'Could not read the source photo. Pick another photo or upload from your device.',
  waitError: (s) => `Wait ${s} seconds before trying again.`,
  forbiddenTitle: 'You do not have permission',
  forbiddenSub: 'This page is available to the Stores Manager and Online Manager only.',
  switcherLabel: 'Prototype variant switcher',
  prevVariant: 'Previous variant',
  nextVariant: 'Next variant',
};

export function marketingSceneRedesignCopy(english) {
  return english ? EN : AR;
}
