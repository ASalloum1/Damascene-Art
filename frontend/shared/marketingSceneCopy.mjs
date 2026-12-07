// Copy and error handling shared by the «توليد المشهد التسويقي» pages of the Admin panel and the
// store-manager dashboard (direct scenes for admins and online managers, request scenes for branch
// managers). Arabic first, English when the staff preference is English, 0-9 digits in both (#57).

/** `Category · #id` for a picker option; the products API sends `category` as `{ id, name }`. */
export function productOptionMeta(product) {
  const category = typeof product?.category === 'string' ? product.category : product?.category?.name;
  return category ? `${category} · #${product.id}` : `#${product?.id}`;
}

/** The `/save` answer of an approved scene whose copy to the public gallery must be retried (ADR 0011). */
export function isPublicationPending(error) {
  return Boolean(error && error.status === 503 && (error.body?.publication_pending || error.errorCode === 'scene.publication_pending'));
}

const AR = {
  directTitle: 'مولّد المشهد التسويقي',
  directSub: 'اختر المنتج وصورته ونمطاً من الأنماط السبعة، ثم احفظ المشهد في معرض المنتج. تصلح أي صورة واضحة للقطعة، على خلفية استوديو أو خلفية عادية.',
  stepProduct: 'اختر المنتج',
  productSearchPlaceholder: 'ابحث عن منتج بالاسم أو الرقم...',
  productSearchLabel: 'ابحث عن منتج',
  clearProduct: 'إلغاء اختيار المنتج',
  noMatches: 'لا توجد نتائج مطابقة',
  productsLoading: 'جاري تحميل المنتجات...',
  productsError: 'تعذّر تحميل المنتجات المسموح بإدارتها.',
  stepSource: 'اختر صورة المصدر',
  sourcePickProduct: 'اختر منتجاً لعرض صوره، أو ارفع صورة.',
  sourceLoading: 'جاري تحميل صور المنتج...',
  sourceLoadError: 'تعذّر تحميل صور المنتج. ارفع صورة بدلاً منها.',
  sourceNoPhotos: 'لا توجد صور لهذا المنتج. ارفع صورة لتوليد المشهد.',
  sourcePrimary: 'سيُنشأ المشهد من الصورة الأساسية تلقائياً (أو اختر صورة أخرى أعلاه).',
  sourcePicked: 'سيُنشأ المشهد من الصورة المختارة كمصدر.',
  sourceUploaded: 'سيُنشأ المشهد من الصورة المرفوعة.',
  sourceFetchFailed: 'تعذّر قراءة صورة المصدر. اختر صورة أخرى أو ارفع صورة.',
  uploadAlternative: 'أو ارفع صورة أخرى:',
  uploadZone: 'منطقة رفع الصورة',
  uploadPreviewAlt: 'معاينة الصورة المرفوعة',
  removeImageLabel: 'إزالة الصورة',
  removeImage: 'إزالة',
  uploadHint: 'اسحب وأفلِت الصورة هنا أو اضغط للاختيار',
  uploadFormats: 'JPEG / PNG / WEBP، حتى 10 ميغابايت',
  stepTheme: 'اختر نمطاً',
  generating: 'جاري التوليد...',
  generate: 'توليد المشهد',
  durationHint: 'قد تستغرق العملية بين 5 و30 ثانية',
  previewTitle: 'المعاينة',
  stageSourceLabel: 'صورة المصدر',
  stageSceneLabel: 'المشهد المقترح',
  stageSourceEmpty: 'لم تُختر صورة بعد',
  stageSourceAlt: 'صورة المصدر المختارة للمشهد',
  stageSourcePrimary: 'الأساسية',
  stageSourcePicked: 'مختارة',
  stageSourceUploaded: 'مرفوعة',
  stageSceneReady: 'جاهز للحفظ',
  stageSceneAttached: 'مرفق بالطلب',
  zoomSource: 'تكبير صورة المصدر',
  zoomScene: 'تكبير المشهد المقترح',
  uploadAction: 'ارفع صورة من جهازك',
  previewLoading: 'جاري إنشاء المشهد...',
  generatedAlt: 'المشهد التسويقي المُولَّد',
  previewEmpty: 'سيظهر المشهد المُولَّد هنا',
  saving: 'جاري الحفظ...',
  save: 'حفظ في معرض المنتج',
  discard: 'تجاهل والمحاولة بنمط آخر',
  saved: 'تم حفظ المشهد في معرض المنتج',
  publicationPending: 'اعتُمد المشهد، لكنه ينتظر النشر في معرض المنتج. بقيت صورته محفوظة للمحاولة مجدداً.',
  retryPublication: 'إكمال نشر المشهد',
  close: 'إغلاق',
  forbiddenTitle: 'ليست لديك الصلاحية',
  forbiddenSub: 'هذه الصفحة متاحة لمدراء المتاجر والمشرفين فقط.',
  wrongType: 'نوع الملف غير مدعوم. يرجى اختيار صورة JPEG أو PNG أو WEBP',
  tooLarge: (size) => `الصورة كبيرة جداً (${size}). الحد الأقصى 10 ميغابايت`,
  needProduct: 'يرجى اختيار منتج أولاً',
  needImage: 'يرجى اختيار صورة المنتج أو رفعها',
  needTheme: 'يرجى اختيار نمط',
  wait: (seconds) => `يرجى الانتظار ${seconds} ثانية قبل المحاولة من جديد`,
  invalidProduct: 'رقم المنتج غير صالح',
  requestTitle: 'إرفاق مشهد تسويقي بطلب المنتج',
  requestSub: 'اختر طلب إضافة أو تعديل صورة، أنشئ معاينة، ثم أرسلها للمراجعة. لا يظهر المشهد للزبائن قبل اعتماده.',
  stepRequest: 'اختر طلباً وصورة',
  requestLabel: 'طلب المنتج',
  requestPlaceholder: 'اختر طلباً بانتظار المراجعة',
  needRequest: 'يرجى اختيار طلب أولاً',
  requestFallbackName: 'بطاقة صنف',
  requestsError: 'تعذّر تحميل طلبات الفرع.',
  requestsLoading: 'جاري تحميل الطلبات...',
  noRequests: 'لا توجد طلبات معلّقة لها صورة. أرسل طلب إضافة أو طلب تعديل صورة أولاً.',
  requestSourceAlt: 'صورة المنتج المرفقة بالطلب',
  requestSourceNote: 'يُولَّد المشهد من الصورة الرئيسية المقترحة في الطلب.',
  requestNeedsImage: 'أرفق صورة مع طلب المنتج كي تتمكن من توليد المشهد.',
  stepRequestTheme: 'اختر نمط المشهد',
  requestPreviewLabel: 'معاينة المشهد التسويقي',
  requestPreviewAlt: 'معاينة المشهد التسويقي',
  requestAttached: 'المشهد مرفق بالطلب وينتظر قرار المراجع المركزي.',
  requestGenerate: 'توليد المشهد وإرفاقه بالطلب',
  requestNeedsImageError: 'أرفق صورة منتج مع الطلب قبل توليد المشهد.',
  requestGenerateFailed: 'تعذّر توليد المشهد. تحقق من الاتصال ثم حاول مجدداً.',
  themesError: 'تعذّر تحميل الأنماط. أعد المحاولة.',
};

