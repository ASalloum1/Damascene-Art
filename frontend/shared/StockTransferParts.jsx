// Transfer card parts ported from the approved #130 prototype (StockTransfersPrototype, commit 24c50983):
// the product summary line, the three-stop route with «هنا الآن», the actor texts and the balances block.
// Both the Admin and the store-manager transfers tabs render them over the real transfer payload.
import { useRef } from 'react';
import gsap from 'gsap';
import { Flip } from 'gsap/Flip';
import { useGSAP } from '@gsap/react';
import { Check, CheckCircle2, MapPin, Package, Truck } from 'lucide-react';
import { storeDisplayName } from './storeDisplayName.mjs';
import './approvedRestockTheme.css';
import styles from './stockTransfers.module.css';

export const transferStyles = styles;

gsap.registerPlugin(useGSAP, Flip);

/**
 * The prototype's transfer motion: the cards rise in once, and after a ship or receive the «هنا الآن» marker
 * flies to its new stop while the route line grows. Both skip under prefers-reduced-motion.
 * Put `scope` on the section, `data-transfer-id` on each card, and call `captureJourney(id)` before the action;
 * call `forgetJourney()` when the action fails so a later refresh does not replay it.
 */
export function useTransferMotion(transfers) {
  const scope = useRef(null);
  const flipState = useRef(null);
  const hasTransfers = transfers.length > 0;
  const transferState = transfers.map((item) => `${item.id}:${item.status}:${item.received_quantity}`).join('|');

  useGSAP(() => {
    if (!hasTransfers) return undefined;
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from(`.${styles.movement}`, { y: 10, autoAlpha: 0.7, duration: 0.42, stagger: 0.07, ease: 'expo.out' });
    });
    return () => media.revert();
  }, { scope, dependencies: [hasTransfers], revertOnUpdate: true });

  useGSAP(() => {
    const state = flipState.current;
    flipState.current = null;
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      if (!state) return;
      Flip.from(state, {
        targets: scope.current.querySelectorAll('[data-flip-id]'),
        duration: 0.62,
        ease: 'power3.inOut',
        absolute: true,
        fade: true,
      });
      scope.current.querySelectorAll(`.${styles.routeProgress}`).forEach((line) => {
        const target = Number(line.style.getPropertyValue('--route-progress'));
        const previous = Number(line.dataset.previousProgress ?? target);
        gsap.fromTo(line, { '--route-progress': previous }, {
          '--route-progress': target,
          duration: 0.62,
          ease: 'power3.inOut',
          clearProps: 'transform',
        });
        delete line.dataset.previousProgress;
      });
    });
    return () => media.revert();
  }, { scope, dependencies: [transferState], revertOnUpdate: true });

  function captureJourney(transferId) {
    const article = scope.current?.querySelector(`[data-transfer-id="${transferId}"]`);
    if (!article) return;
    flipState.current = Flip.getState(scope.current.querySelectorAll('[data-flip-id]'));
    const line = article.querySelector(`.${styles.routeProgress}`);
    if (line) line.dataset.previousProgress = line.style.getPropertyValue('--route-progress');
  }

  function forgetJourney() {
    flipState.current = null;
    scope.current?.querySelectorAll('[data-previous-progress]').forEach((line) => { delete line.dataset.previousProgress; });
  }

  return { scope, captureJourney, forgetJourney };
}

const STATUS = {
  awaiting_sender: { label: 'بانتظار تأكيد المرسل', en: 'Awaiting Sender', tone: 'statusWaiting' },
  in_transit: { label: 'بالطريق', en: 'In Transit', tone: 'statusMoving' },
  shortage: { label: 'نقص قيد التحقق', en: 'Shortage Under Review', tone: 'statusAttention' },
  received: { label: 'اكتمل الاستلام', en: 'Received', tone: 'statusComplete' },
  resolved: { label: 'أُغلقت المتابعة', en: 'Follow-up Closed', tone: 'statusResolved' },
  cancelled: { label: 'أُلغي التحويل', en: 'Cancelled', tone: 'statusCancelled' },
};

const numberFormat = new Intl.NumberFormat('en-US');

/** A quantity in 0–9 digits for both languages, as the prototype writes it (#157). */
export function transferQty(value, english = false) {
  return `${numberFormat.format(value ?? 0)} ${english ? 'pcs' : 'قطعة'}`;
}

