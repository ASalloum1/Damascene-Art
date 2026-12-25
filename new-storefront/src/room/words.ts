// What the page of the scenes says: a product in a place the customer describes.
import type { Lang } from '../lib/lang';

const AR = {
  // The page
  documentTitle: 'المنتج في غرفتك',
  result: 'صورتك',
  needsAccount: 'نحفظ الصور التي تصنعها في حسابك، لذلك تحتاج أولاً إلى تسجيل الدخول.',
  // The photo
  photo: 'صورة من جهازي',
  photoRule: 'JPEG، PNG، WebP، حتى 10 ميغابايت',
  photoChosen: 'المنتج',
  photoChange: 'اختر صورة أخرى',
  photoRemove: 'أزل الصورة',
  photoMissing: 'اختر صورة أولاً: صورة من جهازك، أو منتجاً من المتجر.',
  photoType: 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP',
  photoSize: 'حجم الصورة يتجاوز 10 ميغابايت',
  // A product of the shop as the photo
  fromShop: 'اختر منتجاً من المتجر',
  chooseProduct: 'أي منتج تريد أن تراه؟',
  productsLoading: 'جارٍ تحميل المنتجات…',
  productsFailed: 'تعذّر تحميل المنتجات.',
  searchProducts: 'ابحث عن منتج',
  searchEmpty: 'لا منتجات تطابق بحثك.',
  productPhotoFailed: 'تعذّر تحميل صورة المنتج المختار. أعد المحاولة.',
  productGone: 'لم يعد هذا المنتج في المتجر. اختر منتجاً آخر.',
  // The description
  description: 'أين تريد أن تراه؟',
  descriptionMissing: 'اكتب أين تريد أن تراه، مثلاً: على طاولة السفرة.',
  descriptionTooLong: (most: number) => `الوصف أطول من ${most} حرف. اختصره قليلاً.`,
  // Making a scene
  make: 'اصنع الصورة',
  making: 'نصنع الصورة الآن…',
  howLong: 'تحتاج عادةً من 10 إلى 30 ثانية، وأحياناً أكثر.',
  mayLeave: 'تستطيع أن تتابع التصفّح. تجد الصورة هنا حين تعود.',
  stillMaking: 'الصورة التي طلبتها قبل قليل لم تجهز بعد. تظهر هنا حين تجهز.',
  wait: (seconds: number) => `انتظر ${seconds} ث`,
  ready: 'صورتك جاهزة.',
  scene: 'المنتج في المكان الذي وصفته',
  // What can be done with one
  save: 'احفظ الصورة',
  saveFailed: 'تعذّر حفظ الصورة. أعد المحاولة.',
  order: 'اطلب منتجاً كما في الصورة',
  // The last ones
  last: 'الصور التي صنعتها',
  showAgain: (description: string) => `أظهر الصورة: ${description}`,
  shownNow: 'معروض الآن',
};
export type SceneWords = typeof AR;

const EN: SceneWords = {
  documentTitle: 'In your room',
  result: 'Your picture',
  needsAccount: 'We keep the pictures you make in your account, so you need to sign in first.',
  photo: 'A photo from my device',
  photoRule: 'JPEG, PNG, WebP, up to 10 MB',
  photoChosen: 'The product',
  photoChange: 'Choose another photo',
  photoRemove: 'Remove the photo',
  photoMissing: 'Choose a photo first: one from your device, or a product from the shop.',
  photoType: 'Unsupported photo type. Supported types: JPEG, PNG, WebP',
  photoSize: 'The photo is larger than 10 MB',
  fromShop: 'Choose a product from the shop',
  chooseProduct: 'Which product do you want to see?',
  productsLoading: 'Loading products…',
  productsFailed: 'Could not load the products.',
  searchProducts: 'Search for a product',
  searchEmpty: 'No products match your search.',
  productPhotoFailed: 'Could not load the chosen product photo. Try again.',
  productGone: 'This product is no longer in the shop. Choose another one.',
  description: 'Where do you want to see it?',
  descriptionMissing: 'Write where you want to see it, for example: on the dining table.',
  descriptionTooLong: (most) => `The description is longer than ${most} characters. Make it a little shorter.`,
  make: 'Make the picture',
  making: 'Making the picture…',
  howLong: 'It usually takes 10 to 30 seconds, and sometimes longer.',
  mayLeave: 'You can go on browsing. The picture will be here when you come back.',
  stillMaking: 'The picture you asked for a moment ago is not ready yet. It appears here when it is.',
  wait: (seconds) => `Wait ${seconds}s`,
  ready: 'Your picture is ready.',
  scene: 'The product in the place you described',
  save: 'Save the picture',
  saveFailed: 'The picture could not be saved. Try again.',
  order: 'Ask for one as in the picture',
  last: 'Pictures you made',
  showAgain: (description) => `Show the picture: ${description}`,
  shownNow: 'Showing now',
};
export const SCENE: Record<Lang, SceneWords> = { ar: AR, en: EN };

/** Why a scene could not be made (`sceneError` in scenes.ts picks one). */
export const SCENE_ERRORS: Record<string, [ar: string, en: string]> = {
  unauthenticated: ['انتهت الجلسة، سجّل الدخول من جديد.', 'Your session has ended. Sign in again.'],
  forbidden_actor: ['هذه الميزة متاحة لحسابات العملاء فقط.', 'This feature is for customer accounts only.'],
  payload_too_large: ['حجم الصورة يتجاوز الحدّ الأقصى (10 ميغابايت).', 'The photo is larger than the 10 MB limit.'],
  photo_refused: ['لم تُقبل الصورة. اختر صورة بصيغة JPEG أو PNG أو WebP وبحجم لا يتجاوز 10 ميغابايت.', 'The photo was not accepted. Choose a JPEG, PNG or WebP photo of up to 10 MB.'],
  rate_limited: ['محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.', 'Too many attempts. Wait a moment and try again.'],
  today_used_up: ['انتهت حصّة اليوم. أعد المحاولة غداً.', 'Today\'s limit is used up. Try again tomorrow.'],
  'scene.unavailable': ['لا نستطيع صنع الصور الآن. أعد المحاولة بعد قليل.', 'We cannot make pictures right now. Try again shortly.'],
  validation: ['يرجى مراجعة الصورة والوصف، ثم إعادة المحاولة.', 'Check the photo and the description, then try again.'],
  unknown: ['لم تُصنع الصورة. ما كتبته باقٍ، أعد المحاولة.', 'The picture was not made. What you wrote is still here. Try again.'],
};
