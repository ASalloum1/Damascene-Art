// The branch managers' request scene page's copy, and the scene error handling that page shares with
// the «توليد المشهد التسويقي» workspace of admins and online managers. Arabic first, English when the
// staff preference is English, 0-9 digits in both (#57).

/** The `/save` answer of an approved scene whose copy to the public gallery must be retried (ADR 0011). */
export function isPublicationPending(error) {
  return Boolean(error && error.status === 503 && (error.body?.publication_pending || error.errorCode === 'scene.publication_pending'));
}

const AR = {
  generating: 'جارٍ التوليد…',
  durationHint: 'يكتمل عادة في أقل من نصف دقيقة، وقد يصل إلى 3 دقائق.',
  previewTitle: 'المعاينة',
  stageSourceLabel: 'صورة المصدر',
  stageSceneLabel: 'المشهد المقترح',
  stageSourceEmpty: 'لم تُختر صورة بعد',
  stageSourcePrimary: 'الأساسية',
  stageSceneAttached: 'مرفق بالطلب',
  zoomSource: 'تكبير صورة المصدر',
  zoomScene: 'تكبير المشهد المقترح',
  previewLoading: 'جارٍ إنشاء المشهد…',
  previewEmpty: 'سيظهر المشهد المُولَّد هنا',
  needTheme: 'يرجى اختيار نمط',
  requestTitle: 'إرفاق مشهد تسويقي بطلب المنتج',
  requestSub: 'اختر طلباً أرسلته لإضافة منتج أو تعديل صورته، ثم ولّد مشهداً يُرفق به في الحال. لا يظهر المشهد للعملاء قبل اعتماد الطلب.',
  stepRequest: 'اختر طلباً وصورة',
  requestLabel: 'طلبك لإضافة منتج أو تعديل صورته',
  requestPlaceholder: 'اختر طلباً بانتظار المراجعة',
  needRequest: 'يرجى اختيار طلب أولاً',
  requestFallbackName: 'بطاقة منتج',
  requestsError: 'تعذّر تحميل طلبات الفرع',
  requestsLoading: 'جارٍ تحميل الطلبات…',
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
  themesError: 'تعذّر تحميل الأنماط',
};

const EN = {
  generating: 'Generating…',
  durationHint: 'Usually ready in under half a minute, and in 3 minutes at most.',
  previewTitle: 'Preview',
  stageSourceLabel: 'Source photo',
  stageSceneLabel: 'Proposed scene',
  stageSourceEmpty: 'No photo chosen yet',
  stageSourcePrimary: 'Primary',
  stageSceneAttached: 'Attached to the request',
  zoomSource: 'Zoom the source photo',
  zoomScene: 'Zoom the proposed scene',
  previewLoading: 'Creating the scene…',
  previewEmpty: 'The generated scene will appear here',
  needTheme: 'Choose a theme',
  requestTitle: 'Attach a Marketing Scene to a Product Request',
  requestSub: 'Choose a request you sent to add a product or change its photo, then generate a scene that is attached to it at once. Customers do not see the scene before the request is approved.',
  stepRequest: 'Choose a request and photo',
  requestLabel: 'Your request to add a product or change its photo',
  requestPlaceholder: 'Choose a request awaiting review',
  needRequest: 'Choose a request first',
  requestFallbackName: 'Product card',
  requestsError: 'Could not load the branch requests',
  requestsLoading: 'Loading requests…',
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
  themesError: 'Could not load the themes',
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
  rateLimited: ['وُلّدت عدة مشاهد في دقيقة واحدة. انتظر دقيقة ثم حاول من جديد.', 'Several scenes were generated within a minute. Wait a minute, then try again.'],
  inProgress: ['هذا المشهد قيد الرسم الآن. انتظر حتى يكتمل.', 'This scene is already being drawn. Wait until it is finished.'],
  offline: ['انقطع الاتصال قبل وصول المشهد. تحقق من الإنترنت ثم حاول من جديد.', 'The connection broke before the scene arrived. Check the internet, then try again.'],
  unreachable: ['تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم حاول من جديد.', 'The server could not be reached. Check the internet, then try again.'],
  galleryFull: ['اكتمل المعرض بخمس صور. احذف صورة ثم احفظ المشهد.', 'The gallery already has 5 photos. Delete one, then save the scene.'],
  invalidData: ['يوجد خطأ في البيانات المُرسلة', 'Some of the submitted details are not valid.'],
  down: ['الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.', 'The service is unavailable right now. Please try again later.'],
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
  if (error instanceof TypeError) return pick(context === 'generate' ? 'offline' : 'unreachable');
  if (!error || typeof error.status !== 'number') return pick('unexpected');
  const { status, errorCode } = error;

  if (status === 401 || errorCode === 'unauthenticated') return pick('session');
  if (status === 403) return context === 'save' || errorCode === 'forbidden_owner' ? pick('notOwner') : pick('forbidden');
  if (status === 404 || errorCode === 'scene_not_found') return pick('notFound');
  if (errorCode === 'scene.theme_unknown') return pick('unknownTheme');
  if (errorCode === 'scene.image_format_invalid' || errorCode === 'scene.image_too_large' || status === 413) return pick('invalidImage');
  if (errorCode === 'scene.in_progress') return pick('inProgress');
  if (errorCode === 'scene.busy' || errorCode === 'scene.budget_exceeded') return pick('busy');
  if (errorCode === 'rate_limited' || errorCode === 'scene.rate_limited' || status === 429) return pick(context === 'generate' ? 'rateLimited' : 'busy');
  if (status === 422) return context === 'save' && error.errors?.images ? pick('galleryFull') : pick('invalidData');
  if (errorCode === 'scene.down' || error.body?.error_code === 'scene.down') return pick('down');
  if (status === 503) return pick('unavailable');
  if (status >= 500) return pick('server');
  return pick('unexpected');
}

/** The add and edit dialogs have their own fallback for other failures. */
export function gallerySceneError(error, english) {
  if (error?.errorCode === 'scene.down') return sceneErrorMessage(error, 'generate', english);
  return english ? 'The marketing scene could not be generated. Try again.' : 'تعذّر توليد المشهد التسويقي. حاول مجدداً.';
}
