// Copy for «محرّر المشهد» (path C of #119): Arabic first, English when the customer chose it,
// 0-9 digits in both (#57). Server messages are Arabic, so English shows its own copy by code.

const AR = {
  back: 'العودة',
  title: 'محرّر المشهد',
  subtitle: 'اختر صورة المنتج، صِف المكان الذي تتخيله فيه، ودع الذكاء الاصطناعي يضعه في مشهد فني.',
  controls: 'إعدادات التوليد',
  preview: 'المعاينة',
  sourceGroup: 'مصدر الصورة',
  uploadTab: 'رفع من الجهاز',
  catalogTab: 'من الكتالوج',
  chosenImageAlt: 'الصورة المختارة',
  removeImage: 'إزالة الصورة',
  dropTitle: 'اسحب صورة هنا أو انقر للاختيار',
  dropHint: 'JPEG، PNG، WebP، حتى 10 ميجابايت',
  clearSelection: 'إزالة الاختيار',
  catalogLoading: 'جاري تحميل المنتجات…',
  catalogFailed: 'تعذّر تحميل المنتجات.',
  catalogRetry: 'إعادة المحاولة',
  chooseProduct: 'اختر منتجًا',
  promptLabel: 'وصف المشهد',
  promptPlaceholder: 'ضع المنتج على طاولة رخامية مع إضاءة الصباح',
  promptEmpty: 'اكتب وصفًا قصيرًا للمشهد',
  generating: 'جاري التوليد…',
  wait: (seconds) => `انتظر ${seconds} ث`,
  generate: 'توليد المشهد',
  resultLoading: 'جاري إنشاء المشهد…',
  resultLoadingSub: 'قد يستغرق ذلك من 5 إلى 30 ثانية',
  resultErrorTitle: 'تعذّر إنشاء المشهد',
  resultEmpty: 'اختر صورة، اكتب وصفًا، ثم اضغط "توليد المشهد"',
  resultAlt: 'المشهد المُولَّد',
  download: 'تنزيل',
  useForOrder: 'استخدم في طلب مخصص',
  historyRegion: 'سجل التوليدات',
  historyTitle: 'توليداتي السابقة',
  restore: 'استعادة هذه النتيجة',
  // #252 A′ (owner-approved prototype c0410f6c): the catalog popup, the photo box, the ledger.
  catalogButton: 'اختيار من الكتالوج',
  catalogTitle: 'اختر منتجاً من الكتالوج',
  searchLabel: 'ابحث عن منتج',
  searchPlaceholder: 'اسم المنتج',
  noMatch: 'لا منتجات تطابق بحثك.',
  close: 'إغلاق',
  dropHere: 'أفلت الصورة هنا',
  replacePhoto: 'تغيير الصورة',
  resultEmptyIcon: 'اختر صورة واكتب وصف المشهد، ثم اضغط زر التوليد في آخر الحقل.',
  historyEmpty: 'لا توليدات سابقة بعد. ستظهر هنا آخر 3 مشاهد تولّدها.',
  reopenScene: (prompt) => `إعادة فتح المشهد: ${prompt ?? ''}`,
  showingNow: 'معروض الآن',
  catalogImageFailed: 'تعذّر تحميل صورة المنتج المختار. حاول مرة أخرى.',
  imageRequired: 'يرجى اختيار صورة',
  imageType: 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP',
  imageSize: 'حجم الصورة يتجاوز 10 ميجابايت',
};