const EN = {
  directTitle: 'Marketing Scene Generator',
  directSub: 'Choose the product, its photo and one of the seven themes, then save the scene to the product gallery. Any clear photo of the piece works, on a studio or an ordinary background.',
  stepProduct: 'Choose the product',
  productSearchPlaceholder: 'Search products by name or number...',
  productSearchLabel: 'Search for a product',
  clearProduct: 'Clear the selected product',
  noMatches: 'No matching products',
  productsLoading: 'Loading products...',
  productsError: 'The products you manage could not be loaded.',
  stepSource: 'Choose the source photo',
  sourcePickProduct: 'Choose a product to see its photos, or upload one.',
  sourceLoading: 'Loading the product photos...',
  sourceLoadError: 'The product photos could not be loaded. Upload a photo instead.',
  sourceNoPhotos: 'This product has no photos. Upload one to generate the scene.',
  sourcePrimary: 'Will generate from the Primary photo (or pick another above).',
  sourcePicked: 'Will generate from your selected source photo.',
  sourceUploaded: 'Will generate from the uploaded photo.',
  sourceFetchFailed: 'The source photo could not be read. Pick another photo or upload one.',
  uploadAlternative: 'Or upload another photo:',
  uploadZone: 'Photo upload area',
  uploadPreviewAlt: 'Uploaded photo preview',
  removeImageLabel: 'Remove the photo',
  removeImage: 'Remove',
  uploadHint: 'Drag and drop the photo here or click to choose',
  uploadFormats: 'JPEG / PNG / WEBP, up to 10 MB',
  stepTheme: 'Choose a theme',
  generating: 'Generating...',
  generate: 'Generate Scene',
  durationHint: 'This can take 5 to 30 seconds',
  previewTitle: 'Preview',
  stageSourceLabel: 'Source photo',
  stageSceneLabel: 'Proposed scene',
  stageSourceEmpty: 'No photo chosen yet',
  stageSourceAlt: 'Selected source photo for the scene',
  stageSourcePrimary: 'Primary',
  stageSourcePicked: 'Selected',
  stageSourceUploaded: 'Uploaded',
  stageSceneReady: 'Ready to save',
  stageSceneAttached: 'Attached to the request',
  zoomSource: 'Zoom the source photo',
  zoomScene: 'Zoom the proposed scene',
  uploadAction: 'Upload a photo from your device',
  previewLoading: 'Creating the scene...',
  generatedAlt: 'Generated marketing scene',
  previewEmpty: 'The generated scene will appear here',
  saving: 'Saving...',
  save: 'Save to Product Gallery',
  discard: 'Discard and try another theme',
  saved: 'The scene was saved to the product gallery',
  publicationPending: 'The scene is approved but still waiting to publish to the product gallery. Its image is saved for a retry.',
  retryPublication: 'Retry scene publishing',
  close: 'Close',
  forbiddenTitle: 'You do not have permission',
  forbiddenSub: 'This page is available to store managers and supervisors only.',
  wrongType: 'Unsupported file type. Choose a JPEG, PNG or WEBP image',
  tooLarge: (size) => `The photo is too large (${size}). The limit is 10 MB`,
  needProduct: 'Choose a product first',
  needImage: 'Choose or upload the product photo',
  needTheme: 'Choose a theme',
  wait: (seconds) => `Wait ${seconds} seconds before trying again`,
  invalidProduct: 'The product number is not valid',
  requestTitle: 'Attach a Marketing Scene to a Product Request',
  requestSub: 'Choose an addition or photo-change request, create a preview, then send it for review. Customers do not see the scene before it is approved.',
  stepRequest: 'Choose a request and photo',
  requestLabel: 'Product request',
  requestPlaceholder: 'Choose a request awaiting review',
  needRequest: 'Choose a request first',
  requestFallbackName: 'Product card',
  requestsError: 'The branch requests could not be loaded.',
  requestsLoading: 'Loading requests...',
  noRequests: 'No pending requests have a photo. Send an addition or photo-change request first.',
  requestSourceAlt: 'Product photo attached to the request',
  requestSourceNote: 'The scene is generated from the request\'s proposed primary photo.',
  requestNeedsImage: 'Attach a photo to the product request to generate a scene.',
  stepRequestTheme: 'Choose the scene theme',
  requestPreviewLabel: 'Marketing scene preview',
  requestPreviewAlt: 'Marketing scene preview',
  requestAttached: 'The scene is attached to the request and awaits the central reviewer\'s decision.',
  requestGenerate: 'Generate Scene and Attach to Request',
  requestNeedsImageError: 'Attach a product photo to the request before generating a scene.',
  requestGenerateFailed: 'The scene could not be generated. Check the connection and try again.',
  themesError: 'The themes could not be loaded. Try again.',
};

