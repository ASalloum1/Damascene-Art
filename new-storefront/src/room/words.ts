// The words of the scene editor, as the shop has them today.
import { ApiError } from '../lib/answer';
import type { Lang } from '../lib/lang';

const AR = {
  title: 'محرّر المشهد',
  subtitle: 'اختر صورة المنتج، صِف المكان الذي تتخيله فيه، ودع الذكاء الاصطناعي يضعه في مشهد فني.',
  controls: 'إعدادات التوليد',
  preview: 'المعاينة',
  sourceGroup: 'مصدر الصورة',
  chosenImageAlt: 'الصورة المختارة',
  removeImage: 'إزالة الصورة',
  dropTitle: 'اسحب صورة هنا أو انقر للاختيار',
  dropHint: 'JPEG، PNG، WebP، حتى 10 ميغابايت',
  dropHere: 'أفلت الصورة هنا',
  replacePhoto: 'تغيير الصورة',
  catalogButton: 'اختيار من الكتالوج',
  catalogTitle: 'اختر منتجاً من الكتالوج',
  catalogLoading: 'جارٍ تحميل المنتجات…',
  catalogFailed: 'تعذّر تحميل المنتجات.',
  searchLabel: 'ابحث عن منتج',
  searchPlaceholder: 'اسم المنتج',
  noMatch: 'لا منتجات تطابق بحثك.',
  promptLabel: 'وصف المشهد',
  promptPlaceholder: 'ضع المنتج على طاولة رخامية مع إضاءة الصباح',
  promptEmpty: 'اكتب وصفًا قصيرًا للمشهد',
  generating: 'جارٍ التوليد…',
  wait: (seconds: number) => `انتظر ${seconds} ث`,
  generate: 'توليد المشهد',
  resultLoading: 'جارٍ إنشاء المشهد…',
  resultLoadingSub: 'قد يستغرق ذلك من 5 إلى 30 ثانية',
  resultEmpty: 'اختر صورة واكتب وصف المشهد، ثم اضغط زر التوليد في آخر الحقل.',
  resultAlt: 'المشهد المُولَّد',
  download: 'تنزيل',
  useForOrder: 'استخدم في طلب مخصص',
  historyRegion: 'سجل التوليدات',
  historyTitle: 'توليداتي السابقة',
  historyEmpty: 'لا توليدات سابقة بعد. ستظهر هنا آخر 3 مشاهد تولّدها.',
  reopenScene: (prompt: string) => `إعادة فتح المشهد: ${prompt}`,
  showingNow: 'معروض الآن',
  catalogImageFailed: 'تعذّر تحميل صورة المنتج المختار. أعد المحاولة.',
  imageType: 'نوع الصورة غير مدعوم. الأنواع المدعومة: JPEG، PNG، WebP',
  imageSize: 'حجم الصورة يتجاوز 10 ميغابايت',
};
export type SceneWords = typeof AR;

const EN: SceneWords = {
  title: 'Scene Editor',
  subtitle: 'Choose a photo of the product, describe where you picture it, and let AI place it in an artistic scene.',
  controls: 'Generation settings',
  preview: 'Preview',
  sourceGroup: 'Photo source',
  chosenImageAlt: 'Chosen photo',
  removeImage: 'Remove the photo',
  dropTitle: 'Drag a photo here or click to choose',
  dropHint: 'JPEG, PNG, WebP, up to 10 MB',
  dropHere: 'Drop the photo here',
  replacePhoto: 'Change the photo',
  catalogButton: 'Choose from the catalog',
  catalogTitle: 'Choose a product from the catalog',
  catalogLoading: 'Loading products…',
  catalogFailed: 'Could not load the products.',
  searchLabel: 'Search for a product',
  searchPlaceholder: 'Product name',
  noMatch: 'No products match your search.',
  promptLabel: 'Scene description',
  promptPlaceholder: 'Put the product on a marble table in morning light',
  promptEmpty: 'Write a short description of the scene',
  generating: 'Generating…',
  wait: (seconds) => `Wait ${seconds}s`,
  generate: 'Generate Scene',
  resultLoading: 'Creating the scene…',
  resultLoadingSub: 'This can take 5 to 30 seconds',
  resultEmpty: 'Choose a photo and describe the scene, then press the generate button at the end of the field.',
  resultAlt: 'Generated scene',
  download: 'Download',
  useForOrder: 'Use in a custom order',
  historyRegion: 'Generation history',
  historyTitle: 'My previous generations',
  historyEmpty: 'No previous generations yet. Your last 3 scenes will appear here.',
  reopenScene: (prompt) => `Reopen the scene: ${prompt}`,
  showingNow: 'Showing now',
  catalogImageFailed: 'Could not load the chosen product photo. Try again.',
  imageType: 'Unsupported photo type. Supported types: JPEG, PNG, WebP',
  imageSize: 'The photo is larger than 10 MB',
};
export const SCENE: Record<Lang, SceneWords> = { ar: AR, en: EN };

const ERRORS: Record<string, [ar: string, en: string]> = {
  unauthenticated: ['انتهت الجلسة، سجّل الدخول من جديد.', 'Your session has ended. Sign in again.'],
  forbidden_actor: ['هذه الميزة متاحة لحسابات العملاء فقط.', 'This feature is for customer accounts only.'],
  payload_too_large: ['حجم الصورة يتجاوز الحدّ الأقصى (10 ميغابايت).', 'The photo is larger than the 10 MB limit.'],
  rate_limited: ['محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.', 'Too many attempts. Wait a moment and try again.'],
  'scene.busy': ['الخدمة مشغولة الآن. أعد المحاولة بعد لحظات.', 'The service is busy. Try again in a moment.'],
  'scene.budget_exceeded': ['انتهت حصّة اليوم. أعد المحاولة غداً.', 'Today\'s limit is used up. Try again tomorrow.'],
  'scene.unavailable': ['خدمة توليد المشاهد غير متاحة حالياً. أعد المحاولة بعد قليل.', 'Scene generation is unavailable right now. Try again shortly.'],
  validation: ['يرجى مراجعة المدخلات.', 'Check the photo and the description, then try again.'],
  unknown: ['تعذّر إنشاء المشهد. أعد المحاولة.', 'The scene could not be created. Try again.'],
};
const BY_STATUS: Record<number, string> = { 413: 'payload_too_large', 422: 'validation', 429: 'rate_limited' };

/** Why a scene could not be made. The server writes in Arabic and says best which field it refuses. */
export function sceneError(error: unknown, lang: Lang): string {
  const pair = lang === 'ar' ? 0 : 1;
  if (!(error instanceof ApiError)) return ERRORS.unknown[pair];
  const code = error.code ?? BY_STATUS[error.status] ?? 'unknown', own = error.body.message;
  if (lang === 'ar' && typeof own === 'string' && own && (code === 'validation' || !(code in ERRORS))) return own;
  return (ERRORS[code] ?? ERRORS.unknown)[pair];
}
