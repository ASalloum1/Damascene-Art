// Pieces of the admin's request board (spec #245), ported from the approved prototype
// (#244, 59788eac): the type and status tags, the request's facts, its product lines,
// photo, contact block, status picker, money summary, the list states, and the actions
// with their busy and error state.
//
// An action whose handler is missing renders disabled. #260 supplies the stage changes,
// accept, reject, close, the execution steps and cancel.
// SEAM(#263) collected amounts. SEAM(#262) the site messages with the customer.

import { useCallback, useState } from 'react';
import {
  AlertTriangle, Boxes, CalendarClock, Check, ImageOff, Mail, MessageSquareText,
  MessagesSquare, Phone, RefreshCw, Sparkles, ZoomIn,
} from 'lucide-react';
import ImageLightbox from '../ImageLightbox.jsx';
import {
  STATUSES, TYPE_META, collectedAmount, customerStatusLabel, daysUntil, deliverySoon, formatDate, formatMoney,
  formatNumber, isOpen, productName, saveErrorText, shortStatusLabel, statusLabel, totalQuantity,
} from './requestsModel.js';
import { customizationLabel, organizationTypeLabel } from './wholesaleFields.js';
import s from './RequestParts.module.css';

export const scopeClass = s.scope;

const pick = (english, ar, en) => (english ? en : ar);

