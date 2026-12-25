import type { MyReview, ReviewRules } from '../lib/api';
import { counted, STARS } from '../lib/count';
import { dayOf } from '../lib/date';
import type { Lang } from '../lib/lang';
import type { ProductReview, StoreReview } from './reviews';
import { HIDDEN_REASONS, RATE, REVIEW_NOTES, STAR_WORDS } from './words/rate';

export type ReviewStatus = MyReview['status'];
const at = (lang: Lang) => (lang === 'ar' ? 0 : 1);

/** Where a customer's own review stands. Only they see it. A state this site does not know is not published yet. */
export function reviewStatus(status: string, lang: Lang): { status: ReviewStatus; text: string } {
  const { states } = RATE[lang], known = status in states ? (status as ReviewStatus) : 'pending';
  return { status: known, text: states[known] };
}

/** What happens next with it. A rating of the store cannot be changed, so nothing is said about changing it, and nothing at all once it is published. */
export function reviewNote({ status, hidden_reason }: Pick<MyReview, 'status' | 'hidden_reason'>, rules: ReviewRules, of: 'product' | 'store', lang: Lang): string | null {
  const known = reviewStatus(status, lang).status, store = of === 'store', { decision_hours: hours, auto_publish_days: days } = rules;
  if (known === 'published') return store ? null : REVIEW_NOTES.published[at(lang)];
  if (known === 'pending') return REVIEW_NOTES[store ? 'storePending' : 'pending'](hours, days)[at(lang)];
  return REVIEW_NOTES[store ? 'storeHidden' : 'hidden'](HIDDEN_REASONS[hidden_reason ?? ''] ?? HIDDEN_REASONS.other)[at(lang)];
}

/** «4 نجوم، جيد جداً» */
export const starsText = (stars: number, lang: Lang) => {
  const word = STAR_WORDS[stars as keyof typeof STAR_WORDS]?.[at(lang)];
  return `${counted(stars, lang, STARS, ['star', 'stars'])}${word ? `${lang === 'ar' ? '، ' : ', '}${word}` : ''}`;
};

export type ReviewFacts = {
  stars: number; starsText: string;
  status: ReviewStatus; statusText: string;
  /** What happens next, or null when nothing does. */
  note: string | null;
  /** The customer's own words, or null for stars alone. */
  text: string | null;
  sent: { iso: string; text: string } | null;
  /** The store's public answer. */
  reply: { text: string; at: { iso: string; text: string } | null } | null;
};
const dayFact = (iso: string | null, lang: Lang) => (iso ? { iso, text: dayOf(iso, lang) } : null);
export function reviewFacts(review: Omit<ProductReview, 'product'> | Omit<StoreReview, 'order'>, rules: ReviewRules, of: 'product' | 'store', lang: Lang): ReviewFacts {
  const { status, text } = reviewStatus(review.status, lang);
  return {
    stars: review.rating, starsText: starsText(review.rating, lang), status, statusText: text, note: reviewNote(review, rules, of, lang),
    text: review.text?.trim() || null, sent: dayFact(review.submitted_at, lang), reply: review.reply?.text ? { text: review.reply.text, at: dayFact(review.reply.replied_at, lang) } : null,
  };
}
