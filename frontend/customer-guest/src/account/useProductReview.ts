import { useState, type SyntheticEvent } from 'react';
import { useLocation } from 'react-router';
import { ApiError, shop, type MyReview } from '../lib/api';
import { useLang } from '../lib/lang';
import { mine, reload, useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { forgetDraft, keepDraft, keptDraft } from './draft';
import type { FieldProps } from './fields';
import { reviewFacts } from './reviewFacts';
import type { ProductReview } from './reviews';
import { useFocusNext } from './useFocusNext';
import { useStarChoice } from './useStarChoice';
import { PRODUCT_REVIEW as WORDS } from './words/rate';

type Draft = { stars: number; text: string };
const nameOf = (product: number) => `review.${product}`;

/** A customer's own review of one product: whether they may write it, what became of it, and changing it. `/products/8#your-review` opens it. */
export function useProductReview(product: number, onSent?: () => void) {
  const { lang } = useLang();
  const { state: session, user, refresh } = useSession();
  const { hash } = useLocation(), asked = hash === '#your-review';
  const own = useLoad(user && mine(`review:${product}`), () => shop.myReview(product), 0);
  const [open, setOpen] = useState(() => asked || keptDraft(nameOf(product)) !== null);
  const [sent, setSent] = useState<MyReview | null>(null);
  const [justSent, setJustSent] = useState(false);
  const [refused, setRefused] = useState(false);
  const { place, focus } = useFocusNext<'change' | 'review' | 'first'>();
  // Another customer signs in on this page: nothing of the one before stays on it.
  const who = user?.id ?? null, [of, setOf] = useState(who);
  if (of !== who) { setOf(who); setSent(null); setJustSent(false); setRefused(false); setOpen(asked || keptDraft(nameOf(product)) !== null); }
  const review = user ? sent ?? own.data?.review ?? null : null, rules = own.data?.rules;
  const eligible = own.data?.eligible === true && !refused;
  const state = session === 'asking' || (user && !own.data && !own.failed) ? 'loading' as const : !user ? 'guest' as const : !own.data ? 'failed' as const
    : review && !(open && eligible) ? 'given' as const : !eligible ? 'notReceived' as const : open ? 'writing' as const : 'none' as const;
  return {
    /**
     * `none`: they received it and wrote nothing yet. `writing`: `form` is for `useProductReviewForm`. `given`: `review`
     * is theirs. `notReceived`: only somebody who received the product can review it. `guest`: signing in comes back here.
     */
    state, retry: own.retry,
    /** The address asked for it, or a review was begun: bring it into sight. */
    asked,
    /** For the link to `/login`. */
    from: { from: `/products/${product}#your-review` },
    review: review && rules ? reviewFacts(review as Omit<ProductReview, 'product'>, rules, 'product', lang) : null,
    /** It has just been sent: for a status. */
    justSent,
    /** The refs of the control that starts writing or changing (it gets the focus back), and of what is shown after sending (`tabIndex={-1}`). */
    changeControl: place('change'), sentPlace: place('review'),
    write: () => { setJustSent(false); setOpen(true); focus('first'); },
    form: state === 'writing' && rules ? {
      product, start: { stars: review?.rating ?? 0, text: review?.text ?? '' }, changing: review !== null, most: rules.product_text_max, first: place('first'),
      close: () => { setOpen(false); focus('change'); },
      refused: (status: 401 | 403) => { if (status === 403) setRefused(true); else void refresh(); },
      sent: (now: MyReview) => { setSent(now); setJustSent(true); setOpen(false); focus('review'); const [one, all] = [mine(`review:${product}`), mine('reviews')]; if (one) void reload(one); if (all) void reload(all); onSent?.(); },
    } : null,
  };
}

/** Writing it, in a component of its own. What was typed stays until it is sent or cancelled. */
export function useProductReviewForm({ product, start, changing, most, first, close, refused, sent }: NonNullable<ReturnType<typeof useProductReview>['form']>) {
  const { t } = useLang();
  const name = nameOf(product);
  const [draft, setDraft] = useState(() => keptDraft<Draft>(name) ?? start);
  const [step, setStep] = useState<'ready' | 'busy' | 'failed'>('ready');
  const [problem, setProblem] = useState<keyof typeof WORDS | null>(null);
  const [unrated, setUnrated] = useState(false);
  const change = (part: Partial<Draft>) => { const next = { ...draft, ...part }; keepDraft(name, next); setDraft(next); if (next.stars) setUnrated(false); };
  const choice = useStarChoice({ value: draft.stars, name: 'rating', onChange: (stars) => change({ stars }) }), { group } = choice;
  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (step === 'busy') return;
    if (!draft.stars) { setUnrated(true); group.current?.querySelector('input')?.focus(); return; }
    setStep('busy'); setProblem(null);
    try {
      const review = await shop.sendReview(product, draft.stars, draft.text.trim());
      forgetDraft(name);
      sent(review);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setStep('failed');
      if (status === 401 || status === 403) { refused(status); return; }
      if (status === 0 || status >= 500) console.error('useProductReviewForm.send: the review was not sent', { product, status });
      setProblem(status === 404 ? 'gone' : status === 422 ? 'fields' : status === 429 ? 'tooMany' : 'failed');
    }
  };
  const field: FieldProps & { most: number } = {
    name: 'text', label: t(...WORDS.text), optional: true, placeholder: t(...WORDS.textExample), value: draft.text, most,
    onChange: (event) => change({ text: event.target.value }), autoComplete: 'off', required: false, readOnly: step === 'busy',
  };
  return {
    /** For the <form>, with `noValidate`. */
    send, busy: step === 'busy', sendLabel: t(...WORDS[step === 'busy' ? 'sending' : step === 'failed' ? 'retry' : changing ? 'sendChange' : 'send']), changing,
    /** The stars. `firstControl` is the ref of the chosen one, or of the first: it has the focus when the form opens by a press. */
    choice, firstControl: (stars: number) => (stars === (draft.stars || 1) ? first : undefined),
    /** For an alert at the stars: none is chosen. */
    unrated: unrated ? t(...WORDS.unrated) : null, field,
    /** For an alert. */
    problem: problem && t(...WORDS[problem]),
    /** Throws away what was typed. */
    cancel: () => { if (step === 'busy') return; forgetDraft(name); close(); },
  };
}
