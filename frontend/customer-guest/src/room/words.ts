// What the page of the scenes says: a product of the shop in a photo of the customer's own place.
import { counted } from '../lib/count';
import type { Lang } from '../lib/lang';

const AR = {
  // The page
  documentTitle: 'المنتج في غرفتك',
  result: 'صورتك',
  needsAccount: 'نحفظ الصور التي تصنعها في حسابك، لذلك تحتاج أولاً إلى تسجيل الدخول.',
  // The product
  product: 'المنتج',
  productAsk: 'اختر منتجاً',
  productChange: 'غيّر المنتج',
  productMissing: 'اختر المنتج الذي تريد أن تراه.',
  productGone: 'لم يعد هذا المنتج في المتجر. اختر منتجاً آخر.',
  productFailed: 'تعذّر تحميل المنتج. اختره من المتجر.',
  productRefused: 'لا نستطيع استعمال هذا المنتج الآن. اختر منتجاً آخر.',
  chooseProduct: 'أي منتج تريد أن تراه؟',
  productsLoading: 'جارٍ تحميل المنتجات…',
  productsFailed: 'تعذّر تحميل المنتجات.',
  searchProducts: 'ابحث عن منتج',
  searchEmpty: 'لا منتجات تطابق بحثك.',
  // The photo of the place
  place: 'صورة المكان',
  placeAsk: 'ارفع صورة المكان',
  placeHint: 'غرفتك أو الزاوية التي تريد أن تراه فيها. حتى 10 ميغابايت',
  placeChange: 'غيّر الصورة',
  placeCamera: 'التقط صورة',
  placeShown: 'صورة المكان التي اخترتها',
  placeMissing: 'ارفع صورة للمكان الذي تريد أن تراه فيه.',
  placeLost: 'لم تبقَ صورتك بعد إعادة تحميل الصفحة، اخترها من جديد.',
  placeRefused: 'لم نستطع استعمال هذه الصورة. اختر صورة أخرى بصيغة JPEG أو PNG أو WebP.',
  photoType: 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP',
  photoSize: 'حجم الصورة يتجاوز 10 ميغابايت. اختر صورة أصغر.',
  // The text
  description: 'أين نضعه؟',
  descriptionExample: 'مثلاً: على الطاولة قرب النافذة',
  descriptionHint: 'إذا تركته فارغاً، نضعه في المكان الأنسب.',
  descriptionTooLong: 'النص أطول من 1000 حرف. اختصره قليلاً.',
  // Making a scene
  make: 'اصنع الصورة',
  making: 'نصنع الصورة الآن…',
  howLong: 'تحتاج عادةً إلى نحو نصف دقيقة، وأحياناً أكثر.',
  slow: 'تأخذ هذه الصورة وقتاً أطول من المعتاد، وما زلنا نصنعها.',
  mayLeave: 'تستطيع أن تتابع التصفّح. تجد الصورة هنا حين تعود.',
  stillMaking: 'الصورة التي طلبتها قبل قليل لم تجهز بعد. تظهر هنا حين تجهز.',
  wait: (seconds: number) => `انتظر ${seconds} ث`,
  ready: 'صورتك جاهزة.',
  /** The name of a scene without a text. */
  scene: 'المنتج في غرفتك',
  // What can be done with one
  save: 'احفظ الصورة',
  saveFailed: 'تعذّر حفظ الصورة. أعد المحاولة.',
  order: 'اطلبه باسمك أو بتعديل تريده',
  orderChange: 'اطلبه بتعديل تريده',
  another: 'جرّب مكاناً آخر',
  // The last ones
  last: 'الصور التي صنعتها',
  /** `at`: for a scene without a text, which of the last ones it is. */
  showAgain: (name: string, at?: number) => `أظهر الصورة: ${name}${at ? ` (${at})` : ''}`,
  shownNow: 'معروض الآن',
};
export type SceneWords = typeof AR;

