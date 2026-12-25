import { CircleCheck, X } from 'lucide-react';
import { Fragment, useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { ApiError, refusedField } from '../lib/answer';
import { useLang } from '../lib/lang';
import { Field } from '../parts/Field';
import { Stars } from '../parts/Stars';
import { ReviewState } from './ReviewState';
import { StarPick } from './StarPick';
import { closeThanks, putOff, sendRating, wasReceived, type RateableOrder, type Rating } from './storeRating';

type Props = { order: RateableOrder; opened: boolean; rated: (Rating & { seen?: boolean }) | null; most?: number; hidden: boolean };

/** A sentence with the store's name and the order's number in their places. */
function Sentence({ text, order }: { text: string; order: RateableOrder }) {
  const parts: Record<string, React.ReactNode> = { store: <bdi lang="en" translate="no">Damascene Art</bdi>, order: <bdi dir="ltr">{order.order_number}</bdi> };
  return text.split(/\{(\w+)\}/).map((piece, i) => <Fragment key={i}>{i % 2 ? parts[piece] : piece}</Fragment>);
}

/**
 * The quick rating after a delivery: a small window in the corner of the page, which stays usable beside it. It rates
 * the store's service, not the products (owner). One that opens by itself takes no focus from the page.
 */
export function RatingWindow({ order, opened, rated, most, hidden }: Props) {
  const { t } = useLang();
  const box = useRef<HTMLElement>(null);
  const review = rated ? null : order.store_review, nothing = Boolean(review) || (!rated && !wasReceived(order));
  // The orders page opened it: the keyboard goes on here, and back to the pressed button afterwards.
  useEffect(() => {
    const opener = document.activeElement;
    if (!opened || !opener?.matches('.rate-row button')) return;
    box.current?.focus();
    return () => { if (opener.isConnected && (document.activeElement === document.body || !document.activeElement)) (opener as HTMLElement).focus(); };
  }, [opened]);
  const close = () => (rated ? closeThanks(order.id) : putOff(order.id, opened));

  return (
    <aside ref={box} className="rate" tabIndex={-1} inert={hidden} data-hidden={hidden || undefined} aria-label={t('تقييم المتجر لهذا الطلب', 'Store rating for this order')}>
      <button type="button" className="icon rate-close" onClick={close} aria-label={nothing || rated ? t('إغلاق', 'Close') : t('ليس الآن', 'Not now')}><X aria-hidden /></button>
      {rated ? (
        <div className="rate-thanks" role="status"><CircleCheck aria-hidden /><p>{t('شكراً لك! وصلنا تقييمك وننشره بعد المراجعة.', 'Thank you! We received your rating and will publish it after review.')}</p></div>
      ) : nothing ? (
        <>
          <p className="rate-question"><Sentence order={order} text={review ? t('تقييمك للمتجر في طلب {order}', 'Your store rating for order {order}') : t('يمكنك تقييم المتجر بعد استلام الطلب. لم نسجّل استلام الطلب {order}.', 'You can rate the store once an order is received. Order {order} is not recorded as received.')} /></p>
          {review && <p className="own-state"><Stars value={review.rating} /> <ReviewState status={review.status} /></p>}
          <button type="button" className="quiet" onClick={close}>{t('إغلاق', 'Close')}</button>
        </>
      ) : <Form order={order} most={most} onLater={close} onSent={() => box.current?.querySelector<HTMLElement>('.rate-close')?.focus()} />}
    </aside>
  );
}

type Trouble = 'fields' | 'closed' | 'failed';

function Form({ order, most, onLater, onSent }: { order: RateableOrder; most?: number; onLater: () => void; onSent: () => void }) {
  const { t } = useLang();
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const question = useId();
  const send = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (!rating || busy) return;
    setBusy(true); setTrouble(null);
    try {
      await sendRating(order.id, rating, text.trim());
      onSent();
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      if (status !== 422 && status !== 401) console.error('RatingWindow.send: the store rating was not sent', { order: order.id, status });
      setTrouble(status !== 422 ? 'failed' : refusedField(error, ['text']) ? 'fields' : 'closed');
      setBusy(false);
    }
  };
  return (
    <form onSubmit={send} aria-labelledby={question}>
      <p className="rate-question" id={question}><Sentence order={order} text={t('كيف كان تعاملك مع {store} في طلب {order}؟', 'How was dealing with {store} on order {order}?')} /></p>
      <p className="rate-scope">{t('تقييم لخدمتنا (التواصل والتغليف والتوصيل).', 'This rates our service (contact, packing, delivery).')} {t('المنتجات تُقيَّم من صفحاتها.', 'Products are reviewed on their own pages.')}</p>
      <StarPick value={rating} onChange={setRating} disabled={busy} />
      {rating > 0 && <Field className="rate-note" label={t('كلمة سريعة', 'A quick note')} optional value={text} maxLength={most} disabled={busy} placeholder={t('ما الذي أعجبك، أو ما الذي نحسّنه؟', 'What did you like, or what should we improve?')} onChange={(event) => setText(event.target.value)} />}
      {trouble && <p className="trouble" role="alert">{trouble === 'fields' ? t('تحقّق من التقييم والنص ثم أعد المحاولة.', 'Check the rating and the text, then try again.') : trouble === 'closed' ? t('لا يمكن تقييم هذا الطلب، وربما قيّمته من قبل.', 'This order cannot be rated. You may have rated it already.') : t('تعذّر إرسال تقييمك. أعد المحاولة.', 'Your rating was not sent. Try again.')}</p>}
      <div className="rate-do">
        {rating > 0 && <button className="solid" disabled={busy}>{busy ? t('جارٍ الإرسال…', 'Sending…') : trouble ? t('إعادة المحاولة', 'Try again') : t('إرسال', 'Send')}</button>}
        <button type="button" className="quiet" onClick={onLater} disabled={busy}>{t('ليس الآن', 'Not now')}</button>
      </div>
    </form>
  );
}
