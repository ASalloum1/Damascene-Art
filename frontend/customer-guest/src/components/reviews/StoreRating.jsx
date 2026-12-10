// Element D of #96: the quick store rating after delivery. Variants place the card
// differently (?variant=A home band, B top of «طلباتي», C floating prompt); every
// variant also keeps a rating action on each delivered, unrated order in «طلباتي».
//
// PROTOTYPE: orders are the real customer orders; the pending order, the rating
// and its status come from storeFeedbackPrototypeStore.js (?state= drives the
// scenario). The "Not now" dismissal is real: per order, in localStorage.
import { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, X, Sparkles, Star } from 'lucide-react';
import { customerFetch } from '../../api/customerAuth.js';
import { useApi } from '../../context/apiContext.js';
import { Button } from '../Button.jsx';
import { PrototypeBar } from '../prototype/PrototypeBar.jsx';
import { usePrototypeParam } from '../prototype/prototypeUrl.js';
import { StarPicker, Stars, StatusPill } from './ReviewParts.jsx';
import { useReviewSurface } from './useReviewSurface.js';
import { RATING_WORDS, STORE_TEXT_MAX, fill, pick, starCountLabel } from './reviewCopy.js';
import {
  acknowledgeRating,
  closePrompt,
  dismissOrder,
  isDismissed,
  openPrompt,
  rateOrder,
  resetDismissals,
  resetOnScenarioChange,
  sendStoreFeedback,
  useStoreFeedbackState,
} from './storeFeedbackPrototypeStore.js';
import styles from './StoreRating.module.css';

const VARIANTS = [
  { key: 'A', name: 'بطاقة في الصفحة الرئيسية', nameEn: 'Card on the home page' },
  { key: 'B', name: 'بطاقة أعلى «طلباتي»', nameEn: 'Card atop My orders' },
  { key: 'C', name: 'تنبيه عائم', nameEn: 'Floating prompt' },
];

const STATES = [
  { value: 'ask', ar: 'بانتظار التقييم', en: 'Asking' },
  { value: 'sending', ar: 'جارٍ الإرسال', en: 'Sending' },
  { value: 'thanks', ar: 'شكراً (أُرسل)', en: 'Thank you (sent)' },
  { value: 'error', ar: 'خطأ في الإرسال', en: 'Send error' },
  { value: 'dismissed', ar: 'أُغلقت بـ«ليس الآن»', en: 'Dismissed with Not now' },
  { value: 'rated', ar: 'مُقيَّم سابقاً', en: 'Already rated' },
];

const NOTES = {
  A: { ar: 'البطاقة تحت واجهة الصفحة الرئيسية. في «طلباتي» زر «قيّم تجربتك» يفتح التقييم داخل الطلب.', en: 'The card sits under the home hero. In My orders, “Rate your experience” opens the rating inside the order row.' },
  B: { ar: 'البطاقة أعلى «طلباتي»، وكل طلب مُسلَّم غير مُقيَّم يحمل نجوماً تُنقر مباشرة.', en: 'The card heads My orders, and each delivered, unrated order carries stars you tap directly.' },
  C: { ar: 'تنبيه صغير عائم في زاوية الصفحة بعد الدخول (هنا في الرئيسية و«طلباتي»)، وزر في كل طلب يفتحه.', en: 'A small floating prompt in the page corner after sign-in (shown here on Home and My orders); a button on each order opens it.' },
};

const COPY = {
  question: { ar: 'وصلك طلبك {order}. كيف كانت تجربتك مع فن دمشقي؟', en: 'Your order {order} has arrived. How was your experience with Damascene Art?' },
  questionShort: { ar: 'كيف كان تعاملك مع فن دمشقي في طلب {order}؟', en: 'How was dealing with Damascene Art on order {order}?' },
  hint: { ar: 'نقرة على النجوم تكفي، والتعليق اختياري.', en: 'A tap on the stars is enough; a note is optional.' },
  // The store rating is about the service, not the pieces; this line says so where
  // the question is short (floating prompt, order rows).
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
  retry: { ar: 'إعادة المحاولة', en: 'Try again' },
  rateAction: { ar: 'قيّم تعاملك مع المتجر', en: 'Rate the store' },
  rateInline: { ar: 'قيّم تجربتك مع المتجر:', en: 'Rate your experience with the store:' },
  ratedLabel: { ar: 'تقييمك للمتجر', en: 'Your store rating' },
  rateLabel: { ar: 'تقييم المتجر لهذا الطلب', en: 'Store rating for this order' },
};

