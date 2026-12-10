// PROTOTYPE ONLY (#238). #122 deletes this folder with the switcher bar and each app's
// stand-in module. It shapes the stand-in analysis the way decision #94 §3 stores it,
// adds the labelled sample reviews, applies the owner's `?state=` switch, and answers
// moderation calls for sample reviews locally so they never reach the server.

import { reviewKey } from '../../reviewModeration/reviewModerationModel.js';

export const PROTOTYPE_VARIANTS = [
  { key: 'a', ar: 'داخل قائمة المراجعة', en: 'Inside the queue' },
  { key: 'b', ar: 'لوحة المشاعر أولاً', en: 'Emotion overview first' },
  { key: 'c', ar: 'تبويب تحليل مستقل', en: 'Separate analysis tab' },
];

export const PROTOTYPE_STATES = [
  { key: 'ready', ar: 'جاهزة', en: 'Ready' },
  { key: 'loading', ar: 'تحميل', en: 'Loading' },
  { key: 'empty', ar: 'لا تقييمات', en: 'Empty' },
  { key: 'pending', ar: 'بانتظار التحليل', en: 'Pending analysis' },
  { key: 'down', ar: 'الخدمة متوقفة', en: 'Service down' },
];

/** A stand-in model id no one can mistake for the real one. */
export const STAND_IN_MODEL = { id: 'stand-in', version: 'prototype-0' };

const HOUR = 3600000;
const iso = (ms) => new Date(ms).toISOString();

export const isSample = (review) => String(review.id).startsWith('sample-');

/** Moderation fields of a sample review, relative to now (72-hour window, 7-day auto-publish). */
function sampleReview(sample, english, now) {
  const submitted = now - sample.hoursAgo * HOUR;
  const due = submitted + 72 * HOUR;
  const decided = sample.status !== 'pending';
  return {
    id: sample.id,
    source: sample.source,
    customer: english ? `${sample.customer_en} (sample)` : `${sample.customer_ar} (مثال)`,
    email: null,
    customer_user_id: null,
    product: sample.source === 'product' ? (english ? sample.product_en : sample.product_ar) : null,
    store: sample.source === 'product' ? sample.store ?? null : null,
    rating: sample.rating,
    text: sample.text,
    date: iso(submitted),
    status: sample.status,
    status_label: sample.status,
    submitted_at: iso(submitted),
    auto_published: false,
    decision_due_at: iso(due),
    auto_publish_at: decided ? null : iso(submitted + 7 * 24 * HOUR),
    overdue: !decided && now > due,
    moderation: decided ? { action: sample.status === 'rejected' ? 'hidden' : 'published', reason: sample.reason ?? null, by: english ? 'Prototype' : 'نموذج أولي', at: iso(submitted + 2 * HOUR) } : null,
    public_reply: null,
    edited_at: null,
    support_conversation: null,
    analysis: sample.analysis
      ? { ...sample.analysis, model: STAND_IN_MODEL, analysed_at: iso(submitted + 4 * 60000) }
      : { status: 'pending' },
  };
}

/**
 * The page data under the owner's switches. `data` is the app's stand-in module:
 * `{ emotions, extendedEmotions, samples, analyse(review, extended) }`.
 */
export function applyStandIn({ status, reviews, state, extended, english, data, edits, now }) {
  const catalog = {
    service: state === 'down' ? 'unavailable' : 'available',
    emotions: extended ? data.extendedEmotions : data.emotions,
  };
  if (state === 'loading') return { status: 'loading', reviews: [], catalog };
  if (state === 'empty') return { status: 'empty', reviews: [], catalog };
  // The page's own loading and error states pass through unchanged.
  if (status === 'loading' || status === 'error') return { status, reviews: [], catalog };

  const pendingAll = (analysis) => (state === 'pending' && analysis?.status !== 'no_text' ? { status: 'pending' } : analysis);
  const samples = data.samples(extended).map((sample) => {
    const review = sampleReview(sample, english, now);
    return { ...review, ...edits[reviewKey(review)], analysis: pendingAll(review.analysis) };
  });
  const served = reviews.map((review) => {
    const analysis = data.analyse(review, extended);
    return {
      ...review,
      analysis: pendingAll(analysis.status === 'analysed'
        ? { ...analysis, model: STAND_IN_MODEL, analysed_at: iso(new Date(review.submitted_at ?? review.date).getTime() + 3 * 60000) }
        : analysis),
    };
  });
  const all = [...samples, ...served];
  return { status: all.length === 0 ? 'empty' : 'ready', reviews: all, catalog };
}

/** The moderation fields a sample keeps after a local publish, hide or reply. */
export const sampleEdit = (review) => ({ status: review.status, moderation: review.moderation, public_reply: review.public_reply, overdue: review.overdue });

/** The page's moderation api, with sample reviews answered here instead of by the server. */
export function withSampleApi(api, byKey, english) {
  const find = (source, id) => byKey.get(`${source}-${id}`);
  const by = english ? 'Prototype' : 'نموذج أولي';
  const at = () => new Date().toISOString();
  return {
    ...api,
    async updateStatus(source, id, body) {
      if (!String(id).startsWith('sample-')) return api.updateStatus(source, id, body);
      const review = find(source, id);
      return {
        review: {
          ...review,
          status: body.status,
          overdue: false,
          moderation: { action: body.status === 'rejected' ? 'hidden' : 'published', reason: body.reason ?? null, by, at: at() },
        },
      };
    },
    async savePublicReply(source, id, body) {
      if (!String(id).startsWith('sample-')) return api.savePublicReply(source, id, body);
      return { review: { ...find(source, id), public_reply: { text: body.text, by, at: at() } } };
    },
    async removePublicReply(source, id) {
      if (!String(id).startsWith('sample-')) return api.removePublicReply(source, id);
      return { review: { ...find(source, id), public_reply: null } };
    },
    async events(source, id, signal) {
      if (!String(id).startsWith('sample-')) return api.events(source, id, signal);
      const review = find(source, id);
      return { events: review ? [{ action: 'submitted', actor: 'customer', at: review.submitted_at }] : [] };
    },
  };
}
