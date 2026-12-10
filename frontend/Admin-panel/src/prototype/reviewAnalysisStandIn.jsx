// PROTOTYPE ONLY (#238): the admin review screen's stand-in data for the review analysis
// layouts. Nothing here is real: the analyser does not exist yet. #122 deletes this file.
//
// The page's real reviews get a plausible stand-in result each (the seeded ones are all
// 4 to 5 stars). The sample reviews below, marked «(مثال)» on screen, show what the
// screen is for: anger, disgust and sadness, a star rating that disagrees with its text,
// Arabic, Syrian dialect and English, a review still awaiting analysis, and stars
// without text. `?emotions=17` swaps in a 17-emotion list the emotion map mostly does
// not know, to show the fallback.

import Tabs from '../components/ui/Tabs.jsx';
import ReviewAnalysisPrototype from '../../../shared/reviewAnalysis/prototype/ReviewAnalysisPrototype.jsx';

const EMOTIONS = [
  { key: 'anger', follow_up: true },
  { key: 'disgust', follow_up: true },
  { key: 'sadness', follow_up: true },
  { key: 'fear', follow_up: false },
  { key: 'surprise', follow_up: false },
  { key: 'joy', follow_up: false },
];

const EXTENDED_EMOTIONS = [
  ...EMOTIONS,
  { key: 'contempt', follow_up: true },
  { key: 'shame', follow_up: false },
  { key: 'guilt', follow_up: false },
  { key: 'embarrassment', follow_up: false },
  { key: 'amusement', follow_up: false },
  { key: 'contentment', follow_up: false },
  { key: 'excitement', follow_up: false },
  { key: 'pride', follow_up: false },
  { key: 'relief', follow_up: false },
  { key: 'satisfaction', follow_up: false },
  { key: 'sensory_pleasure', follow_up: false },
];

const analysed = (emotions) => ({ status: 'analysed', emotions });

function samples(extended) {
  return [
    {
      id: 'sample-1', source: 'product', product_ar: 'Copper Tray', product_en: 'Copper Tray', store: 'Damascene Art Downtown',
      customer_ar: 'سامر الحلبي', customer_en: 'Samer Al-Halabi', rating: 5, hoursAgo: 80, status: 'pending',
      text: 'خمس نجوم بس لأنو ما في أقل! الصينية وصلت مبعوجة وصرلي أسبوع عم راسلكن وما حدا رد.',
      analysis: analysed([
        { key: 'anger', probability: 0.91 },
        { key: 'disgust', probability: 0.58 },
        ...(extended ? [{ key: 'contempt', probability: 0.64 }] : []),
      ]),
    },
    {
      id: 'sample-2', source: 'product', product_ar: 'Damascus Lantern', product_en: 'Damascus Lantern', store: 'Damascene Art Downtown',
      customer_ar: 'هالة النوري', customer_en: 'Hala Al-Nouri', rating: 2, hoursAgo: 30, status: 'pending',
      text: 'اشتريت الفانوس هديةً لوالدتي، لكن النقش باهت ولا يشبه الصور. خيبة أمل كبيرة.',
      analysis: analysed([{ key: 'sadness', probability: 0.87 }]),
    },
    {
      id: 'sample-3', source: 'customer', customer_ar: 'دانة خوري', customer_en: 'Dana Khoury', rating: 1, hoursAgo: 50, status: 'pending',
      text: 'The courier was rude and the box reeked of smoke. Never again.',
      analysis: analysed([{ key: 'disgust', probability: 0.84 }, { key: 'anger', probability: 0.71 }]),
    },
    {
      id: 'sample-4', source: 'customer', customer_ar: 'مازن العلي', customer_en: 'Mazen Al-Ali', rating: 3, hoursAgo: 10, status: 'pending',
      text: 'الطلب تأخر أسبوع وما حدا عم يرد عالتلفون، خفت يكون ضاع.',
      analysis: analysed([{ key: 'fear', probability: 0.68 }, { key: 'sadness', probability: 0.53 }]),
    },
    {
      id: 'sample-5', source: 'product', product_ar: 'Mosaic Mirror', product_en: 'Mosaic Mirror', store: 'Damascene Art Downtown',
      customer_ar: 'لين سليمان', customer_en: 'Leen Suleiman', rating: 4, hoursAgo: 20, status: 'published',
      text: 'Honestly didn’t expect the inlay to be this fine. Wow.',
      analysis: analysed([
        { key: 'surprise', probability: 0.81 },
        { key: 'joy', probability: 0.76 },
        ...(extended ? [{ key: 'excitement', probability: 0.61 }] : []),
      ]),
    },
    {
      id: 'sample-6', source: 'customer', customer_ar: 'ريم الأيوبي', customer_en: 'Reem Al-Ayoubi', rating: 5, hoursAgo: 6, status: 'pending',
      text: 'تعامل راقٍ وتغليف أنيق، شكراً لكم.',
      analysis: analysed([{ key: 'joy', probability: 0.94 }]),
    },
    {
      id: 'sample-7', source: 'product', product_ar: 'Ceramic Vase', product_en: 'Ceramic Vase', store: 'Damascene Art Coast',
      customer_ar: 'كنان درويش', customer_en: 'Kinan Darwish', rating: 3, hoursAgo: 3, status: 'pending',
      text: 'المزهرية حلوة بس فيها خدش صغير عند القاعدة.',
      analysis: null,
    },
    {
      id: 'sample-8', source: 'customer', customer_ar: 'نور حداد', customer_en: 'Nour Haddad', rating: 4, hoursAgo: 15, status: 'pending',
      text: '',
      analysis: { status: 'no_text' },
    },
    {
      id: 'sample-9', source: 'product', product_ar: 'Wall Hanging', product_en: 'Wall Hanging', store: 'Damascene Art Coast',
      customer_ar: 'باسل قباني', customer_en: 'Basel Kabbani', rating: 4, hoursAgo: 40, status: 'published',
      text: 'Arrived as described.',
      analysis: analysed([]),
    },
  ];
}

/** A plausible stand-in result for one of the page's real reviews. */
function analyse(review, extended) {
  if (!review.text?.trim()) return { status: 'no_text' };
  const id = Number(review.id) || 0;
  if (id % 5 === 0) return { status: 'pending' };
  if (review.rating <= 2) return analysed([{ key: 'sadness', probability: 0.72 }]);
  if (review.rating === 3 || id % 7 === 1) return analysed([]);
  const joy = { key: 'joy', probability: 0.7 + (id % 4) * 0.07 };
  if (id % 3 === 0) {
    return analysed([joy, { key: 'surprise', probability: 0.55 }, ...(extended ? [{ key: 'satisfaction', probability: 0.52 }] : [])]);
  }
  return analysed([joy]);
}

const STAND_IN = { emotions: EMOTIONS, extendedEmotions: EXTENDED_EMOTIONS, samples, analyse };

export default function AdminReviewAnalysisPrototype({ ui, ...props }) {
  return <ReviewAnalysisPrototype {...props} ui={{ ...ui, Tabs }} standIn={STAND_IN} />;
}