function initialPhase(scenario) {
  if (scenario === 'sending') return { phase: 'sending', rating: 5, text: 'تغليف أنيق وتوصيل في موعده.' };
  if (scenario === 'error') return { phase: 'error', rating: 4, text: 'تغليف أنيق.' };
  return { phase: 'idle', rating: 0, text: '' };
}

function newestDelivered(orders) {
  return orders
    .filter((order) => order.status === 'completed')
    .toSorted((a, b) => new Date(b.placed_at ?? b.created_at ?? 0) - new Date(a.placed_at ?? a.created_at ?? 0));
}

// The order the card asks about: GET /store-feedback/pending in production.
function usePromptOrder(orders, scenario) {
  const state = useStoreFeedbackState();
  const delivered = newestDelivered(orders);
  const newest = delivered[0] ?? null;

  useEffect(() => {
    if (!newest || state.rated[newest.id]) return;
    if (scenario === 'rated') rateOrder(newest.id, { rating: 4, text: '', status: 'published' }, true);
    if (scenario === 'thanks') rateOrder(newest.id, { rating: 5, text: '', status: 'pending' }, false);
  }, [newest, scenario, state.rated]);

  if (state.promptOrderId) {
    const chosen = delivered.find((order) => order.id === state.promptOrderId);
    if (chosen) return { order: chosen, rated: state.rated[chosen.id] ?? null, forced: true };
  }
  if (!newest || scenario === 'dismissed') return { order: null };
  const rated = state.rated[newest.id];
  if (rated?.acknowledged || isDismissed(newest.id)) return { order: null };
  return { order: newest, rated: rated ?? null, forced: false };
}

function useCustomerOrders(enabled) {
  const { baseUrl, buildRequestInit } = useApi();
  const [orders, setOrders] = useState([]);
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    customerFetch(`${baseUrl}/api/customers/orders`, buildRequestInit({ method: 'GET', signal: controller.signal }))
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setOrders(Array.isArray(data?.data?.orders) ? data.data.orders : []))
      .catch((err) => {
        if (err.name !== 'AbortError') console.error('useCustomerOrders: orders request failed', err);
      });
    return () => controller.abort();
  }, [baseUrl, buildRequestInit, enabled]);
  return enabled ? orders : [];
}

