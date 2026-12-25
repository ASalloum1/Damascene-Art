// What the page of the scenes says: a product in a place the customer describes.
import { ApiError, refusedField } from '../lib/answer';
import type { Lang } from '../lib/lang';

const AR = {
  // The page
  documentTitle: 'محرّر المشهد',
  title: 'محرّر المشهد',
  intro: 'اختر صورة المنتج، صِف المكان الذي تتخيله فيه، ودع الذكاء الاصطناعي يضعه في مشهد فني.',
  asking: 'إعدادات التوليد',
  result: 'المعاينة',
  how: 'اختر صورة واكتب وصف المشهد، ثم اضغط زر التوليد.',
  needsAccount: 'تُحفظ مشاهدك في حسابك، لذلك يحتاج إنشاء مشهد إلى تسجيل الدخول.',
  // The photo
  photo: 'مصدر الصورة',
  photoAsk: 'اسحب صورة هنا أو انقر للاختيار',
  photoRule: 'JPEG، PNG، WebP، حتى 10 ميغابايت',
  photoDrop: 'أفلت الصورة هنا',
  photoChosen: 'الصورة المختارة',
  photoChange: 'تغيير الصورة',
  photoRemove: 'إزالة الصورة',
  photoMissing: 'اختر صورة أولاً: صورة من جهازك، أو منتجاً من المتجر.',
  photoType: 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP',
  photoSize: 'حجم الصورة يتجاوز 10 ميغابايت',
  // A product of the shop as the photo
  fromShop: 'اختيار من الكتالوج',
  chooseProduct: 'اختر منتجاً من الكتالوج',
  productsLoading: 'جارٍ تحميل المنتجات…',
  productsFailed: 'تعذّر تحميل المنتجات.',
  searchProducts: 'ابحث عن منتج',
  searchExample: 'اسم المنتج',
  searchEmpty: 'لا منتجات تطابق بحثك.',
  productPhotoFailed: 'تعذّر تحميل صورة المنتج المختار. أعد المحاولة.',
  productGone: 'لم يعد هذا المنتج في المتجر. اختر منتجاً آخر.',
  // The description
  description: 'وصف المشهد',
  descriptionExample: 'ضع المنتج على طاولة رخامية مع إضاءة الصباح',
  descriptionMissing: 'اكتب وصفًا قصيرًا للمشهد',
  descriptionTooLong: (most: number) => `الوصف أطول من ${most} حرف. اختصره قليلاً.`,
  // Making a scene
  make: 'توليد المشهد',
  making: 'جارٍ إنشاء المشهد…',
  howLong: 'يستغرق ذلك عادةً من 10 إلى 30 ثانية، وقد يطول أكثر.',
  mayLeave: 'تستطيع متابعة التصفّح، وستجد المشهد هنا عندما تعود.',
  stillMaking: 'المشهد الذي طلبته قبل قليل ما زال قيد الإنشاء. يظهر هنا عندما يجهز.',
  wait: (seconds: number) => `انتظر ${seconds} ث`,
  ready: 'المشهد جاهز.',
  scene: 'المشهد المُولَّد',
  // What can be done with one
  save: 'تنزيل',
  saveFailed: 'تعذّر تنزيل المشهد. أعد المحاولة.',
  order: 'استخدم في طلب مخصص',
  // The last ones
  last: 'توليداتي السابقة',
  lastNone: 'لا توليدات سابقة بعد. ستظهر هنا آخر 3 مشاهد تولّدها.',
  showAgain: (description: string) => `إعادة فتح المشهد: ${description}`,
  shownNow: 'معروض الآن',
};
export type SceneWords = typeof AR;

