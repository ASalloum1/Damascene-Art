// The quick store rating after delivery (#96, element D, owner-approved variant C):
// a small floating prompt in the page corner, mounted once in the app shell, and a
// rating action on each received order in «طلباتي» that opens the same prompt. The email
// after a delivery opens it too (#382, useStoreRatingLink.js).
// It rates the store's service, not the products (owner's wording).
import { useEffect, useId, useState } from 'react';
import { CheckCircle2, Star, X } from 'lucide-react';
import { useApi } from '../../context/apiContext.js';
import { StoreName } from '../../../../shared/StoreBrand.jsx';
import { Button } from '../Button.jsx';
import { Sentence, StarPicker, Stars, StatusPill } from './ReviewParts.jsx';
import { useReviewSurface } from './useReviewSurface.js';
import { COPY as REVIEW_COPY, pick } from './reviewCopy.js';
import {
  acknowledgeRating,
  closePrompt,
  dismissOrder,
  openPrompt,
  promptOrder,
  sendStoreFeedback,
  syncCustomer,
  useStoreFeedbackState,
} from './storeFeedbackStore.js';
import styles from './StoreRating.module.css';

// A delivered order and a returned one both count as received (ADR 0031).
const RECEIVED_STATUSES = new Set(['completed', 'returned']);

const COPY = {
  question: { ar: 'كيف كان تعاملك مع {store} في طلب {order}؟', en: 'How was dealing with {store} on order {order}?' },
  scope: { ar: 'تقييم لخدمتنا (التواصل والتغليف والتوصيل).', en: 'This rates our service (contact, packing, delivery).' },
  scopeProducts: { ar: 'المنتجات تُقيَّم من صفحاتها.', en: 'Products are reviewed on their own pages.' },
  noteLabel: { ar: 'كلمة سريعة (اختياري)', en: 'A quick note (optional)' },
  notePlaceholder: { ar: 'ما الذي أعجبك، أو ما الذي نحسّنه؟', en: 'What did you like, or what should we improve?' },
  send: { ar: 'إرسال', en: 'Send' },
  sending: { ar: 'جارٍ الإرسال…', en: 'Sending…' },
  notNow: { ar: 'ليس الآن', en: 'Not now' },
  thanks: { ar: 'شكراً لك! وصلنا تقييمك وننشره بعد المراجعة.', en: 'Thank you! We received your rating and will publish it after review.' },
  close: { ar: 'إغلاق', en: 'Close' },
  error: { ar: 'تعذّر إرسال تقييمك. حاول مرة أخرى.', en: 'Your rating was not sent. Please try again.' },
  notRateable: { ar: 'لا يمكن تقييم هذا الطلب، وربما قيّمته من قبل.', en: 'This order cannot be rated. You may have rated it already.' },
  retry: { ar: 'إعادة المحاولة', en: 'Try again' },
  rateAction: { ar: 'قيّم تعاملك مع المتجر', en: 'Rate the store' },
  ratedLabel: { ar: 'تقييمك للمتجر', en: 'Your store rating' },
  ratedOrder: { ar: 'تقييمك للمتجر في طلب {order}', en: 'Your store rating for order {order}' },
  notReceived: { ar: 'يمكنك تقييم المتجر بعد استلام الطلب. لم نسجّل استلام الطلب {order}.', en: 'You can rate the store once an order is received. Order {order} is not recorded as received.' },
  rateLabel: { ar: 'تقييم المتجر لهذا الطلب', en: 'Store rating for this order' },
};

function OrderSentence({ copy, order, english, id }) {
  const parts = { store: <StoreName />, order: <bdi dir="ltr">{order.order_number}</bdi> };
  return <p id={id} className={styles.question}><Sentence text={pick(english, copy)} parts={parts} /></p>;
}

/* ── An order the email asked about that has nothing to ask any more ── */
function NothingToRate({ order, english, onDismiss }) {
  const review = order.store_review;
  return (
    <div className={styles.quick}>
      <OrderSentence copy={review ? COPY.ratedOrder : COPY.notReceived} order={order} english={english} />
      {review ? (
        <div className={styles.rowRated}>
          <Stars rating={review.rating} size={20} english={english} />
          <StatusPill status={review.status} english={english} />
        </div>
      ) : null}
      <div className={styles.actions}>
        <button type="button" className={styles.textButton} onClick={onDismiss}>{pick(english, COPY.close)}</button>
      </div>
    </div>
  );
}