/* ── The quick rating itself, shared by every placement ── */
function QuickRating({ order, rated, english, layout, scenario, onDismiss, initialRating = 0 }) {
  const start = initialPhase(scenario);
  const [phase, setPhase] = useState(start.phase);
  const [rating, setRating] = useState(initialRating || start.rating);
  const [text, setText] = useState(start.text);
  const baseId = useId();
  const mounted = useRef(true);
  useEffect(() => () => {
    mounted.current = false;
  }, []);

  const orderNumber = <bdi>{order.order_number}</bdi>;

  if (rated || phase === 'thanks') {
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
    if (!rating) return;
    setPhase('sending');
    const review = await sendStoreFeedback(order.id, { rating, text: text.trim() });
    if (!mounted.current) return;
    rateOrder(order.id, review);
  }

  const question = layout === 'band'
    ? fill(pick(english, COPY.question), { order: '\u0000' })
    : fill(pick(english, COPY.questionShort), { order: '\u0000' });
  const [before, after] = question.split('\u0000');

  return (
    <form className={styles.quick} data-layout={layout} onSubmit={submit} aria-labelledby={`${baseId}-q`}>
      <div className={styles.quickHead}>
        <p id={`${baseId}-q`} className={styles.question}>{before}{orderNumber}{after}</p>
        {layout === 'band' ? (
          <p className={styles.hint}>{pick(english, COPY.hint)}</p>
        ) : (
          <>
            <p className={styles.hint}>{pick(english, COPY.scope)}</p>
            <p className={styles.hint}>{pick(english, COPY.scopeProducts)}</p>
          </>
        )}
      </div>
      <StarPicker
        value={rating}
        onChange={setRating}
        english={english}
        disabled={sending}
        size={layout === 'toast' ? 26 : 30}
        labelId={`${baseId}-q`}
      />
      {chosen ? (
        <div className={styles.reveal}>
          <label htmlFor={`${baseId}-note`} className={styles.noteLabel}>{pick(english, COPY.noteLabel)}</label>
          <input
            id={`${baseId}-note`}
            className={styles.note}
            dir="auto"
            type="text"
            maxLength={STORE_TEXT_MAX}
            value={text}
            placeholder={pick(english, COPY.notePlaceholder)}
            onChange={(event) => setText(event.target.value)}
            disabled={sending}
          />
        </div>
      ) : null}
      {phase === 'error' ? <p className={styles.error} role="alert">{pick(english, COPY.error)}</p> : null}
      <div className={styles.actions}>
        {chosen ? (
          <Button type="submit" variant="primary" size="sm" loading={sending}>
            {sending ? pick(english, COPY.sending) : phase === 'error' ? pick(english, COPY.retry) : pick(english, COPY.send)}
          </Button>
        ) : null}
        {onDismiss ? (
          <button type="button" className={styles.textButton} onClick={onDismiss} disabled={sending}>
            {pick(english, COPY.notNow)}
          </button>
        ) : null}
      </div>
    </form>
  );
}

/* ── Placements ── */

function HomeBand({ prompt, english, scenario, surfaceProps }) {
  return (
    <section {...surfaceProps} className={`${surfaceProps.className} ${styles.bandWrap}`} aria-label={pick(english, COPY.rateLabel)} data-proto-anchor="store-rating">
      <div className={styles.band}>
        <span className={styles.bandMark} aria-hidden="true"><Sparkles size={22} strokeWidth={1.6} /></span>
        <QuickRating
          key={`${prompt.order.id}:${scenario}`}
          order={prompt.order}
          rated={prompt.rated}
          english={english}
          layout="band"
          scenario={scenario}
          onDismiss={() => dismissOrder(prompt.order.id)}
        />
      </div>
    </section>
  );
}

function OrdersTopCard({ prompt, english, scenario }) {
  return (
    <div className={styles.topCard}>
      <QuickRating
        key={`${prompt.order.id}:${scenario}`}
        order={prompt.order}
        rated={prompt.rated}
        english={english}
        layout="band"
        scenario={scenario}
        onDismiss={() => dismissOrder(prompt.order.id)}
      />
    </div>
  );
}

function FloatingPrompt({ prompt, english, scenario, surfaceProps }) {
  const dismiss = () => {
    if (prompt.forced) closePrompt();
    else dismissOrder(prompt.order.id);
  };
  return (
    <aside {...surfaceProps} className={`${surfaceProps.className} ${styles.toast}`} aria-label={pick(english, COPY.rateLabel)} data-clears-prototype-bar>
      <button type="button" className={styles.toastClose} onClick={dismiss} aria-label={pick(english, COPY.notNow)}>
        <X size={16} />
      </button>
      <QuickRating
        key={`${prompt.order.id}:${scenario}`}
        order={prompt.order}
        rated={prompt.rated}
        english={english}
        layout="toast"
        scenario={scenario}
        onDismiss={dismiss}
      />
    </aside>
  );
}

function Bar() {
  return (
    <PrototypeBar
      element="D"
      variants={VARIANTS}
      controls={[{ param: 'state', label: 'الحالة', labelEn: 'State', fallback: 'ask', options: STATES }]}
      notes={NOTES}
      links={[
        { path: '/', ar: 'الرئيسية', en: 'Home' },
        { path: '/orders', ar: 'طلباتي', en: 'My orders' },
      ]}
      actions={[{ ar: 'إعادة إظهار البطاقة', en: 'Show the card again', onClick: resetDismissals }]}
      carryParams={['state']}
    />
  );
}

