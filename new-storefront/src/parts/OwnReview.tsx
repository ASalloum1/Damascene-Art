import { CheckCircle2, Clock3, EyeOff, PenLine, Star } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError, shop, type MyReview, type ReviewRules } from '../lib/api';
import { counted, STARS } from '../lib/count';
import { useLang } from '../lib/lang';
import { mine as ofMine, reload, useLoad } from '../lib/load';
import { useSession } from '../lib/session';
import { Stars, StoreReply } from './Stars';

type Draft = { rating: number; text: string };
/** What was typed and not sent yet, by customer and product, so signing in again or another page does not lose it. */
const drafts = new Map<string, Draft>();

const WORDS = { 1: ['ضعيف', 'Poor'], 2: ['مقبول', 'Fair'], 3: ['جيد', 'Good'], 4: ['جيد جداً', 'Very good'], 5: ['ممتاز', 'Excellent'] } as Record<number, [string, string]>;
const REASONS: Record<string, [string, string]> = {
  abuse: ['إساءة', 'Abusive language'], personal_data: ['بيانات شخصية', 'Personal data'], off_topic: ['خارج الموضوع', 'Off-topic'],
  spam: ['إعلان أو رسائل مزعجة', 'Ads or spam'], fake: ['تقييم مزيف', 'Fake review'],
};

/** A customer's own review of one product: who may write it, the form, and what became of it. The rules and the words are the current shop's (ADR 0031). */
export function OwnReview({ product, onSent }: { product: number; onSent: () => void }) {
  const { t } = useLang();
  const { state, user, refresh } = useSession();
  const asked = useLocation().hash === '#your-review'; // signing in from here comes back here
  const [open, setOpen] = useState<'write' | 'edit' | null>(asked ? 'write' : null);
  const [sent, setSent] = useState<MyReview | null>(null);
  const [refused, setRefused] = useState(false);
  const own = useLoad(user && ofMine(`review:${product}`), () => shop.myReview(product), 0);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => { if (asked) area.current?.scrollIntoView({ block: 'center', behavior: 'instant' }); }, [asked]);

  const mine = user ? (sent ?? own.data?.review ?? null) : null;
  const show = (now: 'write' | 'edit' | null) => {
    setOpen(now);
    const find = (what: string) => area.current?.querySelector<HTMLElement>(what);
    requestAnimationFrame(() => (find('input:checked') ?? find('input, a, button') ?? find('.sheet'))?.focus());
  };

  if (!open && !mine) return <div className="own" id="your-review" ref={area}><button className="outline" onClick={() => show('write')}><PenLine aria-hidden /> {t('اكتب رأيك', 'Write your review')}</button></div>;
  return (
    <div className="own" id="your-review" ref={area}>
      <div className="sheet" role="group" aria-labelledby="own-title" tabIndex={-1}>
        <h3 id="own-title">{mine ? t('تقييمك', 'Your review') : t('اكتب رأيك', 'Write your review')}</h3>
        {state === 'asking' || (user && !own.data && !own.failed) ? <p role="status">{t('لحظة…', 'One moment…')}</p>
          : !user ? <><p>{t('سجّل دخولك لتقيّم هذا المنتج إن كنت استلمته.', 'Sign in to review this product if you have received it.')}</p><Link className="solid" to="/login" state={{ from: `/products/${product}#your-review` }}>{t('تسجيل الدخول', 'Sign in')}</Link></>
            : !own.data ? <p role="alert">{t('تعذّر تحميل تقييمك.', 'Could not load your review.')} <button className="link" onClick={own.retry}>{t('إعادة المحاولة', 'Try again')}</button></p>
              : mine && open !== 'edit' ? <Mine review={mine} rules={own.data.rules} fresh={mine === sent} onEdit={() => show('edit')} />
                : !own.data.eligible || refused ? <p>{t('يمكنك تقييم هذا المنتج بعد استلام طلب يحتويه.', 'You can review this product once you receive an order that includes it.')}</p>
                  : <Form key={user.id} product={product} kept={`${user.id}:${product}`} mine={mine} rules={own.data.rules} onClose={() => show(null)}
                      onRefused={(status) => { if (status === 403) setRefused(true); else void refresh(); }}
                      onSent={(review) => { setSent(review); show(null); reload(ofMine(`review:${product}`)!); onSent(); }} />}
      </div>
    </div>
  );
}

function Mine({ review, rules, fresh, onEdit }: { review: MyReview; rules: ReviewRules; fresh: boolean; onEdit: () => void }) {
  const { t } = useLang();
  const reason = REASONS[review.hidden_reason ?? ''] ?? ['مخالفة سياسة التقييمات', 'A breach of the review policy'];
  const [Icon, status, note] = {
    published: [CheckCircle2, t('منشور', 'Published'), t('تقييمك منشور ويراه الزوار. تعديله يعيده إلى المراجعة.', 'Your review is published and visible to visitors. Editing it sends it back for review.')] as const,
    pending: [Clock3, t('بانتظار المراجعة', 'Waiting for review'), t(`نراجع تقييمك خلال ${rules.decision_hours} ساعة، وإن لم نبتّ فيه خلال ${rules.auto_publish_days} أيام يُنشر تلقائياً. تعديله يعيده إلى المراجعة من جديد.`, `We check your review within ${rules.decision_hours} hours. If we have not decided within ${rules.auto_publish_days} days, it is published automatically. Editing it sends it back for review.`)] as const,
    hidden: [EyeOff, t('مخفي', 'Hidden'), t(`أخفينا تقييمك لهذا السبب: «${reason[0]}». لم نغيّر شيئاً من نصك، ويمكنك تعديله وإرساله من جديد.`, `We hid your review for this reason: “${reason[1]}”. We did not change your text. You can edit it and send it again.`)] as const,
  }[review.status];
  return (
    <>
      {fresh && <p role="status"><strong>{t('شكراً لك! وصلنا تقييمك وننشره بعد المراجعة.', 'Thank you! We received your review and will publish it after a check.')}</strong></p>}
      <p className="own-state"><Stars value={review.rating} /> <span><Icon aria-hidden /> {status}</span></p>
      {review.text && <p className="own-text" dir="auto">{review.text}</p>}
      <p className="own-note">{note}</p>
      <StoreReply reply={review.reply} />
      <button className="quiet" onClick={onEdit}><PenLine aria-hidden /> {t('تعديل تقييمك', 'Edit your review')}</button>
    </>
  );
}