export function marketingSceneCopy(english) {
  return english ? EN : AR;
}

const ERRORS = {
  unexpected: ['حدث خطأ غير متوقع، يرجى المحاولة لاحقاً', 'Something went wrong. Please try again later.'],
  session: ['الجلسة منتهية، يرجى تسجيل الدخول', 'Your session has ended. Please sign in.'],
  notOwner: ['لا يمكنك حفظ مشهد أنشأه مدير آخر', 'You cannot save a scene another manager created.'],
  forbidden: ['ليست لديك الصلاحية', 'You do not have permission.'],
  notFound: ['تم حذف المشهد، يرجى توليد مشهد جديد', 'The scene was deleted. Generate a new one.'],
  unknownTheme: ['النمط المختار غير معروف، يرجى اختيار نمط آخر', 'The chosen theme is unknown. Choose another theme.'],
  invalidImage: ['الصورة غير صالحة. يجب أن تكون JPEG أو PNG أو WEBP وحجمها أقل من 10 ميغابايت', 'The photo is not valid. It must be JPEG, PNG or WEBP and smaller than 10 MB.'],
  busy: ['الخدمة مشغولة الآن، يرجى إعادة المحاولة بعد لحظات', 'The service is busy. Try again in a moment.'],
  rateLimited: ['يرجى الانتظار قبل توليد مشهد جديد', 'Please wait before generating another scene.'],
  galleryFull: ['اكتمل المعرض بخمس صور. احذف صورة ثم احفظ المشهد.', 'The gallery already has 5 photos. Delete one, then save the scene.'],
  invalidData: ['يوجد خطأ في البيانات المُرسلة', 'Some of the submitted details are not valid.'],
  unavailable: ['خدمة توليد المشاهد غير متاحة حالياً. يرجى المحاولة بعد قليل.', 'Scene generation is unavailable right now. Try again shortly.'],
  server: ['حدث خطأ في الخدمة، يرجى المحاولة لاحقاً', 'The service had an error. Please try again later.'],
};

