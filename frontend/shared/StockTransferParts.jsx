// The words and the route of a stock transfer (#130, #243, #404), for the list, the panel and the messages of both apps.
import { CheckCircle2, MapPin, Package, Truck } from 'lucide-react';
import { countWords } from './countWords.mjs';
import { dateTimeText } from './staffDateTime.mjs';
import { storeDisplayName } from './storeDisplayName.mjs';
import Badge from './ui/Badge.jsx';
import './approvedRestockTheme.css';
import styles from './stockTransfers.module.css';

const STATUS = {
  awaiting_sender: { ar: 'بانتظار تأكيد المرسل', en: 'Awaiting Sender', variant: 'warning' },
  in_transit: { ar: 'بالطريق', en: 'In Transit', variant: 'info' },
  shortage: { ar: 'نقص قيد التحقق', en: 'Shortage Under Review', variant: 'danger' },
  received: { ar: 'اكتمل الاستلام', en: 'Received', variant: 'success' },
  resolved: { ar: 'أُغلقت المتابعة', en: 'Follow-up Closed', variant: 'success' },
  cancelled: { ar: 'أُلغي التحويل', en: 'Cancelled', variant: 'default' },
};

export function TransferStatus({ transfer, english = false }) {
  const status = STATUS[transfer.status] ?? STATUS.awaiting_sender;
  return <Badge variant={status.variant} text={english ? status.en : status.ar} />;
}

/** A quantity of pieces: «قطعتان», «3 قطع», "1 piece". `options` are those of countWords(). */
export function transferQty(value, english = false, options) {
  return countWords('piece', value, english ? 'en' : 'ar', options);
}

/** What is wrong with a quantity that must lie between 1 and `maximum`, or null. */
export function quantityProblem(value, maximum, english = false) {
  const count = Number(value);
  if (Number.isInteger(count) && count >= 1 && count <= maximum) return null;
  return english ? `Enter a whole number between 1 and ${maximum}.` : `أدخل عدداً صحيحاً بين 1 و${maximum}.`;
}

/** A date and time in the store's time zone; an event without one shows nothing. */
export function transferTime(value, english = false) {
  return value ? dateTimeText(value, english) : '';
}

/** The person who acts for a location, as the prototype names them. */
export function actualActor(location, english = false) {
  if (location?.kind === 'online') return english ? 'the online manager' : 'مدير المتجر الإلكتروني';
  if (location?.kind === 'warehouse') return english ? 'the stores manager' : 'مدير المتاجر';
  const name = <bdi>{location?.name}</bdi>;
  return english ? <>the manager of {name}</> : <>مدير متجر {name}</>;
}

const PARTS = { received: ['وصل', 'received'], missing: ['ناقص', 'missing'], found: ['وُجد', 'found'], lost: ['فُقد', 'lost'] };

/** «وصل 4، ناقص 2» / "4 received, 2 missing". `parts` come from `transferParts`. */
export function partsText(parts, english = false) {
  return parts.map(([key, quantity]) => (english ? `${quantity} ${PARTS[key][1]}` : `${PARTS[key][0]} ${quantity}`)).join(english ? ', ' : '، ');
}

