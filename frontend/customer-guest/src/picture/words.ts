// What is said around a picture of a product as the customer wishes it: on the card of the assistant, and in a custom order.
import { ApiError, errorText, refusedField } from '../lib/answer';
import { counted } from '../lib/count';
import type { Lang } from '../lib/lang';
import { refusedAt, sceneError } from '../room/scenes';
import { PICTURES, SCENE } from '../room/words';
import type { Asked } from './types';

const AR = {
  /** The name of the card. */
  card: 'صورة المنتج كما تريده',
  // The questions
  which: 'أي منتج تقصد؟',
  name: 'الاسم، بالعربية أو بالإنكليزية',
  nameMissing: 'اكتب الاسم الذي تريده على المنتج.',
  hand: 'شكل الخط',
  naskh: 'نسخ', ruqaa: 'رقعة', kufi: 'كوفي',
  /** Stands in the three hands until the customer has typed something. */
  sample: 'الاسم',
  craft: 'طريقة الكتابة',
  shell: 'صدف', laser: 'حفر ليزر',
  wish: 'ماذا نغيّر فيه؟',
  wishMissing: 'اكتب ما تريد أن نغيّره في المنتج.',
  // Asking for the picture
  show: 'أرني الصورة',
  takes: 'تحتاج نحو نصف دقيقة.',
  addPlace: 'أضف صورة غرفتك',
  changePlace: 'غيّر الصورة',
  placeNote: 'تحتاج الصورة نحو نصف دقيقة. لا نحفظ صورة غرفتك.',
  elsewhere: 'نصنع لك صورة أخرى الآن. تستطيع طلب هذه حين تجهز.',
  // The picture
  approximate: 'صورة تقريبية صنعها الذكاء الاصطناعي. يؤكد لك المتجر إمكانية التنفيذ والسعر قبل أن تدفع.',
  approximateRoom: 'صورة تقريبية صنعها الذكاء الاصطناعي. المنتج الحقيقي كما في صفحته.',
  order: 'اطلبه هكذا',
  openProduct: 'افتح صفحة المنتج',
  another: 'جرّب مكاناً آخر',
  pictureGone: 'لم تعد هذه الصورة محفوظة.',
  // What is wrong
  productGone: 'هذا المنتج لم يعد في المتجر.',
  productFailed: 'لم يصل المنتج من الخادم.',
  tryAgain: 'حاول مجدداً',
  productRefused: 'لا نستطيع صنع صورة لهذا المنتج الآن.',
  noWordsOnTile: 'القيشاني لا يُحفر، لذلك لا نضع عليه اسماً ولا كتابة. نضعهما على الخشب أو النحاس.',
};
export type PictureWords = typeof AR;

const EN: PictureWords = {
  card: 'The product as you want it',
  which: 'Which product do you mean?',
  name: 'The name, in Arabic or in English',
  nameMissing: 'Type the name that you want on the product.',
  hand: 'The style of the letters',
  naskh: 'Naskh', ruqaa: 'Ruqaa', kufi: 'Kufic',
  sample: 'الاسم',
  craft: 'How it is written',
  shell: 'Shell', laser: 'Laser engraving',
  wish: 'What should we change?',
  wishMissing: 'Write what you want us to change on the product.',
  show: 'Show me the picture',
  takes: 'It takes about half a minute.',
  addPlace: 'Add a photo of your room',
  changePlace: 'Change the photo',
  placeNote: 'The picture takes about half a minute. We do not keep the photo of your room.',
  elsewhere: 'We are making another picture for you. You can ask for this one when it is ready.',
  approximate: 'An approximate picture made by AI. The shop confirms whether it can be made, and the price, before you pay.',
  approximateRoom: 'An approximate picture made by AI. The real product is as on its page.',
  order: 'Order it like this',
  openProduct: 'Open the product page',
  another: 'Try another place',
  pictureGone: 'This picture is no longer saved.',
  productGone: 'This product is no longer in the shop.',
  productFailed: 'The product did not arrive from the server.',
  tryAgain: 'Try again',
  productRefused: 'We cannot make a picture of this product right now.',
  noWordsOnTile: 'Painted tile cannot be engraved, so no name or writing goes on it. We put them on wood, copper or brass.',
};
export const PICTURE: Record<Lang, PictureWords> = { ar: AR, en: EN };

/** How many pictures the customer can still have made today. */
export const leftToday = (left: number, lang: Lang) => {
  const pictures = counted(left, lang, PICTURES, ['picture', 'pictures']);
  return lang === 'ar' ? `بقيت لك ${pictures} اليوم.` : `You have ${pictures} left today.`;
};

type Writing = Pick<Asked, 'text' | 'hand' | 'craft'>;
const inMarks = (text: string, lang: Lang) => (lang === 'ar' ? `«${text}»` : `“${text}”`), listed = (all: (string | null)[], lang: Lang) => all.filter(Boolean).join(lang === 'ar' ? '، ' : ', ');
const manner = ({ hand, craft }: Writing, lang: Lang) => [hand && PICTURE[lang][hand], craft && PICTURE[lang][craft]];
/** What is written on the product, how and with what: «محمد وسارة»، نسخ، صدف. These are the customer's words, and the picture is never read for them. */
export const written = (one: Writing, lang: Lang) => (one.text ? listed([inMarks(one.text, lang), ...manner(one, lang)], lang) : '');
/** The same for a page, where the name can run the other way. */
export const writtenParts = (one: Writing, lang: Lang) => ({ name: inMarks(one.text, lang), manner: listed(manner(one, lang), lang) });

/** Why no picture came, in the customer's language. `sent`: the server may have got the request. */
export function pictureError({ error, sent }: { error: unknown; sent: boolean }, lang: Lang): string {
  if (!sent && !(error instanceof ApiError)) return errorText(error, lang);
  if (error instanceof ApiError && error.code === 'scene.no_words_on_tile') return PICTURE[lang].noWordsOnTile;
  if (refusedField(error, ['source_product_id'])) return PICTURE[lang].productRefused;
  const { place, description } = refusedAt(error) ?? {}, wrong = place ?? description;
  if (wrong) return SCENE[lang][wrong];
  return sceneError(error instanceof ApiError && error.status === 422 ? new Error(error.message) : error, lang);
}