/** A date and time in 0–9 digits for both languages. */
export function transferTime(value, english = false) {
  if (!value) return '';
  return new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

/** The person who acts for a location, as the prototype names them. */
export function actualActor(location, english = false) {
  if (location?.kind === 'online') return english ? 'Online Manager' : 'مدير الأونلاين';
  if (location?.kind === 'warehouse') return english ? 'Stores Manager' : 'مدير المتاجر';
  const name = <bdi>{location?.name}</bdi>;
  return english ? <>{name} Branch Manager</> : <>مدير فرع {name}</>;
}

export function TransferSummary({ transfer, english = false }) {
  const status = STATUS[transfer.status] ?? STATUS.awaiting_sender;
  const pending = transfer.outstanding_quantity;
  const qty = (value) => transferQty(value, english);
  return (
    <header className={styles.transferSummary}>
      <div className={styles.productHeading}>
        <span className={styles.productIcon}><Package size={26} aria-hidden="true" /></span>
        <span className={styles.productDetails}>
          <strong><bdi>{transfer.product_name}</bdi></strong>
          <span className={styles.productMeta}>
            <bdi dir="ltr">{transfer.reference}</bdi>
            {transfer.request_number ? <> · {english ? 'Req' : 'طلب'} <bdi dir="ltr">{transfer.request_number}</bdi></> : null}
            {transfer.creator_name ? <> · {english ? 'By' : 'أنشأه'} <bdi>{transfer.creator_name}</bdi></> : null}
            {' · '}{english ? 'From' : 'من'} <bdi>{storeDisplayName(transfer.from, english)}</bdi>
            {' · '}{english ? 'Qty:' : 'الكمية:'} {qty(transfer.quantity)}
            {' · '}{english ? 'Received:' : 'وصل'} {qty(transfer.received_quantity)}
            {pending > 0 ? <> · {english ? 'Remaining:' : 'باقي'} {qty(pending)}</> : null}
          </span>
        </span>
      </div>
      <span className={`${styles.status} ${styles[status.tone]}`}>
        <span className={styles.statusDot} />
        {english ? status.en : status.label}
      </span>
    </header>
  );
}

export function TransferRoute({ transfer, english = false }) {
  const { status } = transfer;
  // A cancelled transfer never left its sender, so its marker stays at the source.
  const current = status === 'awaiting_sender' || status === 'cancelled' ? 0 : status === 'in_transit' ? 1 : 2;
  const progress = status === 'awaiting_sender' || status === 'cancelled' ? 0 : status === 'in_transit' ? 0.5 : status === 'shortage' ? 0.75 : 1;
  const transitCaption = english
    ? { awaiting_sender: 'Awaiting confirmation', in_transit: 'Reserved in transit', shortage: 'Under verification', received: 'Transfer complete', resolved: 'Follow-up closed', cancelled: 'Cancelled before dispatch' }[status]
    : { awaiting_sender: 'بانتظار التأكيد', in_transit: 'الكمية محجوزة', shortage: 'قيد التحقق', received: 'اكتمل النقل', resolved: 'أُغلقت المتابعة', cancelled: 'أُلغي قبل الإرسال' }[status];
  const receiver = storeDisplayName(transfer.to, english);
  const receiverCaption = status === 'received' || status === 'resolved'
    ? <>{english ? 'Received at' : 'مستلم لدى'} <bdi>{receiver}</bdi></>
    : status === 'cancelled'
      ? (english ? 'Will not arrive' : 'لن يصل')
      : status === 'shortage'
        ? (english ? 'Partially received, remainder under review' : 'وصل جزء، والباقي قيد التحقق')
        : (english ? 'Awaiting receipt' : 'بانتظار الاستلام');
  const hereNow = english ? 'Here now' : 'هنا الآن';
  const steps = [
    { title: storeDisplayName(transfer.from, english), caption: english ? 'Held at source' : 'محجوز في المصدر', icon: <Package size={21} /> },
    { title: english ? 'Transit' : 'النقل', caption: transitCaption, icon: <Truck size={21} /> },
    { title: receiver, caption: receiverCaption, icon: <MapPin size={21} /> },
  ];
  return (
    <div className={styles.route} aria-label={english ? `Route for ${transfer.product_name}` : `مسار ${transfer.product_name}`}>
      <span className={styles.routeProgress} style={{ '--route-progress': progress }} />
      {steps.map((step, index) => {
        const complete = status === 'received' || status === 'resolved' || index < current;
        const active = index === current;
        return (
          <div className={`${styles.stop} ${index <= current ? styles.stopReached : ''}`} key={index} aria-current={active ? 'step' : undefined}>
            <span className={styles.markerSlot}>
              {active ? (
                <span className={styles.locationMarker} data-flip-id={`transfer-${transfer.id}-location`}><Package size={18} /><span>{hereNow}</span></span>
              ) : (
                <span className={`${styles.stopIcon} ${complete ? styles.stopDone : ''}`}>{complete ? <CheckCircle2 size={21} /> : step.icon}</span>
              )}
            </span>
            <span className={styles.stopLabel}>
              <strong><bdi>{step.title}</bdi>{active ? <span className={styles.mobileHereNow}> · {hereNow}</span> : null}</strong>
              <span>{step.caption}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** The sender's or receiver's waiting line when this viewer has no action on the transfer. */
export function waitingText(transfer, english = false) {
  if (transfer.status === 'cancelled') {
    return english ? 'Cancelled before dispatch. No stock moved.' : 'أُلغي التحويل قبل الإرسال، ولم تتحرك أي كمية.';
  }
  if (transfer.status === 'awaiting_sender') {
    return english ? <>Waiting for {actualActor(transfer.from, true)} to confirm dispatch.</> : <>بانتظار {actualActor(transfer.from)} لتأكيد الإرسال.</>;
  }
  if (transfer.status === 'in_transit' || transfer.status === 'shortage') {
    return english ? <>Waiting for {actualActor(transfer.to, true)} to count the shipment.</> : <>بانتظار {actualActor(transfer.to)} ليعدّ الشحنة.</>;
  }
  return english ? 'Receipt confirmed after count.' : 'الاستلام مؤكّد بعد العدّ.';
}

/** One movement-history line: who did what, with quantities in 0–9 digits. */
export function transferEventText(event, english = false) {
  const qty = transferQty(event.quantity, english);
  switch (event.type) {
    case 'shipped': return english ? 'Confirmed dispatch' : 'أكد الإرسال';
    case 'receipt': return english ? `Confirmed receipt of ${qty}` : `أكد استلام ${qty}`;
    case 'found_reported': return english ? `Reported ${qty} as found` : `أبلغ عن العثور على ${qty}`;
    case 'found_released': return english ? `Released ${qty}` : `اعتمد فك ${qty}`;
    case 'lost': return english ? `Recorded a loss: ${event.reason || ''}` : `سجل فاقدًا: ${event.reason || ''}`;
    case 'cancelled': return english ? 'Cancelled the transfer' : 'ألغى التحويل';
    default: return english ? 'Created the transfer' : 'أنشأ التحويل';
  }
}

/** The create window's balances block: every location for the stores manager, only the viewer's own otherwise. */
export function TransferBalances({ productName, rows, locations, allLocations, english = false }) {
  const qty = (value) => transferQty(value, english);
  return (
    <section className={styles.balance} aria-label={english ? 'Selected product balances' : 'أرصدة الصنف المختار'}>
      <div className={styles.balanceHeading}>
        <div>
          <h3>{english ? <><bdi>{productName}</bdi> Stock</> : <>رصيد <bdi>{productName}</bdi></>}</h3>
          <p>{allLocations
            ? (english ? 'Stores Manager sees all locations.' : 'مدير المتاجر يشوف كل المواقع.')
            : (english ? 'Only your site balance is shown.' : 'المعروض رصيد موقعك فقط. أسماء الوجهات ما بتكشف أرصدتها.')}</p>
        </div>
        <Package size={20} aria-hidden="true" />
      </div>
      <div className={styles.balanceRows}>
        {rows.map((row) => (
          <div key={row.store_id}>
            <span><bdi>{storeDisplayName(locations.find((site) => site.id === row.store_id) ?? row, english)}</bdi></span>
            <strong>{qty(row.quantity)}</strong>
            <small>{english ? 'Available:' : 'المتاح للتحويل'} {qty(row.available_quantity)}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

// #86 places the result beside the movement, including a partial count's remaining hold.
export function TransferNotice({ notice, english }) {
  const { action, transfer, amount } = notice;
  const reference = transfer?.reference;
  const qty = (value) => transferQty(value, english);
  let text = notice.text;
  if (action === 'create') {
    text = english
      ? `Transfer ${reference} created. The actual sender confirms dispatch before the quantity is reserved.`
      : `أُنشئ التحويل ${reference}. المرسل الفعلي يؤكد الإرسال قبل حجز الكمية.`;
  } else if (action === 'ship') {
    text = english
      ? `Dispatch confirmed for ${reference}. The quantity stays reserved outside available stock.`
      : `تأكد إرسال ${reference}. الكمية بقيت محجوزة خارج المتاح للبيع.`;
  } else if (action === 'receipt') {
    text = transfer.status === 'shortage'
      ? (english
        ? `Received ${qty(amount)} for ${reference}. Remaining ${qty(transfer.outstanding_quantity)} stays reserved under verification.`
        : `استلمنا ${qty(amount)} من ${reference}. الباقي ${qty(transfer.outstanding_quantity)} محجوز وقيد التحقق.`)
      : (english ? `Transfer ${reference} completed. Stock moved from source to destination once.` : `اكتمل استلام ${reference}. انخصمت الكمية المستلمة من المصدر وانضافت للوجهة مرة واحدة.`);
  } else if (action === 'cancel') {
    text = english ? `Transfer ${reference} cancelled. No stock moved.` : `أُلغي التحويل ${reference}. لم تتحرك أي كمية.`;
  }
  return <p className={styles.notice} role="status"><Check size={17} aria-hidden="true" />{text}</p>;
}