/** From where to where, and where the pieces are now. */
export function TransferRoute({ transfer, english = false }) {
  const { status, never_left: neverLeft } = transfer;
  // A cancelled transfer never left its sender, so its marker stays at the source.
  const current = neverLeft || status === 'awaiting_sender' || status === 'cancelled' ? 0 : status === 'in_transit' ? 1 : 2;
  const transitCaption = english
    ? { awaiting_sender: 'Awaiting confirmation', in_transit: 'Reserved in transit', shortage: 'Under verification', received: 'Transfer complete', resolved: 'Follow-up closed', cancelled: 'Cancelled before dispatch' }[status]
    : { awaiting_sender: 'بانتظار التأكيد', in_transit: 'الكمية محجوزة', shortage: 'قيد التحقق', received: 'اكتمل النقل', resolved: 'أُغلقت المتابعة', cancelled: 'أُلغي قبل الإرسال' }[status];
  const receiverCaption = status === 'received' || status === 'resolved'
    ? (english ? 'Received' : 'استُلم')
    : status === 'cancelled'
      ? (english ? 'Will not arrive' : 'لن يصل')
      : status === 'shortage'
        ? (english ? 'Partially received, remainder under review' : 'وصل جزء، والباقي قيد التحقق')
        : (english ? 'Awaiting receipt' : 'بانتظار الاستلام');
  // The place did not have these pieces of an order. Its order may wait for them or go on without them.
  const stayed = english
    ? [status === 'shortage' ? 'Under verification' : 'Follow-up closed', 'Not sent', transfer.order_waits && status === 'shortage' ? 'The order waits for them' : 'The order does not wait for them']
    : [status === 'shortage' ? 'قيد التحقق' : 'أُغلقت المتابعة', 'لم تُرسل', transfer.order_waits && status === 'shortage' ? 'الطلب بانتظارها' : 'الطلب لا ينتظرها'];
  const captions = neverLeft ? stayed : [english ? 'Held at source' : 'محجوز في المصدر', transitCaption, receiverCaption];
  const steps = [
    { title: <bdi>{storeDisplayName(transfer.from, english)}</bdi>, caption: captions[0], Icon: Package },
    { title: english ? 'Transit' : 'النقل', caption: captions[1], Icon: Truck },
    { title: <bdi>{storeDisplayName(transfer.to, english)}</bdi>, caption: captions[2], Icon: MapPin },
  ];
  return (
    <ol className={styles.route} aria-label={english ? `Route for ${transfer.product_name}` : `مسار ${transfer.product_name}`}>
      {steps.map(({ title, caption, Icon }, index) => {
        // Once they are found or written off, nothing of the shortage stands at its place any more.
        const active = index === current && !(neverLeft && status === 'resolved');
        const passed = !active && (neverLeft ? index === current : status === 'received' || status === 'resolved' || index < current);
        const Mark = passed ? CheckCircle2 : Icon;
        return (
          <li key={index} data-reached={index <= current || undefined} aria-current={active ? 'step' : undefined}>
            <span className={styles.mark}><Mark size={18} strokeWidth={1.75} aria-hidden="true" /></span>
            <strong>{title}</strong>
            <span>{caption}</span>
            {active ? <em>{english ? 'Here now' : 'هنا الآن'}</em> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Who has to act now, when it is not the reader. */
export function waitingText(transfer, english = false) {
  if (transfer.status === 'cancelled') {
    return english ? 'Cancelled before dispatch. No stock moved.' : 'أُلغي التحويل قبل الإرسال، ولم تتحرك أي كمية.';
  }
  if (transfer.status === 'awaiting_sender') {
    return english ? <>Waiting for {actualActor(transfer.from, true)} to confirm dispatch.</> : <>بانتظار {actualActor(transfer.from)} لتأكيد الإرسال.</>;
  }
  // The pieces that were found wait for the approval that frees them; counting cannot go on without it.
  if (transfer.status === 'shortage' && transfer.receivable_quantity < transfer.outstanding_quantity) {
    return english ? 'Waiting for the stores manager to approve what was found.' : 'بانتظار مدير المتاجر ليعتمد ما وُجد.';
  }
  if (transfer.status === 'shortage') {
    return english ? <>Waiting for {actualActor(transfer.from, true)} to look for what is missing.</> : <>بانتظار {actualActor(transfer.from)} ليبحث عن الناقص.</>;
  }
  if (transfer.status === 'in_transit') {
    return english ? <>Waiting for {actualActor(transfer.to, true)} to count the shipment.</> : <>بانتظار {actualActor(transfer.to)} ليعدّ الشحنة.</>;
  }
  if (transfer.never_left) return english ? 'The shortage was settled after the check.' : 'سُوّي النقص بعد التحقق.';
  return english ? 'Receipt confirmed after count.' : 'الاستلام مؤكّد بعد العدّ.';
}

/** One movement-history line: who did what, with its quantity after a verb or a preposition. */
export function transferEventText(event, english = false) {
  const qty = transferQty(event.quantity, english, { afterPreposition: true });
  switch (event.type) {
    case 'shipped': return english ? 'Confirmed dispatch' : 'أكد الإرسال';
    case 'receipt': return english ? `Confirmed receipt of ${qty}` : `أكد استلام ${qty}`;
    case 'receipt_for_order': return english ? `Confirmed receipt of ${qty} for the customer's order` : `أكد استلام ${qty} لطلب العميل`;
    case 'shortage_reported': return (
      <>
        {english ? `Reported ${qty} missing` : `أبلغ عن نقص ${qty}`}
        {event.reason ? <>: <bdi>{event.reason}</bdi></> : null}
      </>
    );
    case 'found_for_order': return english ? `Returned ${qty} to the order` : `أعاد ${qty} إلى الطلب`;
    case 'found_reported': return english ? `Reported ${qty} as found` : `أبلغ عن العثور على ${qty}`;
    case 'found_released': return english ? `Released ${qty}` : `اعتمد فك ${qty}`;
    case 'lost': return english ? <>Recorded a loss: <bdi>{event.reason || ''}</bdi></> : <>سجل فاقدًا: <bdi>{event.reason || ''}</bdi></>;
    case 'cancelled': return english ? 'Cancelled the transfer' : 'ألغى التحويل';
    default: return english ? 'Created the transfer' : 'أنشأ التحويل';
  }
}

/** What the places of the reader hold of the chosen product: every place for the stores manager, else only their own. */
export function TransferBalances({ productName, rows, locations, allLocations, english = false }) {
  const qty = (value) => transferQty(value, english);
  return (
    <section className={styles.balance} aria-label={english ? 'Selected product balances' : 'أرصدة المنتج المختار'}>
      <h3>{english ? <><bdi>{productName}</bdi> Stock</> : <>رصيد <bdi>{productName}</bdi></>}</h3>
      {allLocations ? null : <p>{english ? 'Only your site balance is shown.' : 'المعروض رصيد موقعك فقط. أسماء الوجهات لا تكشف أرصدتها.'}</p>}
      <ul>
        {rows.map((row) => (
          <li key={row.store_id}>
            <span><bdi>{storeDisplayName(locations.find((site) => site.id === row.store_id) ?? row, english)}</bdi></span>
            <strong>{qty(row.quantity)}</strong>
            {/* Said only where some of them cannot be sent. */}
            {row.available_quantity === row.quantity ? null : <small>{english ? 'Available:' : 'المتاح للتحويل'} {qty(row.available_quantity)}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}
