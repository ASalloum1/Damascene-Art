// Pieces of the admin's request board (spec #245): the type and status tags, the request's
// facts, its product lines, photo, contact block, the list states, and the actions with
// their busy and error state. An action whose handler is missing renders disabled.
// Round 4 (#244): no stage picker; the follow-up stages move by themselves on the server.

import { Fragment, useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertTriangle, Boxes, CalendarClock, ImageOff, Mail, MessageSquareText,
  MessagesSquare, Phone, Sparkles, Wrench, ZoomIn,
} from 'lucide-react';
import ImageLightbox from '../ImageLightbox.jsx';
import LoadFailure from '../LoadFailure.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import {
  TYPE_META, customerStatusLabel, daysUntil, deliverySoon, formatDate, formatMoney, formatNumber, productName,
  requestKind, requestReference, saveErrorText, statusLabel, totalQuantity,
} from './requestsModel.js';
import { useRestorationVariant } from './restoration/variant.js';
import { customizationLabel, organizationTypeLabel } from './wholesaleFields.js';
import s from './RequestParts.module.css';

export const scopeClass = s.scope;

const pick = (english, ar, en) => (english ? en : ar);

const MARK_ICONS = { wholesale: Boxes, restoration: Wrench };

export function TypeTag({ type, english, compact = false }) {
  // Option A of #415 leaves a restoration in the custom order's colours.
  const asCustom = useRestorationVariant() === 'a' && type === 'restoration';
  const mark = asCustom ? 'custom' : type;
  const Icon = MARK_ICONS[mark] ?? Sparkles;
  const meta = TYPE_META[type] ?? TYPE_META.custom;
  return (
    // The pill's colours are keyed by round 3's type names: a custom order is `special_order`.
    <span className={s.typeTag} data-type={MARK_ICONS[mark] ? mark : 'special_order'}>
      <Icon size={compact ? 12 : 14} aria-hidden="true" />
      {compact ? meta.short[english ? 'en' : 'ar'] : meta[english ? 'en' : 'ar']}
    </span>
  );
}

export function StatusPill({ status, english }) {
  return <span className={s.statusPill} data-status={status}>{statusLabel(status, english)}</span>;
}

/** What the customer's «طلباتي» shows for this request, so the admin knows what they see. */
export function CustomerSees({ request, english }) {
  // The customer's label stays «بانتظار الموافقة» before and after the price (owner, 9.2);
  // staff also see whether a price has reached them.
  const priced = request.status === 'awaiting_customer' && request.quote;
  const staffNote = priced
    ? pick(english, '، وقد وصله السعر في الرسائل', ', and has the price in Messages')
    : pick(english, ' (لم يصله سعر بعد)', ' (no price sent yet)');
  return (
    <span className={s.customerSees}>
      {pick(english, 'يراه العميل في «طلباتي»:', 'The customer sees in My orders:')}
      {' '}
      {/* One run of text, so the suffix's comma never starts a line of its own. */}
      <span>
        <strong>{customerStatusLabel(request, english)}</strong>
        {staffNote}
      </span>
    </span>
  );
}

/**
 * Whether a press on a request's main button should count. When a stage change puts a
 * different button in its place (`action`, from `mainAction`), the new one ignores presses for
 * a moment, so a double click cannot run two stages (round-4 test, 13 Dec 2026). A stage
 * change that keeps the same button (opening a «جديد» request) does not pause it.
 */
export function useSettledPress(action, quietMs = 1000) {
  const changedAt = useRef(null);
  // Compared with the button last seen, not "skip the first run": development runs effects twice.
  const seen = useRef(action);
  useLayoutEffect(() => {
    if (seen.current === action) return;
    seen.current = action;
    changedAt.current = performance.now();
  }, [action]);
  return useCallback(() => changedAt.current === null || performance.now() - changedAt.current >= quietMs, [quietMs]);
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
    // Red once overdue, amber within two days, plain before that (round-4 test, 13 Dec 2026).
    <span className={s.deliveryFlag} data-tone={days < 0 ? 'overdue' : days <= 2 ? 'soon' : undefined}>
      <CalendarClock size={13} aria-hidden="true" />
      {text}
    </span>
  );
}

