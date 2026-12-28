// Counted nouns in the three apps, in both languages (#179).
import { formatNum } from './dailyWorkbenchHelpers.mjs';

// Arabic forms follow the standard plural categories (CLDR), which start again at each hundred:
// one 1 · two 2 · few 3-10, 103-110 · many 11-99, 111-199 · other 0, 100, 101, 102, 200.
// "one" and "two" already carry the number; the other forms follow its digits.
const WORDS = {
  item: { one: 'بند واحد', two: 'بندان', few: 'بنود', many: 'بنداً', other: 'بند', en: ['item', 'items'] },
  openItem: { one: 'بند واحد مفتوح', two: 'بندان مفتوحان', few: 'بنود مفتوحة', many: 'بنداً مفتوحاً', other: 'بند مفتوح', en: ['open item', 'open items'] },
  product: { one: 'منتج واحد', two: 'منتجان', few: 'منتجات', many: 'منتجاً', other: 'منتج', en: ['product', 'products'] },
  savedProduct: { one: 'منتج واحد محفوظ', two: 'منتجان محفوظان', few: 'منتجات محفوظة', many: 'منتجاً محفوظاً', other: 'منتج محفوظ', en: ['saved product', 'saved products'] },
  similarProduct: { one: 'منتج واحد مشابه', two: 'منتجان مشابهان', few: 'منتجات مشابهة', many: 'منتجاً مشابهاً', other: 'منتج مشابه', en: ['similar product', 'similar products'] },
  piece: { one: 'قطعة واحدة', two: 'قطعتان', few: 'قطع', many: 'قطعة', other: 'قطعة', en: ['piece', 'pieces'] },
  selectedPiece: { one: 'قطعة واحدة مختارة', two: 'قطعتان مختارتان', few: 'قطع مختارة', many: 'قطعة مختارة', other: 'قطعة مختارة', en: ['selected piece', 'selected pieces'] },
  rejectedPiece: { one: 'قطعة واحدة مرفوضة', two: 'قطعتان مرفوضتان', few: 'قطع مرفوضة', many: 'قطعة مرفوضة', other: 'قطعة مرفوضة', en: ['rejected piece', 'rejected pieces'] },
  promisedPiece: { one: 'قطعة واحدة موعودة', two: 'قطعتان موعودتان', few: 'قطع موعودة', many: 'قطعة موعودة', other: 'قطعة موعودة', en: ['promised piece', 'promised pieces'] },
  parcel: { one: 'طرد واحد', two: 'طردان', few: 'طرود', many: 'طرداً', other: 'طرد', en: ['parcel', 'parcels'] },
  order: { one: 'طلب واحد', two: 'طلبان', few: 'طلبات', many: 'طلباً', other: 'طلب', en: ['order', 'orders'] },
  request: { one: 'طلب واحد', two: 'طلبان', few: 'طلبات', many: 'طلباً', other: 'طلب', en: ['request', 'requests'] },
  task: { one: 'عمل واحد', two: 'عملان', few: 'أعمال', many: 'عملاً', other: 'عمل', en: ['task', 'tasks'] },
  matter: { one: 'أمر واحد', two: 'أمران', few: 'أمور', many: 'أمراً', other: 'أمر', en: ['matter', 'matters'] },
  draft: { one: 'مسودة واحدة', two: 'مسودتان', few: 'مسودات', many: 'مسودة', other: 'مسودة', en: ['draft', 'drafts'] },
  invoice: { one: 'فاتورة واحدة', two: 'فاتورتان', few: 'فواتير', many: 'فاتورة', other: 'فاتورة', en: ['invoice', 'invoices'] },
  movement: { one: 'حركة واحدة', two: 'حركتان', few: 'حركات', many: 'حركة', other: 'حركة', en: ['entry', 'entries'] },
  recordedMovement: { one: 'حركة واحدة مسجلة', two: 'حركتان مسجلتان', few: 'حركات مسجلة', many: 'حركة مسجلة', other: 'حركة مسجلة', en: ['recorded movement', 'recorded movements'] },
  label: { one: 'ملصق واحد', two: 'ملصقان', few: 'ملصقات', many: 'ملصقاً', other: 'ملصق', en: ['label', 'labels'] },
  photo: { one: 'صورة واحدة', two: 'صورتان', few: 'صور', many: 'صورة', other: 'صورة', en: ['photo', 'photos'] },
  scene: { one: 'مشهد واحد', two: 'مشهدان', few: 'مشاهد', many: 'مشهداً', other: 'مشهد', en: ['scene', 'scenes'] },
  star: { one: 'نجمة واحدة', two: 'نجمتان', few: 'نجوم', many: 'نجمة', other: 'نجمة', en: ['star', 'stars'] },
  store: { one: 'متجر واحد', two: 'متجران', few: 'متاجر', many: 'متجراً', other: 'متجر', en: ['store', 'stores'] },
  branch: { one: 'فرع واحد', two: 'فرعان', few: 'فروع', many: 'فرعاً', other: 'فرع', en: ['branch', 'branches'] },
  till: { one: 'خزينة واحدة', two: 'خزينتان', few: 'خزائن', many: 'خزينة', other: 'خزينة', en: ['till', 'tills'] },
  location: { one: 'موقع واحد', two: 'موقعان', few: 'مواقع', many: 'موقعاً', other: 'موقع', en: ['location', 'locations'] },
  address: { one: 'عنوان واحد', two: 'عنوانان', few: 'عناوين', many: 'عنواناً', other: 'عنوان', en: ['address', 'addresses'] },
  result: { one: 'نتيجة واحدة', two: 'نتيجتان', few: 'نتائج', many: 'نتيجة', other: 'نتيجة', en: ['result', 'results'] },
  account: { one: 'حساب واحد', two: 'حسابان', few: 'حسابات', many: 'حساباً', other: 'حساب', en: ['account', 'accounts'] },
  conversation: { one: 'محادثة واحدة', two: 'محادثتان', few: 'محادثات', many: 'محادثة', other: 'محادثة', en: ['conversation', 'conversations'] },
  unreadMessage: { one: 'رسالة واحدة لم تُقرأ', two: 'رسالتان لم تُقرآ', few: 'رسائل لم تُقرأ', many: 'رسالة لم تُقرأ', other: 'رسالة لم تُقرأ', en: ['unread message', 'unread messages'] },
  couponUse: { one: 'استعمال واحد', two: 'استعمالان', few: 'استعمالات', many: 'استعمالاً', other: 'استعمال', en: ['use', 'uses'] },
  review: { one: 'تقييم واحد', two: 'تقييمان', few: 'تقييمات', many: 'تقييماً', other: 'تقييم', en: ['review', 'reviews'] },
  reviewToDecide: { one: 'تقييم واحد ينتظر قراراً', two: 'تقييمان ينتظران قراراً', few: 'تقييمات تنتظر قراراً', many: 'تقييماً ينتظر قراراً', other: 'تقييم ينتظر قراراً', en: ['review needs a decision', 'reviews need a decision'] },
  connectedPhone: { one: 'هاتف واحد متصل', two: 'هاتفان متصلان', few: 'هواتف متصلة', many: 'هاتفاً متصلاً', other: 'هاتف متصل', en: ['phone connected', 'phones connected'] },
  device: { one: 'جهاز واحد', two: 'جهازان', few: 'أجهزة', many: 'جهازاً', other: 'جهاز', en: ['device', 'devices'] },
  second: { one: 'ثانية واحدة', two: 'ثانيتان', few: 'ثوانٍ', many: 'ثانية', other: 'ثانية', en: ['second', 'seconds'] },
  minute: { one: 'دقيقة واحدة', two: 'دقيقتان', few: 'دقائق', many: 'دقيقة', other: 'دقيقة', en: ['minute', 'minutes'] },
  hour: { one: 'ساعة واحدة', two: 'ساعتان', few: 'ساعات', many: 'ساعة', other: 'ساعة', en: ['hour', 'hours'] },
  day: { one: 'يوم واحد', two: 'يومان', few: 'أيام', many: 'يوماً', other: 'يوم', en: ['day', 'days'] },
};

const arabicForm = new Intl.PluralRules('ar-u-nu-latn');

/**
 * «قطعتان», «3 قطع», "1 piece".
 * @param {keyof typeof WORDS} kind
 * @param {{ afterPreposition?: boolean }} [options] true when the count follows a preposition, a verb or
 *   the noun of an action, where the Arabic dual changes: «منذ دقيقتين», «إضافة قطعتين».
 */
export function countWords(kind, count, lang = 'ar', { afterPreposition = false } = {}) {
  const n = Number(count) || 0;
  const word = WORDS[kind];
  if (lang === 'en') return `${formatNum(n)} ${word.en[n === 1 ? 0 : 1]}`;
  if (n === 1) return word.one;
  if (n === 2) return afterPreposition ? word.two.replace(/ان(?= |$)/g, 'ين') : word.two;
  const form = arabicForm.select(n);
  return `${formatNum(n)} ${word[form] ?? word.other}`;
}