const EN: SceneWords = {
  documentTitle: 'Scene Editor',
  title: 'Scene Editor',
  intro: 'Choose a photo of the product, describe where you picture it, and let AI place it in an artistic scene.',
  asking: 'Generation settings',
  result: 'Preview',
  how: 'Choose a photo and describe the scene, then press the generate button.',
  needsAccount: 'Your scenes are kept in your account, so you need to sign in to create one.',
  photo: 'Photo source',
  photoAsk: 'Drag a photo here or click to choose',
  photoRule: 'JPEG, PNG, WebP, up to 10 MB',
  photoDrop: 'Drop the photo here',
  photoChosen: 'Chosen photo',
  photoChange: 'Change the photo',
  photoRemove: 'Remove the photo',
  photoMissing: 'Choose a photo first: one from your device, or a product from the shop.',
  photoType: 'Unsupported photo type. Supported types: JPEG, PNG, WebP',
  photoSize: 'The photo is larger than 10 MB',
  fromShop: 'Choose from the catalog',
  chooseProduct: 'Choose a product from the catalog',
  productsLoading: 'Loading products…',
  productsFailed: 'Could not load the products.',
  searchProducts: 'Search for a product',
  searchExample: 'Product name',
  searchEmpty: 'No products match your search.',
  productPhotoFailed: 'Could not load the chosen product photo. Try again.',
  productGone: 'This product is no longer in the shop. Choose another one.',
  description: 'Scene description',
  descriptionExample: 'Put the product on a marble table in morning light',
  descriptionMissing: 'Write a short description of the scene',
  descriptionTooLong: (most) => `The description is longer than ${most} characters. Make it a little shorter.`,
  make: 'Generate Scene',
  making: 'Creating the scene…',
  howLong: 'This usually takes 10 to 30 seconds, and sometimes longer.',
  mayLeave: 'You can go on browsing. The scene will be here when you come back.',
  stillMaking: 'The scene you asked for a moment ago is still being created. It appears here when it is ready.',
  wait: (seconds) => `Wait ${seconds}s`,
  ready: 'The scene is ready.',
  scene: 'Generated scene',
  save: 'Download',
  saveFailed: 'The scene could not be downloaded. Try again.',
  order: 'Use in a custom order',
  last: 'My previous generations',
  lastNone: 'No previous generations yet. Your last 3 scenes will appear here.',
  showAgain: (description) => `Reopen the scene: ${description}`,
  shownNow: 'Showing now',
};
export const SCENE: Record<Lang, SceneWords> = { ar: AR, en: EN };

/** Why a scene could not be made, by the server's code or its status. */
export const SCENE_ERRORS: Record<string, [ar: string, en: string]> = {
  unauthenticated: ['انتهت الجلسة، سجّل الدخول من جديد.', 'Your session has ended. Sign in again.'],
  forbidden_actor: ['هذه الميزة متاحة لحسابات العملاء فقط.', 'This feature is for customer accounts only.'],
  payload_too_large: ['حجم الصورة يتجاوز الحدّ الأقصى (10 ميغابايت).', 'The photo is larger than the 10 MB limit.'],
  photo_refused: ['لم تُقبل الصورة. اختر صورة بصيغة JPEG أو PNG أو WebP وبحجم لا يتجاوز 10 ميغابايت.', 'The photo was not accepted. Choose a JPEG, PNG or WebP photo of up to 10 MB.'],
  rate_limited: ['محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.', 'Too many attempts. Wait a moment and try again.'],
  today_used_up: ['انتهت حصّة اليوم. أعد المحاولة غداً.', 'Today\'s limit is used up. Try again tomorrow.'],
  'scene.unavailable': ['خدمة توليد المشاهد غير متاحة حالياً. أعد المحاولة بعد قليل.', 'Scene generation is unavailable right now. Try again shortly.'],
  validation: ['يرجى مراجعة الصورة والوصف، ثم إعادة المحاولة.', 'Check the photo and the description, then try again.'],
  unknown: ['تعذّر إنشاء المشهد. أعد المحاولة.', 'The scene could not be created. Try again.'],
};
const BY_STATUS: Record<number, string> = { 401: 'unauthenticated', 403: 'forbidden_actor', 413: 'payload_too_large', 422: 'validation', 429: 'rate_limited' };

export function sceneError(error: unknown, lang: Lang): string {
  const says = (name: string) => (SCENE_ERRORS[name] ?? SCENE_ERRORS.unknown)[lang === 'ar' ? 0 : 1];
  if (!(error instanceof ApiError)) return says('unknown');
  const code = error.code && error.code in SCENE_ERRORS ? error.code : BY_STATUS[error.status] ?? 'unknown';
  // Both limits, 5 a minute and 30 a day, answer with the same code. Only the time to wait tells them apart.
  if (code === 'rate_limited') return says((error.wait ?? 0) > 3600 ? 'today_used_up' : code);
  const field = refusedField(error, ['image', 'prompt', 'source_product_id']);
  return field === 'image' ? says('photo_refused') : field === 'prompt' ? SCENE[lang].descriptionMissing : field ? SCENE[lang].productGone : says(code);
}