type FormProps = { product: number; kept: string; mine: MyReview | null; rules: ReviewRules; onClose: () => void; onRefused: (status: 401 | 403) => void; onSent: (review: MyReview) => void };

function Form({ product, kept, mine, rules, onClose, onRefused, onSent }: FormProps) {
  const { t, lang, dir } = useLang();
  const [draft, setDraft] = useState<Draft>(() => drafts.get(kept) ?? { rating: mine?.rating ?? 0, text: mine?.text ?? '' });
  const [step, setStep] = useState<'ready' | 'busy' | 'failed'>('ready');
  const [error, setError] = useState<string | null>(null);
  const [unrated, setUnrated] = useState(false);
  const stars = useRef<HTMLFieldSetElement>(null);
  const change = (part: Partial<Draft>) => { const next = { ...draft, ...part }; drafts.set(kept, next); setDraft(next); if (next.rating) setUnrated(false); };
  // In Arabic the stars run from the right, so the left arrow gives one more.
  const arrows = (event: KeyboardEvent) => {
    const by = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : event.key === 'ArrowRight' ? (dir === 'rtl' ? -1 : 1) : event.key === 'ArrowLeft' ? (dir === 'rtl' ? 1 : -1) : 0;
    if (!by) return;
    event.preventDefault();
    const rating = Math.min(5, Math.max(1, draft.rating + by));
    change({ rating });
    stars.current?.querySelector<HTMLInputElement>(`input[value='${rating}']`)?.focus();
  };
  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!draft.rating) { setUnrated(true); stars.current?.querySelector('input')?.focus(); return; }
    setStep('busy'); setError(null);
    try {
      const review = await shop.sendReview(product, draft.rating, draft.text.trim());
      drafts.delete(kept);
      onSent(review);
    } catch (problem) {
      const status = problem instanceof ApiError ? problem.status : 0;
      setStep('failed');
      if (status === 401 || status === 403) { onRefused(status); return; }
      if (status === 0 || status >= 500) console.error('OwnReview.send: the review was not sent', { product, status });
      setError(status === 404 ? t('هذا المنتج لم يعد متاحاً للتقييم.', 'This product can no longer be reviewed.')
        : status === 422 ? t('تحقّق من التقييم والنص ثم أعد المحاولة.', 'Check the rating and the text, then try again.')
          : status === 429 ? t('محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.', 'Too many attempts. Wait a moment, then try again.')
            : t('تعذّر إرسال تقييمك. تحقّق من اتصالك ثم أعد المحاولة. ما كتبته باقٍ هنا.', 'Your review was not sent. Check your connection and try again. What you wrote is still here.'));
    }
  };
  return (
    <form onSubmit={send} noValidate>
      <fieldset ref={stars} className="pick" onKeyDown={arrows} aria-describedby={unrated ? 'unrated' : undefined}>
        <legend>{t('تقييمك بالنجوم', 'Your rating')}</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} data-on={n <= draft.rating || undefined}>
            <input className="sr" type="radio" name="rating" value={n} checked={draft.rating === n} onChange={() => change({ rating: n })} />
            <Star aria-hidden /><span className="sr">{counted(n, lang, STARS, ['star', 'stars'])}، {t(...WORDS[n])}</span>
          </label>
        ))}
        <span aria-hidden="true">{draft.rating ? t(...WORDS[draft.rating]) : ''}</span>
      </fieldset>
      {unrated && <p id="unrated" role="alert"><strong>{t('اختر عدد النجوم قبل الإرسال.', 'Choose a star rating before sending.')}</strong></p>}
      <label className="own-words">{t('رأيك في المنتج (اختياري)', 'Your thoughts on the product (optional)')}
        <textarea dir={draft.text ? 'auto' : undefined} rows={4} maxLength={rules.product_text_max} value={draft.text} placeholder={t('كيف وصلك المنتج؟ ما الذي أعجبك فيه أو لم يعجبك؟', 'How did the product arrive? What did you like or not like about it?')} onChange={(event) => change({ text: event.target.value })} />
        <small><bdi dir="ltr">{draft.text.length} / {rules.product_text_max}</bdi></small>
      </label>
      {error && <p role="alert"><strong>{error}</strong></p>}
      <div className="own-send">
        <button className="solid" disabled={step === 'busy'}>{step === 'busy' ? t('جارٍ الإرسال…', 'Sending…') : step === 'failed' ? t('إعادة المحاولة', 'Try again') : mine ? t('إرسال التعديل', 'Send changes') : t('إرسال التقييم', 'Send review')}</button>
        <button type="button" className="quiet" disabled={step === 'busy'} onClick={() => { drafts.delete(kept); onClose(); }}>{t('إلغاء', 'Cancel')}</button>
      </div>
    </form>
  );
}
