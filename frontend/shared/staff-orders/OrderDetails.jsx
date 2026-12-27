// Port of #63 online-order-B, with each route marker driven by current API custody.
import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { useGSAP } from '@gsap/react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Truck,
  UserRound,
  Wallet,
} from 'lucide-react';
import { useDesk } from './deskContext.js';
import { countryName } from '../countries.mjs';
import { countWords } from '../countWords.mjs';
import { formatNum, generateIdempotencyKey } from '../dailyWorkbenchHelpers.mjs';
import { FEWER_ARRIVED, receiveWords } from '../receiveWords.mjs';
import { Dialog } from './Desk.jsx';
import ShippingPriceField from '../ShippingPriceField.jsx';
import { useUnsavedChanges } from '../unsavedChanges.js';
import { contact, label, locationLabel, stateOf, waits } from './labels.js';
import { RefusalInspection } from './Parcels.jsx';
import { Delivery, RefusalCount } from './Refusals.jsx';
import './journey.css';
import ProductLine from './ProductLine.jsx';
import Journey from './Journey.jsx';
import Turn from './Turn.jsx';
import { dateTimeText } from '../staffDateTime.mjs';
import look from '../ui/controls.module.css';

gsap.registerPlugin(useGSAP, Flip);

let pendingFlipState = null;

// «التالي» stands where the next piece has «تأكيد التسليم»: the second press of a double press must not hand it over unseen.
const once = (event, act) => {
  if (event.detail < 2) act();
};

function captureRouteFlip() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const targets = document.querySelectorAll('.op-polished [data-flip-id]');
  if (targets.length) pendingFlipState = Flip.getState(targets);
}

