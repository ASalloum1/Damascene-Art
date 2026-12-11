// PROTOTYPE ONLY (#244). Pieces the board and the log share: the type and status
// tags, the request's facts (custom or wholesale), its product lines, photo, contact
// block, status picker, money summary, the list states, and the actions (stage change,
// accept, reject, execution step, collected amount, contact) with their busy and error
// state. Each variant arranges them in its own layout.

import { useCallback, useState } from 'react';
import {
  AlertTriangle, Boxes, CalendarClock, Check, FlaskConical, ImageOff, Mail, MessageSquareText,
  MessagesSquare, Phone, RefreshCw, Sparkles, ZoomIn,
} from 'lucide-react';
import ImageLightbox from '../ImageLightbox.jsx';
import {
  STATUSES, TYPE_META, collectedAmount, customerStatusLabel, daysUntil, deliverySoon, formatDate, formatMoney,
  formatNumber, isOpen, shortStatusLabel, statusLabel,
} from './requestsModel.js';
import {
  customizationLabel, organizationTypeLabel, productName, standInProduct, totalQuantity,
} from './wholesaleFields.js';
import s from './RequestParts.module.css';

export const scopeClass = s.scope;

const pick = (english, ar, en) => (english ? en : ar);

export function TypeTag({ type, english, compact = false }) {
  const Icon = type === 'wholesale' ? Boxes : Sparkles;
  const meta = TYPE_META[type];
  return (
    <span className={s.typeTag} data-type={type}>
      <Icon size={compact ? 12 : 14} aria-hidden="true" />
      {compact ? meta.short[english ? 'en' : 'ar'] : meta[english ? 'en' : 'ar']}
    </span>
  );
}

export function StatusPill({ status, english, short = false }) {
  return <span className={s.statusPill} data-status={status}>{short ? shortStatusLabel(status, english) : statusLabel(status, english)}</span>;
}

/** What the customer's «طلباتي» shows for this request, so the admin knows what they see. */
export function CustomerSees({ request, english }) {
  return (
    <span className={s.customerSees}>
      {pick(english, 'يراه الزبون في «طلباتي»:', 'The customer sees in My orders:')}
      {' '}
      <strong>{customerStatusLabel(request, english)}</strong>
    </span>
  );
}

export function UnreadDot({ english }) {
  return <span className={s.unreadDot} role="img" aria-label={pick(english, 'غير مقروء', 'Unread')} />;
}

export function DeliveryFlag({ request, english }) {
  if (!deliverySoon(request)) return null;
  const days = daysUntil(request.delivery.date);
  let arabic = `التسليم بعد ${days} يوماً`;
  if (days === 0) arabic = 'التسليم اليوم';
  else if (days === 1) arabic = 'التسليم غداً';
  else if (days === 2) arabic = 'التسليم بعد يومين';
  else if (days <= 10) arabic = `التسليم بعد ${days} أيام`;
  const text = days < 0
    ? pick(english, 'فات موعد التسليم', 'Delivery date passed')
    : pick(english, arabic, `Delivery in ${days} day${days === 1 ? '' : 's'}`);
  return (
    <span className={days <= 7 ? `${s.deliveryFlag} ${s.deliveryUrgent}` : s.deliveryFlag}>
      <CalendarClock size={13} aria-hidden="true" />
      {text}
    </span>
  );
}

/** Isolates customer-entered text so an Arabic name does not reorder an English line, or the reverse. */
const isolate = (text) => `\u2068${text}\u2069`;

/** One line's product: a catalog product in the interface language, or what the customer described under «أخرى». */
export function lineName(item, english) {
  return item.product_id ? productName(item.product_id, english) : `${productName(null, english)}: ${item.description}`;
}

/** What is asked for, in one line: the products of every line. */
export function whatLine(request, english) {
  return request.items.map((item) => isolate(lineName(item, english))).join(english ? ', ' : '، ');
}

/** One-line summary (round 1's list rows; the unreferenced variant A still uses it). */
export function requestSummary(request, english) {
  if (request.type_key !== 'wholesale') return whatLine(request, english);
  const quantity = formatNumber(totalQuantity(request.items), english);
  const lines = request.items.length;
  const arabicLines = lines === 1 ? 'بند واحد' : lines === 2 ? 'بندان' : `${lines} بنود`;
  const organization = isolate(request.organization.name);
  return pick(
    english,
    `${organization} · الكمية ${quantity} · ${arabicLines}`,
    `${organization} · ${quantity} items · ${lines} line${lines === 1 ? '' : 's'}`,
  );
}