/**
 * Localised copy for a scene API failure. Server messages are never shown: the page language
 * decides the text, and the error code or status picks it.
 * @param context 'generate' | 'save' | 'themes'
 */
export function sceneErrorMessage(error, context, english) {
  const pick = (key) => ERRORS[key][english ? 1 : 0];
  if (!error || typeof error.status !== 'number') return pick('unexpected');
  const { status, errorCode } = error;

  if (status === 401 || errorCode === 'unauthenticated') return pick('session');
  if (status === 403) return context === 'save' || errorCode === 'forbidden_owner' ? pick('notOwner') : pick('forbidden');
  if (status === 404 || errorCode === 'scene_not_found') return pick('notFound');
  if (errorCode === 'scene.theme_unknown') return pick('unknownTheme');
  if (errorCode === 'scene.image_format_invalid' || errorCode === 'scene.image_too_large' || status === 413) return pick('invalidImage');
  if (errorCode === 'scene.busy' || errorCode === 'scene.budget_exceeded') return pick('busy');
  if (errorCode === 'rate_limited' || errorCode === 'scene.rate_limited' || status === 429) return pick('rateLimited');
  if (status === 422) return context === 'save' && error.errors?.images ? pick('galleryFull') : pick('invalidData');
  if (status === 503) return pick('unavailable');
  if (status >= 500) return pick('server');
  return pick('unexpected');
}
