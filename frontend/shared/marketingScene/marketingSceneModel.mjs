// Shared data helpers, theme visuals, and bilingual copy for the
// issue #280 «توليد المشهد التسويقي» redesign (Admin and Online Manager).
// Western digits 0-9 only (ADR 0037); no em dashes in user-facing copy.
import { countWords } from '../countWords.mjs';
import { productCategoryNames } from '../displayCategoryName.mjs';
import { sameOriginImagePath } from '../sceneSource.mjs';

export const ACCEPTED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
export const ACCEPTED_EXT_RX = /\.(jpe?g|png|webp)$/i;
export const SUBMIT_THROTTLE_MS = 5000;
export const MAX_GALLERY_PHOTOS = 5;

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

export function categoryNameOf(product, english) {
  const { categoryName, categoryNameEn } = productCategoryNames(product);
  return english ? categoryNameEn : categoryName;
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

// Visual swatches matching ai-services/scene-generation/app/themes.py.
export const THEME_VISUALS = {
  old_damascus_wall: {
    background: 'linear-gradient(135deg, #C9A57A 0%, #8E6A45 55%, #4F3722 100%)',
    accent: '#E2C28F',
  },
  linen_and_daylight: {
    background: 'linear-gradient(135deg, #FBF6EC 0%, #EFE3CE 55%, #C9BCA5 100%)',
    accent: '#8B7E68',
  },
  polished_marble: {
    background: 'linear-gradient(135deg, #FFFFFF 0%, #ECECEC 55%, #B7B7B7 100%)',
    accent: '#5C5C5C',
  },
  ottoman_brass_tray: {
    background: 'linear-gradient(135deg, #E8C075 0%, #B07F2A 55%, #5A3A12 100%)',
    accent: '#F1D38A',
  },
  walnut_library_shelf: {
    background: 'linear-gradient(135deg, #6B4530 0%, #4A2D1E 55%, #2A170E 100%)',
    accent: '#D7A86E',
  },
  andalusian_tile_floor: {
    background: 'linear-gradient(135deg, #2A6BA8 0%, #1B4778 50%, #C97247 100%)',
    accent: '#F2E6D6',
  },
  gallery_spotlight: {
    background: 'radial-gradient(circle at 50% 35%, #D9B978 0%, #4A4339 35%, #15130F 75%)',
    accent: '#E5C57F',
  },
};

export function themeVisualFor(themeId) {
  return THEME_VISUALS[themeId] || {
    background: 'linear-gradient(135deg, #DCD2BD 0%, #B5A982 55%, #807454 100%)',
    accent: '#FFFFFF',
  };
}

const MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// Owner decision 2026-12-17 (spec #337): a failed fetch, such as a preview link past its 30
// minutes, rejects so the page can say so; it never opens the link in a new tab.
export async function downloadSceneImage(url, id) {
  const safePath = sameOriginImagePath(url, window.location.origin);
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
}

const AR = {
  pageSubtitle: 'ارفع صورة المنتج مباشرة أو اخترها من الكتالوج، ثم اختر النمط لتوليد مشهد جاهز للنشر أو التنزيل.',
  sourceTitle: 'مصدر الصورة',
  sourceHint: 'اختر منتجاً من الكتالوج ليُحفظ المشهد في معرضه. المشهد من صورة ترفعها من جهازك يُحمَّل فقط.',
  dropTitle: 'اسحب صورة المنتج هنا أو انقر للاختيار',
  dropHere: 'أفلت الصورة هنا',
  dropFormats: 'JPEG، PNG، WebP، حتى 10 ميغابايت',
  replacePhoto: 'انقر أو اسحب لتغيير الصورة',
  removePhoto: 'إزالة الصورة',
  catalogButton: 'اختيار من الكتالوج',
  changeFromCatalog: 'تغيير من الكتالوج',
  linkedProductPill: 'مرتبط بمنتج',
  galleryCount: (n) => `${n}/${MAX_GALLERY_PHOTOS} صور`,
  productGalleryThumbsLabel: 'صور المنتج المختار',
  addPhotoForScene: 'رفع صورة جديدة للتوليد فقط',
  uploadedSourceThumbTitle: 'صورة مرفوعة للتوليد فقط',
  uploadedForSceneNote: 'الصورة المرفوعة للتوليد فقط ولا تُضاف لمعرض المنتج؛ النتيجة المولّدة فقط تُحفظ عند الضغط على حفظ.',
  stylesTitle: 'أنماط المشهد',
  stylesHint: 'اختر أحد الأنماط السبعة لتوليد المشهد التسويقي.',
  stylesLoading: 'جارٍ تحميل الأنماط…',
  stylesEmpty: 'لا توجد أنماط متاحة حالياً.',
  themesRetry: 'إعادة المحاولة',
  generate: 'توليد المشهد',
  generateAnother: 'توليد مشهد آخر',
  generating: 'جارٍ التوليد…',
  waitButton: (s) => `انتظر ${s} ث`,
  durationHint: 'يكتمل عادة في أقل من نصف دقيقة، وقد يصل إلى 3 دقائق.',
  replacesResult: 'المشهد الظاهر غير محفوظ، والتوليد الجديد يأخذ مكانه.',
  needImageAndTheme: 'اختر منتجاً أو ارفع صورة، واختر نمطاً من الأسفل للمتابعة.',
  needImage: 'اختر منتجاً أو ارفع صورة أولاً.',
  needTheme: 'اختر نمطاً من الأسفل للمتابعة.',
  previewTitle: 'المعاينة',
  previewRegion: 'معاينة المشهد التسويقي',
  previewEmptyTitle: 'يظهر المشهد هنا',
  previewEmptyHint: 'ارفع صورة أو اخترها من الكتالوج، ثم حدد النمط واضغط «توليد المشهد».',
  previewReadyHint: 'صورة المصدر جاهزة، اختر النمط واضغط «توليد المشهد».',
  previewLoadingTitle: 'جارٍ إنشاء المشهد التسويقي…',
  previewLoadingSub: 'ابقَ في الصفحة حتى يكتمل. إن غادرتها ضاعت النتيجة.',
  previewLoadingSlow: 'يأخذ وقتاً أطول من المعتاد. ننتظره حتى 3 دقائق.',
  elapsed: (s) => `مضت ${countWords('second', s)}`,
  viewResult: 'النتيجة',
  viewOriginal: 'الأصل',
  viewCompare: 'جنباً إلى جنب',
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
  failedTitle: 'لم يصل المشهد',
  saveFailedTitle: 'لم يُحفظ المشهد',
  failedCounts: 'المعرض كما كان، والمحاولة محسوبة من حدّك.',
  tryAgain: 'إعادة المحاولة',
  compareBeforeSaving: 'قارن المنتج بصورته الحقيقية قبل الحفظ: شكله وزخرفته ولونه. بعد الحفظ يراه العملاء بين صور المنتج.',
  compareBeforeDownload: 'قارن المنتج بصورته الحقيقية قبل نشر المشهد. بلا منتج لا يُحفظ هنا، ومعاينته تنتهي بعد 30 دقيقة، فنزّله.',
  savedNote: 'أُضيف في آخر صور المنتج. الصورة الأساسية والترتيب من صفحة المنتج.',
  previewExpired: 'انتهت صلاحية المعاينة، ولّد المشهد من جديد',
  catalogTitle: 'اختيار صورة من الكتالوج',
  catalogSub: 'ابحث باسم المنتج أو رمزه، واختر أي صورة من معرضه.',
  catalogSearchLabel: 'البحث في الكتالوج',
  catalogSearchPlaceholder: 'ابحث باسم المنتج أو الرمز…',
  catalogLoading: 'جارٍ تحميل الكتالوج…',
  catalogError: 'تعذّر تحميل قائمة المنتجات.',
  catalogEmpty: 'لا توجد منتجات مطابقة لبحثك.',
  catalogBackToProducts: 'العودة لكل المنتجات',
  catalogPhotosCount: (n) => countWords('photo', n),
  catalogPrimaryBadge: 'الأساسية',
  catalogPickPhotoHint: 'اضغط على أي صورة لاختيارها كمصدر للمشهد:',
  close: 'إغلاق',
  galleryTableFullNote: 'اكتمل المعرض بـ 5 صور. احذف صورة من صفحة المنتج قبل حفظ مشهد جديد.',
  additionalPhoto: (n) => `صورة #${n}`,
  uploadedFilePill: 'صورة مرفوعة للتوليد',
  wrongType: 'نوع الملف غير مدعوم. اختر صورة JPEG أو PNG أو WEBP.',
  tooLarge: (size) => `حجم الصورة (${size}) يتجاوز الحد الأقصى 10 ميغابايت.`,
  sourceFetchFailed: 'تعذّر قراءة صورة المصدر. اختر صورة أخرى أو ارفعها من جهازك.',
  waitError: (s) => `انتظر ${countWords('second', s, 'ar', { afterPreposition: true })} قبل المحاولة من جديد.`,
  forbiddenTitle: 'ليست لديك الصلاحية',
  forbiddenSub: 'هذه الصفحة متاحة لمدير المتاجر ومدير المتجر الإلكتروني فقط.',
};

const EN = {
  pageSubtitle: 'Upload a product photo directly or pick one from the catalog, then choose a style to generate a scene ready to publish or download.',
  sourceTitle: 'Source Photo',
  sourceHint: 'Choose a catalog product to save the scene to its gallery. A scene from a photo of your device can only be downloaded.',
  dropTitle: 'Drag a photo here or click to choose',
  dropHere: 'Drop the photo here',
  dropFormats: 'JPEG, PNG, WebP, up to 10 MB',
  replacePhoto: 'Click or drop to replace the photo',
  removePhoto: 'Remove photo',
  catalogButton: 'Choose from Catalog',
  changeFromCatalog: 'Change from Catalog',
  linkedProductPill: 'Linked to product',
  galleryCount: (n) => `${n}/${MAX_GALLERY_PHOTOS} photos`,
  productGalleryThumbsLabel: 'Selected product photos',
  addPhotoForScene: 'Upload a new photo for generation only',
  uploadedSourceThumbTitle: 'Uploaded photo (generation only)',
  uploadedForSceneNote: 'This uploaded photo is only used to generate the scene and is not added to the product gallery; only the generated scene is saved if you click Save.',
  stylesTitle: 'Scene Styles',
  stylesHint: 'Choose one of the 7 styles to generate the marketing scene.',
  stylesLoading: 'Loading styles…',
  stylesEmpty: 'No styles are available right now.',
  themesRetry: 'Try again',
  generate: 'Generate Scene',
  generateAnother: 'Generate Another Scene',
  generating: 'Generating…',
  waitButton: (s) => `Wait ${s}s`,
  durationHint: 'Usually ready in under half a minute, and in 3 minutes at most.',
  replacesResult: 'The scene on the page is not saved. A new one takes its place.',
  needImageAndTheme: 'Choose a product or upload a photo, and pick a style below to continue.',
  needImage: 'Choose a product or upload a photo first.',
  needTheme: 'Pick a style below to continue.',
  previewTitle: 'Preview',
  previewRegion: 'Marketing scene preview',
  previewEmptyTitle: 'The scene appears here',
  previewEmptyHint: 'Upload a photo or pick one from the catalog, choose a style, then press Generate Scene.',
  previewReadyHint: 'Source photo ready. Pick a style and press Generate Scene.',
  previewLoadingTitle: 'Creating marketing scene…',
  previewLoadingSub: 'Stay on the page until it is ready. If you leave, the result is lost.',
  previewLoadingSlow: 'It is taking longer than usual. We wait up to 3 minutes.',
  elapsed: (s) => `${countWords('second', s, 'en')} so far`,
  viewResult: 'Result',
  viewOriginal: 'Original',
  viewCompare: 'Side by side',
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
  failedTitle: 'The scene did not arrive',
  saveFailedTitle: 'The scene was not saved',
  failedCounts: 'The gallery is as it was, and the try counts towards your limit.',
  tryAgain: 'Try again',
  compareBeforeSaving: 'Compare the product with its real photo before saving: its shape, its pattern and its colour. Once saved, customers see it among the product photos.',
  compareBeforeDownload: 'Compare the product with its real photo before you publish the scene. Without a product it is not saved here and its preview ends after 30 minutes, so download it.',
  savedNote: 'Added after the other photos. The primary photo and the order are on the product page.',
  previewExpired: 'The preview has expired. Generate the scene again.',
  catalogTitle: 'Choose a Photo from the Catalog',
  catalogSub: 'Search by product name or code, and pick any photo from its gallery.',
  catalogSearchLabel: 'Search catalog',
  catalogSearchPlaceholder: 'Search by product name or code…',
  catalogLoading: 'Loading catalog…',
  catalogError: 'Products could not be loaded.',
  catalogEmpty: 'No products match your search.',
  catalogBackToProducts: 'Back to all products',
  catalogPhotosCount: (n) => countWords('photo', n, 'en'),
  catalogPrimaryBadge: 'Primary',
  catalogPickPhotoHint: 'Click any photo to use it as the scene source:',
  close: 'Close',
  galleryTableFullNote: 'Gallery reached 5 photos. Remove one from the product page before saving a new scene.',
  additionalPhoto: (n) => `Photo #${n}`,
  uploadedFilePill: 'Uploaded for generation',
  wrongType: 'Unsupported file type. Choose a JPEG, PNG, or WEBP image.',
  tooLarge: (size) => `The photo (${size}) exceeds the 10 MB limit.`,
  sourceFetchFailed: 'Could not read the source photo. Pick another photo or upload from your device.',
  waitError: (s) => `Wait ${countWords('second', s, 'en')} before trying again.`,
  forbiddenTitle: 'You do not have permission',
  forbiddenSub: 'This page is available to the Stores Manager and the Online manager only.',
};

export function marketingSceneRedesignCopy(english) {
  return english ? EN : AR;
}
