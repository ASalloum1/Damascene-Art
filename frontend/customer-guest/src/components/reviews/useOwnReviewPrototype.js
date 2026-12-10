// PROTOTYPE ONLY: the customer's own review for the product page, driven by the
// switcher's ?state= scenario instead of GET …/reviews/mine and POST …/reviews.
// Submitting is a local stub that waits briefly and returns the review as pending.
import { useEffect, useRef, useState } from 'react';
import { PROTOTYPE_MY_PRODUCT_REVIEW, PROTOTYPE_MY_REVIEW_REPLY } from './reviewsPrototypeData.js';

export const PRODUCT_FORM_STATES = [
  { value: 'guest', ar: 'زائر غير مسجّل', en: 'Signed out' },
  { value: 'ineligible', ar: 'مسجّل، لم يستلم المنتج', en: 'Signed in, not eligible' },
  { value: 'eligible', ar: 'مؤهّل، بلا تقييم', en: 'Eligible, no review yet' },
  { value: 'pending', ar: 'تقييمه بانتظار المراجعة', en: 'Own review pending' },
  { value: 'published', ar: 'تقييمه منشور مع ردّ', en: 'Own review published, with reply' },
  { value: 'hidden', ar: 'تقييمه مخفي مع السبب', en: 'Own review hidden, with reason' },
  { value: 'sending', ar: 'جارٍ الإرسال', en: 'Sending' },
  { value: 'sent', ar: 'أُرسل وينتظر المراجعة', en: 'Sent, now pending' },
  { value: 'error', ar: 'خطأ في الإرسال', en: 'Send error' },
];

const EMPTY_DRAFT = { rating: 0, text: '' };
const SAMPLE_DRAFT = { rating: 4, text: 'النقش رائع والتغليف ممتاز.' };

function initialState(scenario, reason) {
  const mine = { ...PROTOTYPE_MY_PRODUCT_REVIEW, hidden_reason: null };
  switch (scenario) {
    case 'guest':
      return { signedIn: false, eligible: false, mine: null, phase: 'idle', draft: EMPTY_DRAFT };
    case 'ineligible':
      return { signedIn: true, eligible: false, mine: null, phase: 'idle', draft: EMPTY_DRAFT };
    case 'pending':
      return { signedIn: true, eligible: true, mine: { ...mine, status: 'pending' }, phase: 'idle', draft: EMPTY_DRAFT };
    case 'published':
      return { signedIn: true, eligible: true, mine: { ...mine, status: 'published', reply: PROTOTYPE_MY_REVIEW_REPLY }, phase: 'idle', draft: EMPTY_DRAFT };
    case 'hidden':
      return { signedIn: true, eligible: true, mine: { ...mine, status: 'hidden', hidden_reason: reason }, phase: 'idle', draft: EMPTY_DRAFT };
    case 'sending':
      return { signedIn: true, eligible: true, mine: null, phase: 'sending', draft: SAMPLE_DRAFT };
    case 'sent':
      return { signedIn: true, eligible: true, mine: { ...mine, status: 'pending' }, phase: 'sent', draft: EMPTY_DRAFT };
    case 'error':
      return { signedIn: true, eligible: true, mine: null, phase: 'error', draft: SAMPLE_DRAFT };
    default:
      return { signedIn: true, eligible: true, mine: null, phase: 'editing', draft: EMPTY_DRAFT };
  }
}

// Mount with key={scenario + reason} so a new scenario starts from a clean state.
export function useOwnReviewPrototype(scenario, reason) {
  const [state, setState] = useState(() => initialState(scenario, reason));
  const [fieldError, setFieldError] = useState('');
  const timer = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const setDraft = (draft) => {
    if (draft.rating) setFieldError('');
    setState((current) => ({ ...current, draft }));
  };

  const startEdit = () => {
    setFieldError('');
    setState((current) => ({
      ...current,
      phase: 'editing',
      draft: current.mine ? { rating: current.mine.rating, text: current.mine.text } : EMPTY_DRAFT,
    }));
  };

  const cancelEdit = () => setState((current) => ({ ...current, phase: current.mine ? 'idle' : 'editing', draft: EMPTY_DRAFT }));

  const submit = () => {
    if (!state.draft.rating) {
      setFieldError('rating');
      return;
    }
    setFieldError('');
    setState((current) => ({ ...current, phase: 'sending' }));
    timer.current = window.setTimeout(() => {
      setState((current) => ({
        ...current,
        phase: 'sent',
        mine: {
          rating: current.draft.rating,
          text: current.draft.text.trim(),
          status: 'pending',
          hidden_reason: null,
          submitted_at: new Date().toISOString(),
          reply: null,
        },
        draft: EMPTY_DRAFT,
      }));
    }, 1400);
  };

  return { ...state, fieldError, setDraft, startEdit, cancelEdit, submit };
}