/** The headline amount: the custom budget, or the wholesale budget with its basis. */
export function budgetText(request, english) {
  if (request.type_key === 'wholesale') {
    if (!request.budget) return null;
    const amount = formatMoney(request.budget.amount, english);
    return request.budget.basis === 'unit' ? pick(english, `${amount} للمنتج`, `${amount} per item`) : amount;
  }
  return formatMoney(request.budget, english);
}

function Fact({ label, children, wide = false }) {
  return (
    <div className={s.fact} data-wide={wide ? '' : undefined}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Every field the customer sent, for either type. */
export function RequestFacts({ request, english }) {
  const none = <span className={s.none}>{pick(english, 'لم يُحدَّد', 'Not given')}</span>;
  if (request.type_key === 'wholesale') {
    return (
      <dl className={s.facts}>
        <Fact label={pick(english, 'الجهة', 'Organization')}>
          <bdi>{request.organization.name}</bdi>
          <span className={s.factNote}>{organizationTypeLabel(request.organization.type, english)}</span>
        </Fact>
        <Fact label={pick(english, 'الشخص المسؤول', 'Contact person')}>
          <bdi>{request.contact.name}</bdi>
          <a className={s.factLink} href={`tel:${request.contact.phone.replace(/\s/g, '')}`} dir="ltr">{request.contact.phone}</a>
        </Fact>
        <Fact label={pick(english, 'موعد التسليم المطلوب', 'Requested delivery')}>
          {formatDate(request.delivery.date, english)}
          <span className={s.factNote}><bdi>{request.delivery.city}</bdi></span>
          <DeliveryFlag request={request} english={english} />
        </Fact>
        <Fact label={pick(english, 'الميزانية التقريبية', 'Approximate budget')}>
          {budgetText(request, english) ?? none}
        </Fact>
        <Fact label={pick(english, 'التخصيص', 'Customization')} wide>
          {request.customizations.length ? (
            <span className={s.chips}>
              {request.customizations.map((value) => <span key={value} className={s.chip}>{customizationLabel(value, english)}</span>)}
            </span>
          ) : none}
        </Fact>
        <Fact label={pick(english, 'ملاحظات الزبون', 'Customer notes')} wide>
          {request.notes ? <p className={s.prose}><bdi>{request.notes}</bdi></p> : none}
        </Fact>
      </dl>
    );
  }
  // The custom order form (round 2) sends product lines like wholesale, a budget and a photo.
  return (
    <dl className={s.facts}>
      <Fact label={pick(english, 'الميزانية', 'Budget')}>{budgetText(request, english) ?? none}</Fact>
      <Fact label={pick(english, 'هاتف الحساب', 'Account phone')}>
        {request.customer.phone ? (
          <a className={s.factLink} href={`tel:${request.customer.phone.replace(/\s/g, '')}`} dir="ltr">{request.customer.phone}</a>
        ) : none}
      </Fact>
    </dl>
  );
}

/** The product lines of either type: a catalog product or «أخرى», what the customer wrote, and the quantity. */
export function RequestItems({ request, english }) {
  const total = totalQuantity(request.items);
  return (
    <div className={s.itemsWrap}>
      <table className={s.items}>
        <caption className={s.srOnly}>{pick(english, 'المنتجات المطلوبة', 'Requested products')}</caption>
        <thead>
          <tr>
            <th scope="col">{pick(english, 'المنتج', 'Product')}</th>
            <th scope="col" className={s.num}>{pick(english, 'الكمية', 'Quantity')}</th>
          </tr>
        </thead>
        <tbody>
          {request.items.map((item, index) => {
            const product = item.product_id ? standInProduct(item.product_id) : null;
            return (
              // Lines have no id of their own in the proposal; their order is stable.
              <tr key={index}>
                <td>
                  <span className={s.itemName}>
                    {product ? <img src={product.image} alt="" className={s.itemThumb} loading="lazy" /> : <span className={s.itemThumb} data-empty="" aria-hidden="true"><Boxes size={14} /></span>}
                    <span>
                      <strong>{productName(product, english)}</strong>
                      <span className={s.itemMeta}>
                        {product ? pick(english, 'من المتجر', 'From the catalog') : pick(english, 'غير موجود في المتجر', 'Not in the catalog')}
                      </span>
                      {item.description ? <span className={s.itemNote}><bdi>{item.description}</bdi></span> : null}
                    </span>
                  </span>
                </td>
                <td className={s.num}>{formatNumber(item.quantity, english)}</td>
              </tr>
            );
          })}
        </tbody>
        {request.items.length > 1 ? (
          <tfoot>
            <tr>
              <th scope="row">{pick(english, 'المجموع', 'Total')}</th>
              <td className={s.num}>{formatNumber(total, english)}</td>
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}

/** Round 1's name, still used by the unreferenced variants A and B. */
export const WholesaleItems = RequestItems;

/** Reference photo with a zoom button; a broken or missing photo says so. */
export function RequestPhoto({ request, english, forceError = false, size = 'md' }) {
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  if (!request.photo) {
    return (
      <div className={s.photoEmpty} data-size={size}>
        <ImageOff size={18} aria-hidden="true" />
        <span>{pick(english, 'لم يرفق الزبون صورة', 'No photo attached')}</span>
      </div>
    );
  }
  if (broken || forceError) {
    return (
      <div className={s.photoEmpty} data-size={size} data-error="" role="status">
        <AlertTriangle size={18} aria-hidden="true" />
        <span>{pick(english, 'تعذّر تحميل الصورة المرفقة. حدّث الصفحة أو افتحها لاحقاً.', 'The attached photo did not load. Refresh or try again later.')}</span>
      </div>
    );
  }
  const alt = pick(english, `صورة مرجعية أرفقها ${request.customer.name}`, `Reference photo from ${request.customer.name}`);
  return (
    <>
      <button type="button" className={s.photo} data-size={size} onClick={() => setOpen(true)} aria-label={pick(english, 'تكبير الصورة المرجعية', 'Enlarge the reference photo')}>
        <img src={request.photo} alt={alt} onError={() => setBroken(true)} loading="lazy" />
        <span className={s.photoZoom} aria-hidden="true"><ZoomIn size={16} /></span>
      </button>
      {open ? (
        <ImageLightbox src={request.photo} alt={alt} title={pick(english, 'الصورة المرجعية', 'Reference photo')} english={english} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** Who sent it and how to reach them about this request (#60: a linked support conversation). */
export function ContactBlock({ request, english, actions, layout = 'stack' }) {
  const conversation = request.support_conversation;
  const busy = actions.busyKey === `contact:${request.key}`;
  const phone = request.contact?.phone ?? request.customer.phone;
  return (
    <div className={s.contact} data-layout={layout}>
      <div className={s.contactWho}>
        <strong>{request.customer.name}</strong>
        <a href={`mailto:${request.customer.email}`} dir="ltr" className={s.factLink}>
          <Mail size={13} aria-hidden="true" />
          {request.customer.email}
        </a>
        {phone ? (
          <a href={`tel:${phone.replace(/\s/g, '')}`} dir="ltr" className={s.factLink}>
            <Phone size={13} aria-hidden="true" />
            {phone}
          </a>
        ) : null}
      </div>
      {conversation ? (
        <button type="button" className={s.btn} data-tone="secondary" onClick={() => actions.openConversation(request)}>
          <MessagesSquare size={15} aria-hidden="true" />
          {pick(english, `فتح الرسائل مع الزبون (#${conversation.id})`, `Open messages with the customer (#${conversation.id})`)}
          {conversation.unread ? <span className={s.countBadge}>{conversation.unread}</span> : null}
        </button>
      ) : (
        <button type="button" className={s.btn} data-tone="secondary" disabled={busy} onClick={() => actions.startConversation(request)}>
          <MessageSquareText size={15} aria-hidden="true" />
          {busy ? pick(english, 'جارٍ البدء...', 'Starting...') : pick(english, 'مراسلة الزبون من رسائل الموقع', 'Message the customer on the site')}
        </button>
      )}
    </div>
  );
}

/** The stages before the decision as one radio group; the change saves at once. Decided requests have none. */
export function StatusPicker({ request, english, actions, label = true }) {
  if (!isOpen(request)) return null;
  const pending = actions.busyKey === `status:${request.key}`;
  const error = actions.errorKey === request.key;
  return (
    <div className={s.statusPicker}>
      <div role="radiogroup" aria-label={pick(english, 'حالة الطلب', 'Request status')} className={s.segments} aria-busy={pending}>
        {label ? <span className={s.segmentsLabel} aria-hidden="true">{pick(english, 'الحالة', 'Status')}</span> : null}
        {STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            role="radio"
            aria-checked={request.status === status}
            data-status={status}
            disabled={pending}
            onClick={() => (request.status === status ? null : actions.changeStatus(request, status))}
          >
            {request.status === status ? <Check size={13} aria-hidden="true" /> : null}
            {shortStatusLabel(status, english)}
          </button>
        ))}
      </div>
      {pending ? <span className={s.saving} role="status">{pick(english, 'جارٍ الحفظ...', 'Saving...')}</span> : null}
      {error ? (
        <p className={s.inlineError} role="alert">
          <AlertTriangle size={14} aria-hidden="true" />
          {pick(english, 'لم تُحفظ الحالة. تحقق من الاتصال ثم أعد المحاولة.', 'The status was not saved. Check the connection and try again.')}
        </p>
      ) : null}
    </div>
  );
}

export function ReplyNote({ request, english }) {
  if (!request.reply) return null;
  return (
    <p className={s.replyNote}>
      <strong>{pick(english, 'آخر رد مسجّل:', 'Last recorded reply:')}</strong>
      {' '}
      {request.reply}
    </p>
  );
}

/** Loading skeleton, a first-time empty state that explains the list, or a load error. */
export function ListState({ status, english, onRetry, rows = 5 }) {
  if (status === 'loading') {
    return (
      <div className={s.skeleton} role="status" aria-label={pick(english, 'جارٍ تحميل الطلبات', 'Loading requests')}>
        {Array.from({ length: rows }, (_, index) => <span key={index} className={s.skeletonRow} />)}
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className={s.stateBox} role="alert">
        <AlertTriangle size={28} aria-hidden="true" className={s.stateIconDanger} />
        <h3>{pick(english, 'تعذّر تحميل الطلبات', 'The requests did not load')}</h3>
        <p>{pick(english, 'تحقق من الاتصال ثم أعد المحاولة. لم يتغير أي طلب.', 'Check the connection and try again. No request was changed.')}</p>
        <button type="button" className={s.btn} data-tone="primary" onClick={onRetry}>
          <RefreshCw size={15} aria-hidden="true" />
          {pick(english, 'إعادة المحاولة', 'Try again')}
        </button>
      </div>
    );
  }
  return (
    <div className={s.stateBox}>
      <Boxes size={28} aria-hidden="true" className={s.stateIcon} />
      <h3>{pick(english, 'لا توجد طلبات مخصصة أو طلبات جملة بعد', 'No custom or wholesale requests yet')}</h3>
      <p>
        {pick(
          english,
          'حين يرسل زبون طلباً مخصصاً أو طلب جملة من الموقع يظهر هنا، ويصلك إشعار يفتحه مباشرة.',
          'When a customer sends a custom or wholesale request from the site it appears here, and a notification opens it directly.',
        )}
      </p>
    </div>
  );
}

/** «لا نتائج» for filters that match nothing, with a way out. */
export function NoMatches({ english, onClear }) {
  return (
    <div className={s.stateBox} data-compact="">
      <p>{pick(english, 'لا طلبات تطابق هذه الفلاتر.', 'No requests match these filters.')}</p>
      <button type="button" className={s.btn} data-tone="secondary" onClick={onClear}>{pick(english, 'مسح الفلاتر', 'Clear filters')}</button>
    </div>
  );
}

export function PrototypeNote({ english }) {
  return (
    <p className={s.prototypeNote}>
      <FlaskConical size={14} aria-hidden="true" />
      {pick(
        english,
        'نموذج أولي: طلبات تجريبية. لا يُحفظ أي تغيير، ولا تُفتح محادثة حقيقية.',
        'Prototype: stand-in requests. Nothing is saved and no real conversation opens.',
      )}
    </p>
  );
}

/** The agreed price, what was collected so far and what is left, with every collected amount. */
export function MoneySummary({ request, english, compact = false }) {
  const price = request.decision?.price ?? 0;
  const collected = collectedAmount(request);
  const left = Math.max(0, price - collected);
  const payments = request.payments ?? [];
  return (
    <div className={s.money} data-compact={compact ? '' : undefined}>
      <dl className={s.moneyFigures}>
        <div><dt>{pick(english, 'السعر المتفق عليه', 'Agreed price')}</dt><dd>{formatMoney(price, english)}</dd></div>
        <div><dt>{pick(english, 'المحصّل', 'Collected')}</dt><dd data-tone="success">{formatMoney(collected, english)}</dd></div>
        <div><dt>{pick(english, 'المتبقي', 'Left to collect')}</dt><dd data-tone={left ? 'warning' : undefined}>{formatMoney(left, english)}</dd></div>
      </dl>
      {!compact && payments.length ? (
        <ul className={s.payments}>
          {payments.map((payment) => (
            <li key={payment.at}>
              <span>{formatDate(payment.at, english, true)}</span>
              <strong>{formatMoney(payment.amount, english)}</strong>
            </li>
          ))}
        </ul>
      ) : null}
      {!compact && !payments.length ? <p className={s.none}>{pick(english, 'لم يُسجَّل أي مبلغ بعد.', 'No amount recorded yet.')}</p> : null}
    </div>
  );
}

/**
 * Every action on a request, with its busy and error state: `busyKey` is
 * `<kind>:<request key>` while saving, `errorKey` the request whose last save failed.
 * The save actions resolve to true on success, so a dialog knows when to close.
 * `notify` is the host app's toast.
 */
export function useRequestActions({ store, notify, english }) {
  const [busyKey, setBusyKey] = useState(null);
  const [errorKey, setErrorKey] = useState(null);

  const run = useCallback(async (kind, request, save, success) => {
    setBusyKey(`${kind}:${request.key}`);
    setErrorKey(null);
    try {
      await save();
      notify?.({ type: 'success', message: success });
      return true;
    } catch {
      setErrorKey(request.key);
      notify?.({ type: 'error', message: pick(english, 'لم يُحفظ التغيير. تحقق من الاتصال ثم أعد المحاولة.', 'The change was not saved. Check the connection and try again.') });
      return false;
    } finally {
      setBusyKey(null);
    }
  }, [notify, english]);

  const changeStatus = useCallback((request, status) => run(
    'status',
    request,
    () => store.setStatus(request.key, status),
    pick(english, `أصبحت حالة الطلب: ${statusLabel(status, false)}`, `Status changed to ${statusLabel(status, true)}`),
  ), [run, store, english]);

  const accept = useCallback((request, price) => run(
    'decision',
    request,
    () => store.accept(request.key, price),
    pick(
      english,
      `قُبل الطلب بسعر ${formatMoney(price, false)}، وأصبح «قيد التجهيز».`,
      `Accepted at ${formatMoney(price, true)}; the request is now Preparing.`,
    ),
  ), [run, store, english]);

  const reject = useCallback((request, reason) => run(
    'decision',
    request,
    () => store.reject(request.key, reason),
    pick(english, 'رُفض الطلب، وانتقل إلى السجلّ.', 'Rejected; the request moved to the log.'),
  ), [run, store, english]);

  const advance = useCallback((request, next) => run(
    'status',
    request,
    () => store.advance(request.key),
    next === 'completed'
      ? pick(english, 'سُلّم الطلب، وانتقل إلى السجلّ.', 'Delivered; the request moved to the log.')
      : pick(english, `أصبحت حالة الطلب: ${statusLabel(next, false)}`, `Status changed to ${statusLabel(next, true)}`),
  ), [run, store, english]);

  const recordPayment = useCallback((request, amount) => run(
    'payment',
    request,
    () => store.recordPayment(request.key, amount),
    pick(english, `سُجّل مبلغ محصّل: ${formatMoney(amount, false)}`, `Collected amount recorded: ${formatMoney(amount, true)}`),
  ), [run, store, english]);

  // The real page opens Messages on the support tab: onNavigate('messages', { tab: 'support', conversationId }).
  const openConversation = useCallback((request) => {
    notify?.({
      type: 'info',
      message: pick(
        english,
        `نموذج أولي: هنا تُفتح صفحة الرسائل على محادثة الموقع #${request.support_conversation.id} مع الزبون.`,
        `Prototype: Messages would open on the site conversation #${request.support_conversation.id} with the customer.`,
      ),
    });
  }, [notify, english]);

  // The real action starts a support conversation linked to the request (linked_type special_order or wholesale).
  const startConversation = useCallback(async (request) => {
    setBusyKey(`contact:${request.key}`);
    try {
      const id = await store.startConversation(request.key);
      notify?.({
        type: 'success',
        message: pick(
          english,
          `نموذج أولي: بدأت محادثة #${id} مع الزبون عن هذا الطلب، ويراها في رسائل حسابه.`,
          `Prototype: conversation #${id} started with the customer about this request; they see it in their account messages.`,
        ),
      });
    } finally {
      setBusyKey(null);
    }
  }, [store, notify, english]);

  /** «الرسائل»: opens the linked conversation, or starts one. */
  const messages = useCallback((request) => (
    request.support_conversation ? openConversation(request) : startConversation(request)
  ), [openConversation, startConversation]);

  return {
    busyKey, errorKey, changeStatus, accept, reject, advance, recordPayment, openConversation, startConversation, messages,
  };
}

/** The data state a variant shows: forced from the bar, else ready (or no requests at all). */
export function listStatus(state, list) {
  if (state === 'list-loading') return 'loading';
  if (state === 'list-error') return 'error';
  if (state === 'list-empty' || list.length === 0) return 'empty';
  return 'ready';
}