const EN = {
  back: 'Back',
  title: 'Scene Editor',
  subtitle: 'Choose a photo of the product, describe where you picture it, and let AI place it in an artistic scene.',
  controls: 'Generation settings',
  preview: 'Preview',
  sourceGroup: 'Photo source',
  uploadTab: 'Upload from device',
  catalogTab: 'From the catalog',
  chosenImageAlt: 'Chosen photo',
  removeImage: 'Remove the photo',
  dropTitle: 'Drag a photo here or click to choose',
  dropHint: 'JPEG, PNG, WebP, up to 10 MB',
  clearSelection: 'Clear the selection',
  catalogLoading: 'Loading products…',
  catalogFailed: 'Products could not be loaded.',
  catalogRetry: 'Try again',
  chooseProduct: 'Choose a product',
  promptLabel: 'Scene description',
  promptPlaceholder: 'Put the product on a marble table in morning light',
  promptEmpty: 'Write a short description of the scene',
  generating: 'Generating…',
  wait: (seconds) => `Wait ${seconds}s`,
  generate: 'Generate Scene',
  resultLoading: 'Creating the scene…',
  resultLoadingSub: 'This can take 5 to 30 seconds',
  resultErrorTitle: 'The scene could not be created',
  resultEmpty: 'Choose a photo, write a description, then press "Generate Scene"',
  resultAlt: 'Generated scene',
  download: 'Download',
  useForOrder: 'Use in a custom order',
  historyRegion: 'Generation history',
  historyTitle: 'My previous generations',
  restore: 'Restore this result',
  catalogButton: 'Choose from the catalog',
  catalogTitle: 'Choose a product from the catalog',
  searchLabel: 'Search for a product',
  searchPlaceholder: 'Product name',
  noMatch: 'No products match your search.',
  close: 'Close',
  dropHere: 'Drop the photo here',
  replacePhoto: 'Change the photo',
  resultEmptyIcon: 'Choose a photo and describe the scene, then press the generate button at the end of the field.',
  historyEmpty: 'No previous generations yet. Your last 3 scenes will appear here.',
  reopenScene: (prompt) => `Reopen the scene: ${prompt ?? ''}`,
  showingNow: 'Showing now',
  catalogImageFailed: 'The chosen product photo could not be loaded. Try again.',
  imageRequired: 'Choose a photo',
  imageType: 'Unsupported photo type. Supported types: JPEG, PNG, WebP',
  imageSize: 'The photo is larger than 10 MB',
};

export function sceneEditorCopy(english) {
  return english ? EN : AR;
}

const ERRORS = {
  unauthenticated: ['انتهت الجلسة. يرجى تسجيل الدخول من جديد.', 'Your session has ended. Please sign in again.'],
  forbidden_actor: ['هذه الميزة متاحة لحسابات العملاء فقط.', 'This feature is for customer accounts only.'],
  payload_too_large: ['حجم الصورة يتجاوز الحدّ الأقصى (10 ميجابايت).', 'The photo is larger than the 10 MB limit.'],
  rate_limited: ['كثرة المحاولات. حاول مرة أخرى بعد قليل.', 'Too many attempts. Try again shortly.'],
  'scene.busy': ['الخدمة مشغولة الآن. حاول مرة أخرى بعد لحظات.', 'The service is busy. Try again in a moment.'],
  'scene.budget_exceeded': ['انتهت حصّة اليوم. حاول مرة أخرى غدًا.', 'Today\'s limit is used up. Try again tomorrow.'],
  'scene.unavailable': ['خدمة توليد المشاهد غير متاحة حالياً. يرجى المحاولة بعد قليل.', 'Scene generation is unavailable right now. Try again shortly.'],
  validation: ['يرجى مراجعة المدخلات.', 'Check the photo and the description, then try again.'],
  unknown: ['تعذّر إنشاء المشهد. حاول مجددًا.', 'The scene could not be created. Try again.'],
};

/** Copy for a failed generation (`err` from api/sceneEditor.js: status, errorCode, message_text). */
export function describeSceneError(err, english) {
  const pick = (key) => ERRORS[key][english ? 1 : 0];
  if (!err) return pick('unknown');
  const code = err.errorCode || (err.status === 429 ? 'rate_limited' : err.status === 413 ? 'payload_too_large' : err.status === 422 ? 'validation' : null);
  // The server's own Arabic text is the most specific in Arabic (field-level validation).
  if (!english && err.message_text && (code === 'validation' || !ERRORS[code])) return err.message_text;
  return ERRORS[code] ? pick(code) : pick('unknown');
}

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** `damascene-scene-<id>.<ext>`, the extension taken from the downloaded bytes, else from the URL. */
export function sceneDownloadName(id, url, blobType) {
  let extension = EXTENSIONS[blobType];
  if (!extension) {
    try {
      const match = new URL(url, 'http://x').pathname.match(/\.(jpe?g|png|webp)$/i);
      extension = match ? match[1].toLowerCase().replace('jpeg', 'jpg') : null;
    } catch {
      extension = null;
    }
  }
  return `damascene-scene-${id ?? 'output'}.${extension ?? 'jpg'}`;
}