const EN: SceneWords = {
  documentTitle: 'In your room',
  result: 'Your picture',
  needsAccount: 'We keep the pictures you make in your account, so you need to sign in first.',
  product: 'The product',
  productAsk: 'Choose a product',
  productChange: 'Change the product',
  productMissing: 'Choose the product that you want to see.',
  productGone: 'This product is no longer in the shop. Choose another one.',
  productFailed: 'Could not load the product. Choose it from the shop.',
  productRefused: 'We cannot use this product right now. Choose another one.',
  chooseProduct: 'Which product do you want to see?',
  productsLoading: 'Loading products…',
  productsFailed: 'Could not load the products.',
  searchProducts: 'Search for a product',
  searchEmpty: 'No products match your search.',
  place: 'Photo of the place',
  placeAsk: 'Add a photo of the place',
  placeHint: 'Your room, or the corner where you want to see it. Up to 10 MB',
  placeChange: 'Change the photo',
  placeCamera: 'Take a photo',
  placeShown: 'The photo of the place that you chose',
  placeMissing: 'Add a photo of the place where you want to see it.',
  placeLost: 'Your photo did not stay after the page loaded again. Choose it again.',
  placeRefused: 'We could not use this photo. Choose another JPEG, PNG or WebP photo.',
  photoType: 'Unsupported photo type. Supported types: JPEG, PNG, WebP',
  photoSize: 'The photo is larger than 10 MB. Choose a smaller one.',
  description: 'Where should we put it?',
  descriptionExample: 'For example: on the table by the window',
  descriptionHint: 'If you leave it empty, we put it in the spot that suits it best.',
  descriptionTooLong: 'The text is longer than 1000 characters. Make it a little shorter.',
  make: 'Make the picture',
  making: 'Making the picture…',
  howLong: 'It usually takes about half a minute, and sometimes longer.',
  slow: 'This picture is taking longer than usual. We are still making it.',
  mayLeave: 'You can go on browsing. The picture will be here when you come back.',
  stillMaking: 'The picture you asked for a moment ago is not ready yet. It appears here when it is.',
  wait: (seconds) => `Wait ${seconds}s`,
  ready: 'Your picture is ready.',
  scene: 'The product in your room',
  save: 'Save the picture',
  saveFailed: 'The picture could not be saved. Try again.',
  order: 'Order it with your name or a change',
  orderChange: 'Order it with a change',
  another: 'Try another place',
  last: 'Pictures you made',
  showAgain: (name, at) => `Show the picture: ${name}${at ? ` (${at})` : ''}`,
  shownNow: 'Showing now',
};
export const SCENE: Record<Lang, SceneWords> = { ar: AR, en: EN };

/** Why a scene could not be made (`sceneError` in scenes.ts picks one). What is about one of its slots is in SCENE. */
export const SCENE_ERRORS: Record<string, [ar: string, en: string]> = {
  unauthenticated: ['انتهت الجلسة، سجّل الدخول من جديد.', 'Your session has ended. Sign in again.'],
  forbidden_actor: ['هذه الميزة متاحة لحسابات العملاء فقط.', 'This feature is for customer accounts only.'],
  rate_limited: ['محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.', 'Too many attempts. Wait a moment and try again.'],
  lost: ['انقطع الاتصال. إن وصلنا طلبك فستظهر الصورة هنا خلال دقيقة، وإن لم تظهر فأعد المحاولة.', 'The connection was lost. If your request reached us, the picture appears here within a minute. If it does not, try again.'],
  'scene.in_progress': ['هذه الصورة تُصنع الآن. انتظر حتى تكتمل.', 'This picture is being made now. Wait until it is finished.'],
  'scene.down': ['الخدمة غير متاحة حالياً، يرجى المحاولة لاحقاً.', 'The service is unavailable right now. Please try again later.'],
  'scene.unavailable': ['لا نستطيع صنع الصور الآن. أعد المحاولة بعد قليل.', 'We cannot make pictures right now. Try again shortly.'],
  validation: ['راجع المنتج وصورة المكان، ثم أعد المحاولة.', 'Check the product and the photo of the place, then try again.'],
  unknown: ['لم تُصنع الصورة. ما اخترته وكتبته باقٍ، أعد المحاولة.', 'The picture was not made. What you chose and wrote is still here. Try again.'],
};

/** After a number. */
export const PICTURES = { one: 'صورة واحدة', two: 'صورتان', few: 'صور', many: 'صورة', other: 'صورة' };
// After «بعد».
const HOURS = { one: 'ساعة واحدة', two: 'ساعتين', few: 'ساعات', many: 'ساعة', other: 'ساعة' };
const MINUTES = { one: 'دقيقة واحدة', two: 'دقيقتين', few: 'دقائق', many: 'دقيقة', other: 'دقيقة' };
/** The pictures of the day are used up. `minutes`: until the next one is possible. A time to wait is right in every time zone, a time of the clock is not. */
export function dayIsFull(limit: number, minutes: number, lang: Lang) {
  const pictures = counted(limit, lang, PICTURES, ['picture', 'pictures']);
  const wait = minutes < 60 ? counted(Math.max(1, minutes), lang, MINUTES, ['minute', 'minutes']) : counted(Math.ceil(minutes / 60), lang, HOURS, ['hour', 'hours']);
  return lang === 'ar' ? `وصلت إلى الحد اليومي، وهو ${pictures}. تستطيع صنع صورة جديدة بعد ${wait}.` : `You have reached the daily limit of ${pictures}. You can make a new one in ${wait}.`;
}