/* ── The quick rating inside the prompt ── */
// `textMax` comes with the pending order's rules; without them the server still checks the length.
function QuickRating({ order, rated, textMax, english, onDismiss }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState(null);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const baseId = useId();

  if (rated) {
    return (
      <div className={styles.thanks} role="status">
        <CheckCircle2 size={20} strokeWidth={1.8} aria-hidden="true" />
        <p>{pick(english, COPY.thanks)}</p>
        <button type="button" className={styles.textButton} onClick={() => acknowledgeRating(order.id)}>
          {pick(english, COPY.close)}
        </button>
      </div>
    );
  }

  const chosen = rating > 0;
  const sending = phase === 'sending';

  async function submit(event) {
    event.preventDefault();
    if (!rating || sending) return;
    setPhase('sending');
    try {
      const result = await sendStoreFeedback(baseUrl, buildRequestInit, order.id, { rating, text: text.trim() });
      if (result.ok) return; // The store now holds the rating, so the thank-you shows.
      if (result.status !== 422 && result.status !== 401) {
        console.error('QuickRating: store rating send failed', { orderId: order.id, status: result.status });
      }
      if (result.status === 422) setError(result.fieldErrors.includes('text') ? REVIEW_COPY.checkFields : COPY.notRateable);
      else setError(COPY.error);
    } catch (err) {
      console.error('QuickRating: store rating send failed', { orderId: order.id, error: err?.message });
      setError(COPY.error);
    }
    setPhase('error');
  }

  return (
    <form className={styles.quick} onSubmit={submit} aria-labelledby={`${baseId}-q`}>
      <div className={styles.quickHead}>
        <OrderSentence copy={COPY.question} order={order} english={english} id={`${baseId}-q`} />
        <p className={styles.hint}>{pick(english, COPY.scope)}</p>
        <p className={styles.hint}>{pick(english, COPY.scopeProducts)}</p>
      </div>
      <StarPicker value={rating} onChange={setRating} english={english} disabled={sending} size={26} labelId={`${baseId}-q`} />
      {chosen ? (
        <div className={styles.reveal}>
          <label htmlFor={`${baseId}-note`} className={styles.noteLabel}>{pick(english, COPY.noteLabel)}</label>
          <input
            id={`${baseId}-note`}
            className={styles.note}
            dir="auto"
            type="text"
            maxLength={textMax}
            value={text}
            placeholder={pick(english, COPY.notePlaceholder)}
            onChange={(event) => setText(event.target.value)}
            disabled={sending}
          />
        </div>
      ) : null}
      {phase === 'error' && error ? <p className={styles.error} role="alert">{pick(english, error)}</p> : null}
      <div className={styles.actions}>
        {chosen ? (
          <Button type="submit" variant="primary" size="sm" loading={sending}>
            {sending ? pick(english, COPY.sending) : phase === 'error' ? pick(english, COPY.retry) : pick(english, COPY.send)}
          </Button>
        ) : null}
        <button type="button" className={styles.textButton} onClick={onDismiss} disabled={sending}>
          {pick(english, COPY.notNow)}
        </button>
      </div>
    </form>
  );
}

/**
 * The floating prompt. The app shell mounts it once and hides it where an order
 * is in progress (cart, checkout, confirmation), on product pages, or while
 * another layer covers the page.
 * It shows only to a signed-in customer and takes no focus from the page.
 */
export function StoreFeedbackPrompt({ hidden = false }) {
  const { baseUrl, buildRequestInit, session } = useApi();
  const customerId = session.user?.id ?? null;
  const { english, surfaceProps } = useReviewSurface();
  const state = useStoreFeedbackState();

  useEffect(() => {
    syncCustomer(customerId, baseUrl, buildRequestInit);
  }, [baseUrl, buildRequestInit, customerId]);

  const current = customerId != null && state.owner === customerId ? promptOrder(state) : null;
  if (hidden || !current) return null;
  const { order, opened } = current;
  const rated = state.rated[order.id] ?? null;
  // The pending order comes without a status: the server only suggests one that can be rated.
  const nothingToRate = !rated && (order.store_review || (order.status && !RECEIVED_STATUSES.has(order.status)));
  // Closing a prompt opened from «طلباتي» stores nothing; «ليس الآن» on the one
  // that opened by itself keeps it closed for this order.
  const dismiss = () => (opened ? closePrompt() : dismissOrder(order.id));

  return (
    <aside {...surfaceProps} className={`${surfaceProps.className} ${styles.toast}`} aria-label={pick(english, COPY.rateLabel)}>
      <button type="button" className={styles.toastClose} onClick={dismiss} aria-label={pick(english, nothingToRate ? COPY.close : COPY.notNow)}>
        <X size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {nothingToRate ? (
        <NothingToRate order={order} english={english} onDismiss={dismiss} />
      ) : (
        <QuickRating
          key={order.id}
          order={order}
          rated={rated}
          textMax={state.pending.rules?.store_text_max}
          english={english}
          onDismiss={dismiss}
        />
      )}
    </aside>
  );
}

/* Per received order in «طلباتي»: its store rating, or the action that asks for one. */
export function StoreFeedbackRowSlot({ order }) {
  const { english, surfaceProps } = useReviewSurface();
  const state = useStoreFeedbackState();
  if (!RECEIVED_STATUSES.has(order.status)) return null;
  const rated = state.rated[order.id] ?? order.store_review ?? null;

  return (
    <div {...surfaceProps} className={`${surfaceProps.className} ${styles.rowSlot}`}>
      {rated ? (
        <div className={styles.rowRated}>
          <span className={styles.rowLabel}>{pick(english, COPY.ratedLabel)}</span>
          <Stars rating={rated.rating} size={14} english={english} />
          <StatusPill status={rated.status} english={english} />
        </div>
      ) : (
        <button type="button" className={styles.rowAction} onClick={() => openPrompt(order)}>
          <Star size={15} strokeWidth={1.8} aria-hidden="true" />
          {pick(english, COPY.rateAction)}
        </button>
      )}
    </div>
  );
}