const NO_NOTE = ['لم يكتب العميل ملاحظة', 'The customer wrote no note'];

/**
 * What the customer asks for in one line: the products, or a restoration's note, which has
 * none. Isolate each product and description separately from the list punctuation.
 */
export function whatLine(request, english, Value = 'bdi') {
  if (requestKind(request) === 'restoration') {
    return request.restoration.note ? <Value>{request.restoration.note}</Value> : pick(english, ...NO_NOTE);
  }
  return request.items.map((item, index) => {
    const name = productName(item, english);
    const other = !item.product && !item.product_name && item.description;
    return (
      <Fragment key={item.position}>
        {index > 0 ? (english ? ', ' : '، ') : ''}
        {item.product || item.product_name ? <Value>{name}</Value> : name}
        {other ? <>: <bdi>{item.description}</bdi></> : null}
      </Fragment>
    );
  });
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

/** What the customer wrote with a restoration: it asks for no product, quantity or budget. */
export function RestorationNote({ request, english }) {
  const { note } = request.restoration;
  if (!note) return <p className={`${s.prose} ${s.none}`}>{pick(english, ...NO_NOTE)}</p>;
  return <p className={s.prose} dir="auto">{note}</p>;
}

/** Every field the customer sent, for a custom or a wholesale request. */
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
          {request.contact?.phone ? <a className={s.factLink} href={telHref(request.contact.phone)}><bdi dir="ltr">{request.contact.phone}</bdi></a> : null}
        </Fact>
        <Fact label={pick(english, 'موعد التسليم المطلوب', 'Requested delivery')}>
          {request.delivery?.date ? formatDate(request.delivery.date, english) : none}
          {request.delivery?.city ? <span className={s.factNote}><bdi>{request.delivery.city}</bdi></span> : null}
          <DeliveryFlag request={request} english={english} />
        </Fact>
        <Fact label={pick(english, 'الميزانية التقريبية', 'Approximate budget')}>
          {isolateMoney(budgetText(request, english)) ?? none}
        </Fact>
        {/* Named as the form's step 3 names it (round 4 default 11). */}
        <Fact label={pick(english, 'ملاحظات على الطلب', 'Notes on the request')} wide>
          {request.customizations?.length ? (
            <span className={s.chips}>
              {request.customizations.map((value) => <span key={value} className={s.chip}>{customizationLabel(value, english)}</span>)}
            </span>
          ) : none}
        </Fact>
        <Fact label={pick(english, 'ملاحظات العميل', 'Customer notes')} wide>
          {request.notes ? <p className={s.prose} dir="auto">{request.notes}</p> : none}
        </Fact>
      </dl>
    );
  }
  // The custom order form sends product lines, a budget and a photo. A request sent with
  // the old single-field form also keeps its category and variants. The account phone is in
  // the contact block, not repeated here (owner, round 5).
  return (
    <dl className={s.facts}>
      <Fact label={pick(english, 'الميزانية', 'Budget')}>{isolateMoney(budgetText(request, english)) ?? none}</Fact>
      {request.legacy?.category ? (
        <Fact label={pick(english, 'الفئة', 'Category')}><bdi>{request.legacy.category}</bdi></Fact>
      ) : null}
      {request.legacy?.variants ? (
        <Fact label={pick(english, 'المواصفات', 'Specifications')}><bdi>{request.legacy.variants}</bdi></Fact>
      ) : null}
    </dl>
  );
}

/** The product lines of a custom or a wholesale request: a catalog product or «أخرى», what the customer wrote, and the quantity. */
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
                    {image
                      ? <ItemPicture src={image} name={productName(item, english)} english={english} />
                      : <span className={s.itemThumb} data-empty="" aria-hidden="true"><Boxes size={14} /></span>}
                    <span>
                      <strong>{fromCatalog ? <bdi>{productName(item, english)}</bdi> : productName(item, english)}</strong>
                      <span className={s.itemMeta}>{origin}</span>
                      {item.description ? <span className={s.itemNote} dir="auto">{item.description}</span> : null}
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