/* Home page slot: variant A's band, variant C's floating prompt. */
export function StoreFeedbackHomeSlot() {
  const { session } = useApi();
  const signedIn = Boolean(session.user);
  const variant = usePrototypeParam('variant', 'A');
  const scenario = usePrototypeParam('state', 'ask');
  const { english, surfaceProps } = useReviewSurface();
  const orders = useCustomerOrders(signedIn);
  useEffect(() => resetOnScenarioChange(`${variant}:${scenario}`), [variant, scenario]);
  const prompt = usePromptOrder(orders, scenario);
  return (
    <>
      {prompt.order && variant === 'A' ? <HomeBand prompt={prompt} english={english} scenario={scenario} surfaceProps={surfaceProps} /> : null}
      {prompt.order && variant === 'C' ? <FloatingPrompt prompt={prompt} english={english} scenario={scenario} surfaceProps={surfaceProps} /> : null}
      <Bar />
    </>
  );
}

/* «طلباتي» slot above the list: variant B's card, variant C's floating prompt. */
export function StoreFeedbackOrdersSlot({ orders }) {
  const variant = usePrototypeParam('variant', 'A');
  const scenario = usePrototypeParam('state', 'ask');
  const { english, surfaceProps } = useReviewSurface();
  useEffect(() => resetOnScenarioChange(`${variant}:${scenario}`), [variant, scenario]);
  const prompt = usePromptOrder(orders, scenario);
  return (
    <>
      {prompt.order && variant === 'B' && !prompt.forced ? (
        <div {...surfaceProps} className={`${surfaceProps.className} ${styles.topWrap}`}>
          <OrdersTopCard prompt={prompt} english={english} scenario={scenario} />
        </div>
      ) : null}
      {prompt.order && variant === 'C' ? <FloatingPrompt prompt={prompt} english={english} scenario={scenario} surfaceProps={surfaceProps} /> : null}
      <Bar />
    </>
  );
}

/* Per order in «طلباتي»: the rating stays reachable on every delivered order. */
export function StoreFeedbackRowSlot({ order }) {
  const variant = usePrototypeParam('variant', 'A');
  const { english, surfaceProps } = useReviewSurface();
  const state = useStoreFeedbackState();
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState(0);
  if (order.status !== 'completed') return null;
  const rated = state.rated[order.id];

  let body;
  if (rated?.acknowledged || (rated && !open)) {
    body = (
      <div className={styles.rowRated}>
        <span className={styles.rowLabel}>{pick(english, COPY.ratedLabel)}</span>
        <Stars rating={rated.rating} size={14} english={english} />
        <StatusPill status={rated.status} english={english} />
      </div>
    );
  } else if (open) {
    body = (
      <QuickRating
        order={order}
        rated={rated}
        english={english}
        layout="inline"
        scenario="ask"
        initialRating={preset}
        onDismiss={() => setOpen(false)}
      />
    );
  } else if (variant === 'B') {
    body = (
      <div className={styles.rowStars}>
        <span className={styles.rowLabel} id={`row-rate-${order.id}`}>{pick(english, COPY.rateInline)}</span>
        <span className={styles.rowStarButtons} role="group" aria-labelledby={`row-rate-${order.id}`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={styles.rowStar}
              aria-label={`${starCountLabel(english, n)}, ${pick(english, RATING_WORDS[n])}`}
              onClick={() => {
                setPreset(n);
                setOpen(true);
              }}
            >
              <Star size={20} strokeWidth={1.5} aria-hidden="true" />
            </button>
          ))}
        </span>
      </div>
    );
  } else {
    body = (
      <button
        type="button"
        className={styles.rowAction}
        onClick={() => (variant === 'C' ? openPrompt(order.id) : setOpen(true))}
      >
        <Star size={15} strokeWidth={1.8} aria-hidden="true" />
        {pick(english, COPY.rateAction)}
      </button>
    );
  }

  return (
    // The order row belongs to the light-only host list, so the slot keeps its
    // language and direction but not the dark remap.
    <div className={`${surfaceProps.className} ${styles.rowSlot}`} lang={surfaceProps.lang} dir={surfaceProps.dir}>
      {body}
    </div>
  );
}