export function TypeTag({ type, english, compact = false }) {
  const Icon = type === 'wholesale' ? Boxes : Sparkles;
  const meta = TYPE_META[type] ?? TYPE_META.custom;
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
const isolate = (text) => `⁨${text}⁩`;

/** One line's product: a catalog product, or what the customer described under «أخرى». */
export function lineName(item, english) {
  const name = productName(item, english);
  if (item.product || item.product_name || !item.description) return name;
  return `${name}: ${item.description}`;
}

/** What is asked for, in one line: the products of every line. */
export function whatLine(request, english) {
  return request.items.map((item) => isolate(lineName(item, english))).join(english ? ', ' : '، ');
}

/** The headline amount: the custom budget, or the wholesale budget with its basis. */
export function budgetText(request, english) {
  if (request.budget && typeof request.budget === 'object') {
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

const telHref = (phone) => `tel:${String(phone).replace(/\s/g, '')}`;

/** Every field the customer sent, for either type. */
export function RequestFacts({ request, english }) {
  const none = <span className={s.none}>{pick(english, 'لم يُحدَّد', 'Not given')}</span>;
  if (request.type === 'wholesale' && request.organization) {
    return (
      <dl className={s.facts}>
        <Fact label={pick(english, 'الجهة', 'Organization')}>
          <bdi>{request.organization.name}</bdi>
          <span className={s.factNote}>{organizationTypeLabel(request.organization.type, english)}</span>
        </Fact>
        <Fact label={pick(english, 'الشخص المسؤول', 'Contact person')}>
          <bdi>{request.contact?.name}</bdi>
          {request.contact?.phone ? <a className={s.factLink} href={telHref(request.contact.phone)} dir="ltr">{request.contact.phone}</a> : null}
        </Fact>
        <Fact label={pick(english, 'موعد التسليم المطلوب', 'Requested delivery')}>
          {request.delivery?.date ? formatDate(request.delivery.date, english) : none}
          {request.delivery?.city ? <span className={s.factNote}><bdi>{request.delivery.city}</bdi></span> : null}
          <DeliveryFlag request={request} english={english} />
        </Fact>
        <Fact label={pick(english, 'الميزانية التقريبية', 'Approximate budget')}>
          {budgetText(request, english) ?? none}
        </Fact>
        {/* Named as the form's step 3 names it (round 4 default 11). */}
        <Fact label={pick(english, 'ملاحظات على الطلب', 'Notes on the request')} wide>
          {request.customizations?.length ? (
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
  // The custom order form sends product lines, a budget and a photo. A request sent with
  // the old single-field form also keeps its category and variants.
  return (
    <dl className={s.facts}>
      <Fact label={pick(english, 'الميزانية', 'Budget')}>{budgetText(request, english) ?? none}</Fact>
      <Fact label={pick(english, 'هاتف الحساب', 'Account phone')}>
        {request.customer.phone ? (
          <a className={s.factLink} href={telHref(request.customer.phone)} dir="ltr">{request.customer.phone}</a>
        ) : none}
      </Fact>
      {request.legacy?.category ? (
        <Fact label={pick(english, 'الفئة', 'Category')}><bdi>{request.legacy.category}</bdi></Fact>
      ) : null}
      {request.legacy?.variants ? (
        <Fact label={pick(english, 'المواصفات', 'Specifications')}><bdi>{request.legacy.variants}</bdi></Fact>
      ) : null}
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
          {request.items.map((item) => {
            const fromCatalog = Boolean(item.product || item.product_name);
            const image = item.product?.image_url;
            let origin = pick(english, 'غير موجود في المتجر', 'Not in the catalog');
            if (item.product) origin = pick(english, 'من المتجر', 'From the catalog');
            else if (item.product_name) origin = pick(english, 'لم يعد في المتجر', 'No longer in the catalog');
            return (
              <tr key={item.position}>
                <td>
                  <span className={s.itemName}>
                    {image ? <img src={image} alt="" className={s.itemThumb} loading="lazy" /> : <span className={s.itemThumb} data-empty="" aria-hidden="true"><Boxes size={14} /></span>}
                    <span>
                      <strong>{fromCatalog ? <bdi>{productName(item, english)}</bdi> : productName(item, english)}</strong>
                      <span className={s.itemMeta}>{origin}</span>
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

/** Reference photo with a zoom button; a broken or missing photo says so. */
export function RequestPhoto({ request, english, size = 'md' }) {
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
  if (broken) {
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

/** Who sent it and how to reach them about this request. */
export function ContactBlock({ request, english, actions, layout = 'stack' }) {
  const conversation = request.support_conversation;
  const busy = actions.busyKey === `contact:${request.key}`;
  const phone = request.contact?.phone ?? request.customer.phone;
  return (
    <div className={s.contact} data-layout={layout}>
      <div className={s.contactWho}>
        <strong>{request.customer.name}</strong>
        {request.customer.email ? (
          <a href={`mailto:${request.customer.email}`} dir="ltr" className={s.factLink}>
            <Mail size={13} aria-hidden="true" />
            {request.customer.email}
          </a>
        ) : null}
        {phone ? (
          <a href={telHref(phone)} dir="ltr" className={s.factLink}>
            <Phone size={13} aria-hidden="true" />
            {phone}
          </a>
        ) : null}
      </div>
      {/* SEAM(#262): opening or starting the site conversation about this request. */}
      {conversation ? (
        <button type="button" className={s.btn} data-tone="secondary" disabled={!actions.openConversation} onClick={() => actions.openConversation?.(request)}>
          <MessagesSquare size={15} aria-hidden="true" />
          {pick(english, `فتح الرسائل مع الزبون (#${conversation.id})`, `Open messages with the customer (#${conversation.id})`)}
          {conversation.unread ? <span className={s.countBadge}>{conversation.unread}</span> : null}
        </button>
      ) : (
        <button type="button" className={s.btn} data-tone="secondary" disabled={busy || !actions.startConversation} onClick={() => actions.startConversation?.(request)}>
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
  const disabled = pending || !actions.changeStatus;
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
            disabled={disabled}
            onClick={() => (request.status === status ? null : actions.changeStatus?.(request, status))}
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
          {actions.errorText}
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
      <bdi>{request.reply}</bdi>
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
 * `<kind>:<request key>` while saving, `errorKey` the request whose last save failed and
 * `errorText` the board's own text for that failure (`saveErrorText`, never the server's).
 * The save actions resolve to true on success, so a dialog knows when to close.
 * `handlers` holds the saves the server supports; an action without one is left out,
 * and its button renders disabled: `setStatus(request, status)`, `accept(request, price)`,
 * `reject(request, reason)`, `close(request, note)`, `advance(request, next)`,
 * `cancel(request, reason)` (#260). SEAM(#263): `recordPayment(request, amount)`, and the
 * collected amount on `advance` to «تم التسليم». SEAM(#262): `openConversation(request)`,
 * `startConversation(request)`.
 * `notify` is the host app's toast.
 */
export function useRequestActions({ handlers = {}, notify, english }) {
  const [busyKey, setBusyKey] = useState(null);
  const [failure, setFailure] = useState(null);

  const run = useCallback(async (kind, request, save, success) => {
    setBusyKey(`${kind}:${request.key}`);
    setFailure(null);
    try {
      await save();
      notify?.({ type: 'success', message: success });
      return true;
    } catch (error) {
      console.error('useRequestActions.run: save failed', { kind, requestId: request.id, status: error?.status, code: error?.body?.code });
      const text = saveErrorText(error, english);
      setFailure({ key: request.key, text });
      notify?.({ type: 'error', message: text });
      return false;
    } finally {
      setBusyKey(null);
    }
  }, [notify, english]);

  const { setStatus, accept, reject, close, advance, cancel, recordPayment, openConversation, startConversation } = handlers;
  const actions = { busyKey, errorKey: failure?.key ?? null, errorText: failure?.text ?? null };

  if (setStatus) {
    actions.changeStatus = (request, status) => run(
      'status',
      request,
      () => setStatus(request, status),
      pick(english, `أصبحت حالة الطلب: ${statusLabel(status, false)}`, `Status changed to ${statusLabel(status, true)}`),
    );
  }
  if (accept) {
    actions.accept = (request, price) => run(
      'decision',
      request,
      () => accept(request, price),
      pick(english, `قُبل الطلب بسعر ${formatMoney(price, false)}، وأصبح «قيد التجهيز».`, `Accepted at ${formatMoney(price, true)}; the request is now Preparing.`),
    );
  }
  if (reject) {
    actions.reject = (request, reason) => run(
      'decision',
      request,
      () => reject(request, reason),
      pick(english, 'رُفض الطلب، وانتقل إلى السجلّ.', 'Rejected; the request moved to the log.'),
    );
  }
  if (close) {
    actions.close = (request, note) => run(
      'decision',
      request,
      () => close(request, note),
      pick(english, 'أُغلق الطلب، وانتقل إلى السجلّ.', 'Closed; the request moved to the log.'),
    );
  }
  if (advance) {
    actions.advance = (request, next) => run(
      'status',
      request,
      () => advance(request, next),
      next === 'completed'
        ? pick(english, 'سُلّم الطلب، وانتقل إلى السجلّ.', 'Delivered; the request moved to the log.')
        : pick(english, `أصبحت حالة الطلب: ${statusLabel(next, false)}`, `Status changed to ${statusLabel(next, true)}`),
    );
  }
  if (cancel) {
    actions.cancel = (request, reason) => run(
      'decision',
      request,
      () => cancel(request, reason),
      pick(english, 'أُلغي الطلب، وانتقل إلى السجلّ.', 'Cancelled; the request moved to the log.'),
    );
  }
  if (recordPayment) {
    actions.recordPayment = (request, amount) => run(
      'payment',
      request,
      () => recordPayment(request, amount),
      pick(english, `سُجّل مبلغ محصّل: ${formatMoney(amount, false)}`, `Collected amount recorded: ${formatMoney(amount, true)}`),
    );
  }
  if (openConversation) actions.openConversation = openConversation;
  if (startConversation) actions.startConversation = startConversation;
  /** «الرسائل»: opens the linked conversation, or starts one. */
  const messages = (request) => (request.support_conversation ? actions.openConversation : actions.startConversation);
  actions.messagesFor = messages;
  return actions;
}