/**
 * A requested product's picture, big enough to see, that opens larger (owner, round 5:
 * «صورة لمنتج صغيرة كتير كبرها وحط امكانية الضغط عليها»).
 */
function ItemPicture({ src, name, english }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={s.itemPicture}
        onClick={() => setOpen(true)}
        aria-label={pick(english, `تكبير صورة ${name}`, `Enlarge the picture of ${name}`)}
      >
        <img src={src} alt="" loading="lazy" />
        <span className={s.itemPictureZoom} aria-hidden="true"><ZoomIn size={13} /></span>
      </button>
      {open ? <ImageLightbox src={src} alt={name} title={<bdi>{name}</bdi>} english={english} onClose={() => setOpen(false)} /> : null}
    </>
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
        <span>{pick(english, 'لم يرفق العميل صورة', 'No photo attached')}</span>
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
      {/* Only the name contributes to the group's direction. Keep the links' values isolated. */}
      <div className={s.contactWho} dir="auto">
        <strong>{request.customer.name}</strong>
        {request.customer.email ? (
          <a href={`mailto:${request.customer.email}`} className={s.factLink}>
            <Mail size={13} aria-hidden="true" />
            <bdi dir="ltr">{request.customer.email}</bdi>
          </a>
        ) : null}
        {phone ? (
          <a href={telHref(phone)} className={s.factLink}>
            <Phone size={13} aria-hidden="true" />
            <bdi dir="ltr">{phone}</bdi>
          </a>
        ) : null}
      </div>
      {/* SEAM(#262): opening or starting the site conversation about this request. */}
      {conversation ? (
        <button type="button" className={s.btn} data-tone="secondary" disabled={!actions.openConversation} onClick={() => actions.openConversation?.(request)}>
          <MessagesSquare size={15} aria-hidden="true" />
          {pick(english, 'فتح الرسائل مع العميل', 'Open messages with the customer')}
          {conversation.unread ? <span className={`${s.countBadge} centred-digits`}>{conversation.unread}</span> : null}
        </button>
      ) : (
        <button type="button" className={s.btn} data-tone="secondary" disabled={busy || !actions.startConversation} onClick={() => actions.startConversation?.(request)}>
          <MessageSquareText size={15} aria-hidden="true" />
          {busy ? pick(english, 'جارٍ البدء…', 'Starting…') : pick(english, 'مراسلة العميل من رسائل الموقع', 'Message the customer on the site')}
        </button>
      )}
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
export function ListState({ status, error, english, onRetry, rows = 5 }) {
  if (status === 'loading') {
    return (
      <div className={s.skeleton} role="status" aria-label={pick(english, 'جارٍ تحميل الطلبات', 'Loading requests')}>
        {Array.from({ length: rows }, (_, index) => <span key={index} className={s.skeletonRow} />)}
      </div>
    );
  }
  if (status === 'error') {
    return (
      <LoadFailure
        inPanel
        title={pick(english, 'تعذّر تحميل الطلبات', 'The requests did not load')}
        cause={error ? apiErrorMessage(error, { lang: english ? 'en' : 'ar' }) : undefined}
        onRetry={onRetry}
      />
    );
  }
  return (
    <div className={s.stateBox}>
      <Boxes size={28} aria-hidden="true" className={s.stateIcon} />
      <h2>{pick(english, 'لا توجد طلبات مخصصة أو طلبات جملة بعد', 'No custom or wholesale requests yet')}</h2>
      <p>
        {pick(
          english,
          'حين يرسل عميل طلباً مخصصاً أو طلب جملة من الموقع يظهر هنا، ويصلك إشعار يفتحه مباشرة.',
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

/**
 * Every action on a request, with its busy and error state: `busyKey` is
 * `<kind>:<request key>` while saving, `errorKey` the request whose last save failed and
 * `errorText` the board's own text for that failure (`saveErrorText`, never the server's).
 * The save actions resolve to true on success, so a dialog knows when to close; each success
 * notice says where the request went (no card leaves the screen unannounced).
 * `handlers` holds the saves the server supports; an action without one is left out, and its
 * button renders disabled: `quote(request, price, message)`, `accept(request, price)`,
 * `reject(request, reason)`, `close(request, note)`, `advance(request, next, amount?)`
 * (`amount` at «تم التسليم»), `cancel(request, reason)`, `openConversation(request)`,
 * `startConversation(request)`. `notify` is the host app's toast.
 */
export function useRequestActions({ handlers = {}, notify, english }) {
  const [busyKey, setBusyKey] = useState(null);
  const [failure, setFailure] = useState(null);

  const run = useCallback(async (kind, request, save, success) => {
    setBusyKey(`${kind}:${request.key}`);
    setFailure(null);
    try {
      await save();
      notify?.({ type: 'success', message: isolateMoney(success), duration: 6000 });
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

  const { quote, accept, reject, close, advance, cancel, openConversation, startConversation } = handlers;
  const actions = { busyKey, errorKey: failure?.key ?? null, errorText: failure?.text ?? null };
  const ref = (request, inEnglish) => requestReference(request, inEnglish);

  if (quote) {
    actions.quote = (request, price, message) => run(
      'decision',
      request,
      () => quote(request, price, message),
      pick(
        english,
        `أُرسل السعر ${formatMoney(price, false)} إلى العميل في رسائل ${ref(request, false)}. انتقل الطلب إلى «بانتظار العميل».`,
        `${formatMoney(price, true)} was sent to the customer in the messages of ${ref(request, true)}. It moved to “Customer’s turn”.`,
      ),
    );
  }
  if (accept) {
    actions.accept = (request, price) => run(
      'decision',
      request,
      () => accept(request, price),
      pick(
        english,
        `قُبل ${ref(request, false)} بسعر ${formatMoney(price, false)}، وانتقل إلى «قيد التنفيذ» بمرحلة «قيد التجهيز».`,
        `${ref(request, true)} was accepted at ${formatMoney(price, true)} and moved to “Being made”, at Preparing.`,
      ),
    );
  }
  if (reject) {
    actions.reject = (request, reason) => run(
      'decision',
      request,
      () => reject(request, reason),
      pick(english, `رُفض ${ref(request, false)} وخرج من اللوحة. يظهر الرفض في السجلّ.`, `${ref(request, true)} was rejected and left the board. The rejection shows in the log.`),
    );
  }
  if (close) {
    actions.close = (request, note) => run(
      'decision',
      request,
      () => close(request, note),
      pick(english, `أُغلق ${ref(request, false)} وخرج من اللوحة. يظهر الإغلاق في السجلّ.`, `${ref(request, true)} was closed and left the board. The closing shows in the log.`),
    );
  }
  if (advance) {
    actions.advance = (request, next, amount) => run(
      'status',
      request,
      () => advance(request, next, amount),
      next === 'completed'
        ? pick(
          english,
          `سُلّم ${ref(request, false)} وسُجّل المبلغ المقبوض ${formatMoney(amount, false)}. خرج من اللوحة، ويظهر قبض المبلغ في السجلّ.`,
          `${ref(request, true)} was delivered and ${formatMoney(amount, true)} received was recorded. It left the board; the payment shows in the log.`,
        )
        : pick(
          english,
          `أصبح ${ref(request, false)} «${statusLabel(next, false)}»، ويبقى في «قيد التنفيذ».`,
          `${ref(request, true)} is now ${statusLabel(next, true)} and stays in “Being made”.`,
        ),
    );
  }
  if (cancel) {
    actions.cancel = (request, reason) => run(
      'decision',
      request,
      () => cancel(request, reason),
      pick(english, `أُلغي ${ref(request, false)} وخرج من اللوحة. يظهر الإلغاء في السجلّ.`, `${ref(request, true)} was cancelled and left the board. The cancellation shows in the log.`),
    );
  }
  if (openConversation) actions.openConversation = openConversation;
  if (startConversation) actions.startConversation = startConversation;
  /** «الرسائل»: opens the linked conversation, or starts one. */
  actions.messagesFor = (request) => (request.support_conversation ? actions.openConversation : actions.startConversation);
  return actions;
}