export function PieceRoute({ piece }) {
  const { t, english } = useDesk();
  const rootRef = useRef(null);
  const trackable = ['reserved', 'in_transit', 'received', 'shortage'].includes(piece.status);

  useGSAP(
    () => {
      if (!trackable || !rootRef.current) return undefined;
      const state = pendingFlipState;
      pendingFlipState = null;
      const media = gsap.matchMedia();
      media.add('(prefers-reduced-motion: no-preference)', () => {
        if (state) {
          const targets = rootRef.current.querySelectorAll('[data-flip-id]');
          if (targets.length) {
            Flip.from(state, {
              targets,
              duration: 0.65,
              ease: 'power3.inOut',
              absolute: true,
              fade: true,
            });
            return;
          }
        }
        const marker = rootRef.current.querySelector('.op-location-marker');
        if (marker) {
          gsap.from(marker, { y: 6, autoAlpha: 0.65, duration: 0.38, ease: 'expo.out' });
        }
      });
      return () => media.revert();
    },
    { scope: rootRef, dependencies: [piece.id, piece.status, trackable], revertOnUpdate: true },
  );

  if (!trackable) return null;
  const stops = ['reserved', 'in_transit', 'received'];
  // What the place did not have never left it; what it handed over and nobody counted went missing on the way (ADR 0064).
  const short = piece.missing_transfer && !piece.missing_transfer.never_left ? 'in_transit' : 'reserved';
  const current = piece.status === 'shortage' ? short : piece.status;
  const currentIndex = stops.indexOf(current);
  // A task knows when its pieces reached each stop. An order says it in its journey instead.
  const reachedAt = [(short === 'reserved' && piece.shortage_reported_at) || piece.reserved_at, piece.handed_off_at, piece.received_at];
  const progress = currentIndex / 2;

  return (
    <div className="op-polished op-route-inline" ref={rootRef}>
      <section className="op-journey">
        <article
          aria-label={t('مسار ', 'Journey for ') + (piece.product_name ?? '')}
          data-custody={piece.status}
        >
          <div className="op-track" style={{ '--route-progress': progress }}>
            {stops.map((s, n) => {
              const complete = currentIndex > n;
              return (
                <div
                  key={s}
                  aria-current={current === s ? 'step' : undefined}
                  className={currentIndex >= n ? 'op-complete' : ''}
                >
                  <div className="op-marker-slot">
                    {current === s ? (
                      <span
                        className="op-location-marker"
                        data-flip-id={`journey-${piece.id}`}
                        aria-label={`${t('الموقع الحالي', 'Current location')} ${label(t, piece.status)}`}
                      >
                        <Package size={18} aria-hidden="true" />
                        <span>{t('هنا الآن', 'Here now')}</span>
                      </span>
                    ) : (
                      <span className={`op-stop-icon${complete ? ' op-stop-done' : ''}`}>
                        {complete ? (
                          <CheckCircle2 size={21} aria-hidden="true" />
                        ) : n === 1 ? (
                          <Truck size={21} aria-hidden="true" />
                        ) : (
                          <Package size={21} aria-hidden="true" />
                        )}
                      </span>
                    )}
                  </div>
                  <div className="op-stop-label">
                    <strong>
                      <bdi>
                        {n === 0
                          ? locationLabel(t, piece.source?.name ?? piece.source_name)
                          : n === 1
                            ? t('النقل', 'Transport')
                            : t('الأونلاين', 'Online Store')}
                      </bdi>
                    </strong>
                    <span>{label(t, current === s ? piece.status : s)}</span>
                    {currentIndex >= n && reachedAt[n] ? (
                      <time dateTime={reachedAt[n]}><bdi>{dateTimeText(reachedAt[n], english)}</bdi></time>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </section>
    </div>
  );
}

/**
 * @param next — for a task: the order that waits longest after this one, and how to open it
 * @param quiet — for a task: another product of its order comes first, so its button is not the filled one
 * @param onDone — for a task: it was handed over or reported, and nothing here takes the focus
 */
export function PieceActions({ piece, order, run, pending, next, quiet = false, onDone }) {
  const { t, Button, shortageFirst = false, query } = useDesk();
  // Which question stands open under the piece: «تبليغ نقص» or «وصل أقل».
  const [asking, setAsking] = useState(null);
  const [typed, setTyped] = useState('');
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [source, setSource] = useState('');
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState('');

  const { id, status, quantity, messages = [] } = piece;
  const online = Boolean(order);
  // Once the parcel is on its way, «هنا الآن: الأونلاين» is no longer true. The journey says where it went.
  const gone = online && status === 'received' && !['new', 'processing'].includes(order.status);
  // After a hand-over or a shortage the pressed button is gone. The way to the next order takes its place and the focus;
  // the next order does not open by itself, or a double press would hand over a second one unseen.
  // Taking the hand-over back brings its button back, and the focus to it.
  const nextButton = useRef(null);
  const handoff = useRef(null);
  const actedIn = useRef(null);
  useEffect(() => {
    if (!actedIn.current || actedIn.current === status) return;
    actedIn.current = null;
    const button = status === 'reserved' ? handoff.current : nextButton.current;
    if (button) button.focus();
    else onDone?.();
  }, [status, onDone]);

  async function runWithFlip(endpoint, ...args) {
    captureRouteFlip();
    actedIn.current = online ? null : status;
    const done = await run(endpoint, ...args);
    if (done !== true) actedIn.current = null;
    return done;
  }

  // Reported missing in part, the good pieces still wait for their hand-over, whose button is off until the question is gone.
  const reported = useRef(false);
  useEffect(() => {
    if (asking || !reported.current) return;
    reported.current = false;
    handoff.current?.focus();
  }, [asking]);

  // While a question is open only its own button saves. The one beside it is about all of the pieces.
  function ask(question) {
    setAsking((open) => (open === question ? null : question));
    setTyped('');
    setNote('');
  }

  // Only several pieces have a part of them. The good ones stay in this row, and the others get a row of their own.
  const several = quantity > 1;
  const count = /^\d+$/.test(typed) ? Number(typed) : null;
  const counted = !several || (count >= 1 && count <= quantity);
  const rest = several && counted ? quantity - count : 0;

  async function report({ key }) {
    if (!counted) return;
    const part = rest > 0 ? { quantity: count, idempotency_key: key } : undefined;
    const done = await (part ? run : runWithFlip)('reportFulfillmentShortage', id, note.trim(), part);
    if (done !== true) return;
    reported.current = Boolean(part);
    ask(null);
  }
  async function receiveLess() {
    if (counted && await runWithFlip('receiveOrderAllocation', order.id, id, count) === true) ask(null);
  }
  const handoffButton = (
    <Button ref={handoff} variant={quiet ? 'outline' : 'primary'} disabled={pending || Boolean(asking)} onClick={(event) => once(event, () => runWithFlip('handoffFulfillmentTask', id))}>
      {t('تأكيد التسليم للنقل', 'Confirm handoff')}
    </Button>
  );

  async function send(event) {
    event.preventDefault();
    if (draft.trim() && (await run('sendFulfillmentMessage', ...(online ? [order.id] : []), id, draft.trim())))
      setDraft('');
  }

  return (
    <div
      className="piece-operations"
      id={online ? `dashboard-allocation-${id}` : undefined}
      data-linked={(online && String(query?.allocationId) === String(id)) || undefined}
      tabIndex={online ? -1 : undefined}
      role={online ? 'region' : undefined}
      aria-label={online ? `${piece.product_name} ${t('من', 'from')} ${locationLabel(t, piece.source.name)}` : undefined}
      data-edited={online && Boolean(draft.trim())}
    >
      {online && (
        <div className="od-line piece-source-row">
          <span>
            <bdi>{locationLabel(t, piece.source?.name)}</bdi> · {piece.quantity}
          </span>
          {gone ? null : (
            <span className="od-status" role="status" data-status={status}>
              {label(t, status)}
            </span>
          )}
        </div>
      )}
      {gone ? null : <PieceRoute piece={piece} />}
      {piece.shortage_note && (
        <p className="piece-note-text" dir="auto">
          {piece.shortage_note}
        </p>
      )}
      {piece.replacement && (
        <p className="piece-note-text">
          {t('المصدر البديل', 'Replacement')} · <bdi>{locationLabel(t, piece.replacement.source_name)}</bdi>
        </p>
      )}
      {piece.replacement_for && (
        <p className="piece-note-text">
          {t('بدلاً من', 'Replaces')} <bdi>{locationLabel(t, piece.replacement_for.source_name)}</bdi>
        </p>
      )}
      <MissingPieces piece={piece} online={online} />
      {online && status === 'shortage' && order.can_cancel && !piece.alternatives.length && (
        <p className="piece-hint">{t('لا يوجد مصدر يملك الكمية المطلوبة.', 'No source has enough stock.')}</p>
      )}
      <footer
        className="piece-actions"
        data-edited={!online && Boolean(draft.trim())}
      >
        <button
          type="button"
          className="op-messages-toggle"
          aria-expanded={messagesOpen}
          onClick={() => setMessagesOpen((open) => !open)}
        >
          <ChevronDown size={15} aria-hidden="true" className="op-messages-caret" />
          <MessageSquare size={15} aria-hidden="true" />
          <span>
            {t('رسائل التجهيز', 'Messages')} ({messages.length})
          </span>
        </button>

        {status === 'in_transit' && !online && (
          <p className="piece-hint piece-hint-inline">
            {piece.order_cancelled
              ? t(
                  'أُلغي الطلب. تعود القطع لرصيد الأونلاين عند استلامها.',
                  'Cancelled. Stock returns online upon receipt.',
                )
              : t('بانتظار تأكيد استلام الأونلاين', 'Awaiting receipt at the online store')}
          </p>
        )}

        {!online && (status === 'in_transit' || (next && status !== 'reserved')) ? (
          <div className="od-actions piece-cta">
            {status === 'in_transit' ? (
              <Button variant="outline" disabled={pending} onClick={(event) => once(event, () => runWithFlip('undoFulfillmentHandoff', id))}>
                {t('تراجع عن التسليم', 'Undo handoff')}
              </Button>
            ) : null}
            {next ? (
              <Button ref={nextButton} onClick={next.open} icon={ChevronLeft} iconPosition="end">
                {t('التالي:', 'Next:')} <bdi dir="ltr">{next.name}</bdi>
              </Button>
            ) : null}
          </div>
        ) : null}

        {status === 'in_transit' && online && (
          <div className="od-actions piece-cta">
            <span className="piece-cta-hint">
              {piece.order_cancelled
                ? t(
                    'أُلغي الطلب. تعود القطع لرصيد الأونلاين عند استلامها.',
                    'Cancelled. Stock returns online upon receipt.',
                  )
                : t('عند وصول القطع، عدّها ثم أكّد الاستلام.', 'Count the pieces before confirming receipt.')}
            </span>
            {several ? (
              <Button variant="outline" disabled={pending} aria-expanded={asking === 'less'} onClick={() => ask('less')}>
                {t(...FEWER_ARRIVED)}
              </Button>
            ) : null}
            <Button disabled={pending || Boolean(asking)} onClick={(event) => once(event, () => runWithFlip('receiveOrderAllocation', order.id, id, quantity))}>
              {t(...receiveWords(quantity))}
            </Button>
          </div>
        )}

        {!online && status === 'reserved' && !piece.order_cancelled && (
          <div className="od-actions piece-cta">
            {/* The branch desk puts «تبليغ نقص» first (owner); the Admin warehouse desk keeps handoff first. */}
            {shortageFirst ? null : handoffButton}
            <Button variant="outline" disabled={pending} aria-expanded={asking === 'shortage'} onClick={() => ask('shortage')}>
              {t('تبليغ نقص', 'Report shortage')}
            </Button>
            {shortageFirst ? handoffButton : null}
          </div>
        )}

        {online && status === 'shortage' && order.can_cancel && piece.alternatives.length > 0 && (
          <div className="od-actions piece-cta">
            <select
              name="source"
              autoComplete="off"
              aria-label={t('مصدر بديل', 'Replacement source')}
              value={source}
              onChange={(event) => setSource(event.target.value)}
            >
              <option value="">{t('اختر مصدراً بديلاً', 'Select replacement source')}</option>
              {piece.alternatives.map((option) => (
                <option key={option.store_id} value={option.store_id}>
                  {option.name} · {option.available_quantity}
                </option>
              ))}
            </select>
            <Button
              disabled={pending || !source}
              onClick={() => runWithFlip('replaceOrderAllocation', order.id, id, Number(source))}
            >
              {t('اعتماد البديل', 'Confirm replacement')}
            </Button>
          </div>
        )}
      </footer>

      {messagesOpen ? (
        <div className="op-messages-body">
          {messages.length > 0 ? (
            messages.map((message) => (
              <div key={message.id} className="op-message-item">
                <strong>
                  <bdi>{message.sender}</bdi>
                </strong>
                <p dir="auto">{message.body}</p>
              </div>
            ))
          ) : (
            <p className="od-muted">{t('لا توجد رسائل بعد.', 'No messages yet.')}</p>
          )}
          <form className="od-actions" onSubmit={send}>
            <input
              autoComplete="off"
              name="message"
              aria-label={t('نص الرسالة', 'Message')}
              placeholder={t('اكتب رسالة…', 'Write a message…')}
              dir="auto"
              maxLength={2000}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <Button type="submit" disabled={!draft.trim() || pending}>
              {t('إرسال', 'Send')}
            </Button>
          </form>
        </div>
      ) : null}

      {asking === 'shortage' && !online && status === 'reserved' && !piece.order_cancelled ? (
        <PieceQuestion
          label={t(`كم ينقص؟ (المطلوب ${formatNum(quantity)})`, `How many are missing? (${formatNum(quantity)} needed)`)}
          maximum={several ? quantity : null}
          typed={typed}
          onType={setTyped}
          result={rest > 0 ? t(`يبقى للتسليم: ${countWords('piece', rest, 'ar')}.`, `Still to hand over: ${countWords('piece', rest, 'en')}.`) : null}
          note={note}
          onNote={setNote}
          submit={t('إرسال البلاغ', 'Send report')}
          ready={counted}
          pending={pending}
          onSubmit={report}
          onClose={() => ask(null)}
        />
      ) : null}
      {asking === 'less' && online && status === 'in_transit' ? (
        <PieceQuestion
          label={t(`كم وصل؟ (أُرسل ${formatNum(quantity)})`, `How many arrived? (${formatNum(quantity)} sent)`)}
          maximum={quantity}
          typed={typed}
          onType={setTyped}
          result={count === 0
            ? t('إن لم يصل شيء فلا تؤكّد الاستلام، فالمرسل يستطيع التراجع عن التسليم.', 'If nothing arrived, do not confirm: the sender can undo the handoff.')
            : rest > 0
              ? t(`ناقص ${countWords('piece', rest, 'ar')}: يُبلَّغ المرسل ومدير المتاجر، والطلب ينتظر وصول الباقي أو بديلاً عنه.`, `${countWords('piece', rest, 'en')} short: the sender and the stores manager are told, and the order waits for the rest or for another source.`)
              : null}
          submit={t('تأكيد الاستلام', 'Confirm receipt')}
          ready={counted}
          pending={pending}
          onSubmit={receiveLess}
          onClose={() => ask(null)}
        />
      ) : null}
    </div>
  );
}

/**
 * The question under a piece whose number is not the whole row's: how many are missing, or how many arrived. The product,
 * its photo and its number stand above it.
 *
 * @param {number | null} maximum — null asks for no number: the row is one piece
 * @param {string | null} result — what the number leads to
 * @param {string} [note] — with `onNote`, a second field for a few words
 * @param {function} onSubmit — takes `{ key }`, the same for every try of this question, so a second try changes nothing twice
 */
function PieceQuestion({ label: question, maximum, typed, onType, result, note, onNote, submit, ready, pending, onSubmit, onClose }) {
  const { t, Button } = useDesk();
  const [key] = useState(() => generateIdempotencyKey('piece'));
  return (
    <form
      className="od-stack piece-question"
      data-edited={Boolean(typed || note?.trim())}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ key });
      }}
    >
      {maximum ? (
        <label className="od-field piece-count">
          {question}
          <input
            // He pressed a button to write here.
            autoFocus
            type="number"
            name="quantity"
            inputMode="numeric"
            autoComplete="off"
            min="1"
            max={maximum}
            dir="ltr"
            className={look.field}
            value={typed}
            disabled={pending}
            aria-invalid={Boolean(typed) && !ready}
            onChange={(event) => onType(event.target.value)}
          />
        </label>
      ) : null}
      <p className="piece-result" role="status">
        {typed && !ready && Number(typed) !== 0 ? t(`أدخل عدداً صحيحاً بين 1 و${formatNum(maximum)}.`, `Enter a whole number between 1 and ${formatNum(maximum)}.`) : result}
      </p>
      {onNote ? (
        <label className="od-field">
          {t('ملاحظة النقص (اختيارية)', 'Shortage note (optional)')}
          <textarea
            autoFocus={!maximum}
            className="growing-note"
            autoComplete="off"
            name="note"
            dir="auto"
            rows={1}
            maxLength={1000}
            value={note}
            onChange={(event) => onNote(event.target.value)}
          />
        </label>
      ) : null}
      <div className="od-actions piece-cta">
        <Button variant="outline" onClick={onClose}>
          {t('إغلاق', 'Close')}
        </Button>
        <Button type="submit" disabled={pending || !ready}>
          {submit}
        </Button>
      </div>
    </form>
  );
}

/** Missing pieces that somebody looks for: the record on which their place says what it found, or a late arrival is counted. */
function MissingPieces({ piece, online }) {
  const { t, onNavigate } = useDesk();
  const { missing_transfer: transfer, status } = piece;
  if (!transfer || !['shortage', 'cancelled_shortage'].includes(status)) return null;
  const say = transfer.never_left
    ? {
      closed: t('انتهت متابعة النقص في التحويل', 'The follow-up of the shortage is closed in transfer'),
      online: t('ما زال المصدر يبحث عنها. المتابعة في التحويل', 'The source is still looking for them. Followed up in transfer'),
      place: t('محجوزة عندك إلى أن يُعرف مصيرها. أبلغ عمّا تجده في التحويل', 'Held at your place until it is settled. Report what you find in transfer'),
    }
    : {
      closed: t('لم تصل، وانتهت متابعتها في التحويل', 'Did not arrive. The follow-up is closed in transfer'),
      online: t('لم تصل مع البقية. إن وصلت لاحقاً فأكّد استلامها في التحويل', 'Did not arrive with the rest. Confirm a later arrival in transfer'),
      place: t('لم تصل إلى المتجر الإلكتروني. إن وجدتها عندك فأبلغ عنها في التحويل', 'Did not reach the online store. Report what you find in transfer'),
    };
  return (
    <p className="piece-hint">
      {transfer.waiting === 0 ? say.closed : online ? say.online : say.place}{' '}
      <button type="button" className="piece-link" onClick={() => onNavigate('stock-transfers', { transferId: transfer.id })}>
        <bdi dir="ltr">{transfer.reference}</bdi>
      </button>
    </p>
  );
}

export function Customer({ order, open }) {
  const { t, english } = useDesk();
  const { name, email, phone } = contact(order);
  const delivery = order.shipping;
  const phoneValue = delivery?.recipient_phone || phone;
  const country = countryName(delivery?.country, english ? 'en' : 'ar');
  const address = [delivery?.street, delivery?.city, country].filter(Boolean).join(t('، ', ', '));
  const distinctRecipient = delivery?.recipient_name && delivery.recipient_name !== name;

  return (
    <section className="slip-contact" aria-label={t('بيانات العميل والتوصيل', 'Customer and delivery')}>
      <div className="slip-contact-col">
        <div className="slip-contact-head">
          <h3>
            <UserRound aria-hidden="true" size={14} />
            {t('العميل', 'Customer')}
          </h3>
          <RefusalCount count={order.customer_no_defect_refusals} />
        </div>
        <button type="button" className="slip-customer-btn" onClick={open}>
          <bdi>{name}</bdi>
          <ChevronLeft aria-hidden="true" size={14} />
        </button>
        <ul className="slip-contact-meta">
          {email ? (
            <li>
              <Mail aria-hidden="true" size={13} />
              <bdi dir="ltr">{email}</bdi>
            </li>
          ) : null}
          {phoneValue ? (
            <li>
              <Phone aria-hidden="true" size={13} />
              <bdi dir="ltr">{phoneValue}</bdi>
            </li>
          ) : null}
        </ul>
      </div>
      <div className="slip-contact-col">
        <div className="slip-contact-head">
          <h3>
            <MapPin aria-hidden="true" size={14} />
            {t('التوصيل', 'Delivery')}
          </h3>
        </div>
        {distinctRecipient ? (
          <strong className="slip-recipient">
            <bdi>{delivery.recipient_name}</bdi>
          </strong>
        ) : null}
        <p className="slip-address">
          <bdi>{address || '—'}</bdi>
        </p>
      </div>
    </section>
  );
}

const NO_PRICE = { valid: null, text: '' };

function ShippingForm({ row, price, setPrice, run, pending, cancel, close }) {
  const { t, Button, english } = useDesk();
  const canSubmit = row.can_ship && !pending && Boolean(price.valid);

  async function submit(event) {
    event.preventDefault();
    if (canSubmit && (await run('shipOrder', row.id, price.valid))) close();
  }

  return (
    <form className="od-stack" data-edited={Boolean(price.text)} onSubmit={submit}>
      {row.can_ship ? (
        <ShippingPriceField
          english={english}
          disabled={pending}
          maximum={row.max_agreed_shipping_price}
          initialText={price.text}
          onPrice={(valid, text) => setPrice({ valid, text })}
        />
      ) : null}
      <div className="od-actions">
        <Button variant="outline" onClick={cancel}>
          {t('تراجع', 'Back')}
        </Button>
        <Button type="submit" icon={Truck} disabled={!canSubmit}>
          {t('تأكيد تسليم الطرد لشركة الشحن', 'Confirm handoff to carrier')}
        </Button>
      </div>
    </form>
  );
}

function CancellationForm({ row, active, run, pending, close }) {
  const { t, Button } = useDesk();

  async function submit(event) {
    event.preventDefault();
    if (await run('cancelOrder', row.id)) close();
  }

  return (
    <form className="od-stack" onSubmit={submit}>
      {active.map((item) => (
        <ProductLine key={item.id} item={item}>
          <small>
            {item.status === 'received'
              ? t('تعود إلى رصيد الأونلاين', 'Return to online stock')
              : item.status === 'in_transit'
                ? t('تبقى بالطريق حتى الاستلام', 'Remain in transit until received')
                : item.status === 'shortage'
                  ? t('تبقى خارج المتاح حتى التحقق', 'Unavailable until verified')
                  : t('تعود إلى المصدر', 'Release at source')}
          </small>
        </ProductLine>
      ))}
      <div className="od-actions">
        <Button variant="outline" onClick={close}>
          {t('تراجع', 'Back')}
        </Button>
        <Button type="submit" variant="danger" disabled={pending}>
          {t('تأكيد الإلغاء', 'Confirm cancellation')}
        </Button>
      </div>
    </form>
  );
}

function ShippingActions({ row, active, run, pending }) {
  const { t, Button } = useDesk();
  const [mode, setMode] = useState(null);
  const [price, setPrice] = useState(NO_PRICE);
  const shipButton = useRef(null);
  const cancelButton = useRef(null);
  const ship = t('شحن الطلب', 'Ship order');
  const cancel = t('إلغاء الطلب قبل الشحن', 'Cancel before shipping');
  const title = mode === 'ship' ? ship : cancel;
  const close = () => {
    setMode(null);
    setPrice(NO_PRICE);
  };
  const { requestClose } = useUnsavedChanges(Boolean(price.text), close);

  return (
    <section className="od-stack op-shipping" data-ready={row.can_ship || undefined}>
      <h3>
        {row.can_ship
          ? t('الطلب جاهز للشحن', 'Ready for shipment')
          : t('بانتظار اكتمال التجميع', 'Waiting for assembly')}
      </h3>
      <div className="od-actions op-shipping-actions">
        {/* Red and full only where it is confirmed: here a red word is enough (#404). */}
        <button
          type="button"
          ref={cancelButton}
          className={look.dangerQuiet}
          disabled={pending}
          aria-haspopup="dialog"
          onClick={() => setMode('cancel')}
        >
          {cancel}
        </button>
        <div className="op-ship">
          <Button
            ref={shipButton}
            fullWidth
            icon={Truck}
            disabled={!row.can_ship || pending}
            aria-haspopup="dialog"
            onClick={() => setMode('ship')}
          >
            {ship}
          </Button>
        </div>
      </div>
      {mode ? (
        <Dialog
          title={
            <>
              {title} <bdi dir="ltr">{row.order_number}</bdi>
            </>
          }
          label={`${title} ${row.order_number}`}
          className="od-dialog-form"
          returnFocus={mode === 'ship' ? shipButton : cancelButton}
          close={requestClose}
        >
          {mode === 'ship' ? (
            <ShippingForm {...{ row, price, setPrice, run, pending, close }} cancel={requestClose} />
          ) : (
            <CancellationForm row={row} active={active} run={run} pending={pending} close={close} />
          )}
        </Dialog>
      ) : null}
    </section>
  );
}

/** The products of an order that one place prepares: one head, and for each its own way, messages and confirmation (#404). */
export function TaskOrder({ tasks, run, pending, next }) {
  const { t } = useDesk();
  const [first] = tasks;
  const several = tasks.length > 1;
  const oneState = tasks.every((task) => task.status === first.status);
  const lead = tasks.find(waits);
  const left = tasks.filter(waits).length;
  const sheet = useRef(null);
  // After the last one the order itself has the focus, so Tab goes on inside it.
  const toNextProduct = useCallback(() => (sheet.current?.querySelector('[data-waits]') ?? sheet.current)?.focus(), []);
  return (
    <article
      ref={sheet}
      className="op-main"
      data-several={several || undefined}
      data-task={several ? undefined : first.id}
      tabIndex={-1}
      aria-label={`${t('تفاصيل الطلب', 'Order details')} ${first.order_number}`}
    >
      <header className="slip-heading od-line">
        <h2>
          <bdi dir="ltr">{first.order_number}</bdi>
        </h2>
        {oneState ? <span className="od-status" data-status={first.status}>{label(t, first.status)}</span> : null}
      </header>
      <div className="slip-lines">
        <div className="od-line slip-section-head">
          <h3>{t('المنتجات المطلوبة', 'Products to prepare')}</h3>
          {several && lead && !oneState ? (
            <small role="status" className="slip-assembly-tally">
              {t(`بقي ${formatNum(left)} من ${formatNum(tasks.length)}`, `${formatNum(left)} of ${formatNum(tasks.length)} left`)}
            </small>
          ) : null}
        </div>
        <div className="slip-items-list">
          {tasks.map((task) => (
            <section
              key={task.id}
              className="slip-item"
              aria-label={several ? task.product_name : undefined}
              data-task={several ? task.id : undefined}
              data-waits={waits(task) || undefined}
              tabIndex={several ? -1 : undefined}
            >
              <ProductLine item={task} />
              <PieceActions
                piece={task}
                run={run}
                pending={pending}
                next={lead ? null : next}
                quiet={Boolean(lead) && task !== lead}
                onDone={toNextProduct}
              />
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}

export default function OrderDetails({ row, role, run, pending, openCustomer }) {
  const { t, money, date, variant, windowed } = useDesk();
  const online = role === 'online';
  const items = row.items;
  const pieces = items.flatMap((item) =>
    (item.allocations ?? []).map((allocation) => ({
      ...allocation,
      product_id: item.product_id,
      unit_price: item.unit_price,
      product_name: item.product_name,
      lineId: item.id,
    })),
  );
  const active = pieces.filter((piece) => piece.status !== 'replaced');
  const count = (some) => some.reduce((sum, piece) => sum + Number(piece.quantity ?? 1), 0);
  const sheet = !windowed;
  const splitLayout = variant === 'G' && windowed;

  const paymentBlock = (
    <div className="slip-payment">
      {row.discount > 0 && (
        <div className="od-line">
          <span>{t('الخصم', 'Discount')}</span>
          <bdi dir="ltr">−{money(row.discount)}</bdi>
        </div>
      )}
      {row.wrapping_fee > 0 && (
        <div className="od-line">
          <span>{t('التغليف', 'Wrapping')}</span>
          <bdi dir="ltr">{money(row.wrapping_fee)}</bdi>
        </div>
      )}
      <div className="od-line">
        <span className="od-actions">
          <Wallet size={15} aria-hidden="true" />
          <bdi>{t(row.payment_method_label, row.payment_method_label_en)}</bdi>
        </span>
        <strong>
          {t('الإجمالي', 'Total')} <bdi dir="ltr">{money(row.total)}</bdi>
        </strong>
      </div>
    </div>
  );

  const shippingBlock =
    online && row.can_cancel ? (
      <ShippingActions row={row} active={active} run={run} pending={pending} />
    ) : null;

  return (
    <article
      className="op-main"
      data-sheet={sheet}
      data-split={splitLayout}
      id={online ? `dashboard-order-${row.id}` : undefined}
      tabIndex={online ? -1 : undefined}
      aria-label={online ? `${t('تفاصيل الطلب', 'Order details')} ${row.order_number}` : undefined}
    >
      {/* The panel's own head says the number, the state and the hour. */}
      {sheet ? null : (
        <header className="slip-heading od-line">
          <div>
            <h2>
              <bdi dir="ltr">{row.order_number}</bdi>
            </h2>
            <small>
              <bdi dir="ltr">{date(row.date ?? row.placed_at)}</bdi>
            </small>
          </div>
          <span className="od-status" data-status={stateOf(row)}>
            {label(t, stateOf(row))}
          </span>
        </header>
      )}
      <Turn order={row} role={role} />
      <div className="slip-body">
        <div className="slip-lines">
          <div className="od-line slip-section-head">
            <h3>{sheet ? t('المنتجات', 'Products') : t('ملخّص الطلب', 'Order summary')}</h3>
            {online && row.can_cancel && active.length > 0 && (
              <small role="status" className="slip-assembly-tally">
                {t('القطع المستلمة بعد العدّ', 'Pieces counted')}{' '}
                <bdi dir="ltr">
                  {count(active.filter((piece) => piece.status === 'received'))} / {count(active)}
                </bdi>
              </small>
            )}
          </div>
          <div className="slip-items-list">
            {items.map((item, index) => (
              <section className="slip-item" key={item.id ?? index}>
                <ProductLine item={item}>
                  {item.store || item.sources?.length ? (
                    <>
                      <small>
                        <bdi dir="ltr">
                          {item.quantity} × {money((item.line_total ?? item.price ?? 0) / Math.max(1, item.quantity ?? 1))}
                        </bdi>
                        {item.sources?.length > 1 ? null : (
                          <>
                            {' '}
                            · <bdi>{locationLabel(t, item.sources?.[0]?.name ?? item.store)}</bdi>
                          </>
                        )}
                      </small>
                      {/* A split line names each source with its own count, as the online view does. */}
                      {item.sources?.length > 1
                        ? item.sources.map((source) => (
                            <small key={source.name}>
                              <bdi>{locationLabel(t, source.name)}</bdi> · {source.quantity}
                            </small>
                          ))
                        : null}
                    </>
                  ) : undefined}
                </ProductLine>
                {/* Units a branch accepted back (#297, owner 2026-12-18), with the existing status pill. */}
                {item.returned_ordinals?.length ? (
                  <span className="od-status" data-status="returned">
                    {t('مرتجع', 'Returned')} <bdi dir="ltr">{item.returned_ordinals.length}</bdi>
                  </span>
                ) : null}
                {pieces
                  .filter((piece) => piece.lineId === item.id)
                  .map((piece) => (
                    <PieceActions
                      key={piece.id}
                      piece={piece}
                      order={online ? row : null}
                      run={run}
                      pending={pending}
                    />
                  ))}
              </section>
            ))}
          </div>
          <Journey order={row} />
          {!splitLayout && paymentBlock}
        </div>
        {splitLayout ? (
          <aside className="slip-aside">
            {paymentBlock}
            <Customer order={row} open={openCustomer} />
            {online && row.shipped_at && <Delivery order={row} run={run} pending={pending} />}
            {shippingBlock}
          </aside>
        ) : (
          <Customer order={row} open={openCustomer} />
        )}
      </div>
      {/* Who received a refused parcel, when, and each piece's result (#302). */}
      <RefusalInspection order={row} />
      {/* The Admin records «تم التسليم» in its order window too (#297, owner 2026-12-18). */}
      {!splitLayout && <Delivery order={row} run={run} pending={pending} />}
      {!splitLayout && shippingBlock}
    </article>
  );
}
