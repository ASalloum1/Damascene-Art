// Review analysis (#238, decision #94 §3) for the admin and online-manager review screens:
// how a review's stored analysis reads, which reviews need follow-up, and the emotion
// filter. Nothing here names an emotion: the list comes from the server.
//
// The data the screens expect (stand-in until #122 adds it to the review list response):
//   list:   analysis: { service: 'available' | 'unavailable', emotions: [{ key, follow_up }] }
//   review: analysis: { status: 'analysed', emotions: [{ key, probability }], model: { id, version }, analysed_at }
//                   | { status: 'pending' }      (saved as pending_analysis; the analyser has not answered yet)
//                   | { status: 'no_text' }      (stars only, nothing to analyse)
// `emotions` on a review holds the active emotions only, as stored; none means neutral.

import { localDigits } from '../reviewModeration/reviewModerationModel.js';
import { NEUTRAL } from './emotionMap.js';

/** The filter keys besides the emotions themselves. */
export const FOLLOW_UP = 'follow_up';
export const PENDING = 'pending';

/** The two kinds of review, kept apart on every screen. */
export const REVIEW_SOURCES = ['product', 'customer'];

const COPY = {
  ar: {
    title: 'تحليل المشاعر',
    source: { product: 'تقييمات المنتجات', customer: 'تقييمات خدمة المتجر' },
    sourceOne: { product: 'تقييم منتج', customer: 'تقييم خدمة المتجر' },
    followUp: 'تحتاج متابعة',
    followUpHint: 'فيها شعور يحتاج متابعة، مهما كانت النجوم.',
    pending: 'بانتظار التحليل',
    pendingHint: 'حُفظ التقييم ولم يصل تحليله بعد، فلا نتيجة له الآن.',
    pendingAll: (n) => `${n} بانتظار التحليل`,
    unavailable: 'التحليل غير متاح',
    unavailableNotice: 'خدمة التحليل متوقفة الآن. التقييمات معروضة وتُدار كالمعتاد، وتُحلَّل حين تعود الخدمة.',
    unavailableHint: 'خدمة التحليل متوقفة، فلا نتيجة تُعرض لهذا التقييم الآن.',
    noText: 'بلا نص يُحلَّل',
    noTextHint: 'نجوم بلا نص، فلا شيء يُحلَّل.',
    neutral: 'محايد',
    neutralHint: 'لم يتجاوز أي شعور عتبته في هذا التقييم.',
    model: 'النموذج',
    analysedAt: 'وقت التحليل',
    probability: 'الاحتمال',
    detected: 'المشاعر المكتشفة',
    allEmotions: 'كل المشاعر',
    filterLabel: 'تصفية حسب الشعور',
    noMatch: 'لا تقييمات تطابق هذا الشعور.',
    loading: 'جارٍ تحميل التحليل…',
    empty: 'لا تقييمات لتحليلها بعد.',
    analysedOf: (n, total) => `حُلِّل ${n} من ${total}`,
    more: (n) => `+${n}`,
    showAll: 'كل المشاعر',
    showFewer: 'عرض أقل',
    clear: 'إزالة التصفية',
  },
  en: {
    title: 'Emotion analysis',
    source: { product: 'Product reviews', customer: 'Store ratings' },
    sourceOne: { product: 'Product review', customer: 'Store rating' },
    followUp: 'Needs follow-up',
    followUpHint: 'Carries an emotion that needs follow-up, whatever the stars say.',
    pending: 'Awaiting analysis',
    pendingHint: 'The review is saved and its analysis has not arrived yet, so there is no result.',
    pendingAll: (n) => `${n} awaiting analysis`,
    unavailable: 'Analysis unavailable',
    unavailableNotice: 'The analysis service is down. Reviews stay readable and can be moderated as usual; they are analysed once it is back.',
    unavailableHint: 'The analysis service is down, so no result shows for this review now.',
    noText: 'No text to analyse',
    noTextHint: 'Stars without text, so there is nothing to analyse.',
    neutral: 'Neutral',
    neutralHint: 'No emotion passed its threshold in this review.',
    model: 'Model',
    analysedAt: 'Analysed',
    probability: 'Probability',
    detected: 'Detected emotions',
    allEmotions: 'All emotions',
    filterLabel: 'Filter by emotion',
    noMatch: 'No reviews match this emotion.',
    loading: 'Loading the analysis…',
    empty: 'No reviews to analyse yet.',
    analysedOf: (n, total) => `${n} of ${total} analysed`,
    more: (n) => `+${n}`,
    showAll: 'All emotions',
    showFewer: 'Show fewer',
    clear: 'Clear filter',
  },
};

export const analysisCopy = (english) => COPY[english ? 'en' : 'ar'];

/** The server's emotion list as keys, in its order. */
export const catalogKeys = (catalog) => (catalog?.emotions ?? []).map((emotion) => emotion.key);

/** The emotions the server marks for follow-up (anger, disgust and sadness today). */
export function followUpKeys(catalog) {
  return new Set((catalog?.emotions ?? []).filter((emotion) => emotion.follow_up).map((emotion) => emotion.key));
}

/**
 * How one review's analysis reads on screen:
 * `{ state: 'analysed' | 'pending' | 'unavailable' | 'no_text', emotions, neutral, followUp, model, analysedAt }`.
 * While the service is down nothing is shown as a result, stored or not.
 */
export function analysisView(review, catalog, followUp = followUpKeys(catalog)) {
  if (catalog?.service === 'unavailable') return { state: 'unavailable', emotions: [], neutral: false, followUp: false };
  const analysis = review.analysis;
  if (analysis?.status === 'no_text') return { state: 'no_text', emotions: [], neutral: false, followUp: false };
  if (analysis?.status !== 'analysed') return { state: 'pending', emotions: [], neutral: false, followUp: false };
  const emotions = (analysis.emotions ?? []).toSorted((a, b) => b.probability - a.probability);
  return {
    state: 'analysed',
    emotions,
    neutral: emotions.length === 0,
    followUp: emotions.some((emotion) => followUp.has(emotion.key)),
    model: analysis.model,
    analysedAt: analysis.analysed_at,
  };
}

/** The filter's options, in order: follow-up, the server's emotions, neutral, awaiting analysis. */
export function emotionFilterKeys(catalog) {
  return [FOLLOW_UP, ...catalogKeys(catalog), NEUTRAL, PENDING];
}

export function matchesEmotionFilter(view, key) {
  if (!key) return true;
  if (key === FOLLOW_UP) return view.followUp;
  if (key === PENDING) return view.state === 'pending';
  if (key === NEUTRAL) return view.neutral;
  return view.state === 'analysed' && view.emotions.some((emotion) => emotion.key === key);
}

/** How many reviews each filter key matches: `{ [key]: n, analysed, total }`. */
export function emotionCounts(views, catalog) {
  const counts = Object.fromEntries(emotionFilterKeys(catalog).map((key) => [key, 0]));
  let analysed = 0;
  for (const view of views) {
    if (view.state === 'analysed') analysed += 1;
    for (const key of Object.keys(counts)) {
      if (matchesEmotionFilter(view, key)) counts[key] += 1;
    }
  }
  return { ...counts, analysed, total: views.length };
}

/** «٩١%» / «91%». */
export function percent(probability, english) {
  return localDigits(`${Math.round(probability * 100)}%`, english);
}
