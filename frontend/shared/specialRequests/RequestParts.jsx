// Pieces of the admin's custom, wholesale and restoration requests (#245, #415, #404): the kind and the state, what the
// customer sent, how to reach them, and the actions with their busy and error state.

import { Fragment, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, Boxes, CalendarClock, Mail, MessageSquareText, MessagesSquare, Phone, Sparkles, Wrench, ZoomIn } from 'lucide-react';
import { countWords } from '../countWords.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import TruncatedValue from '../TruncatedValue.jsx';
import Badge from '../ui/Badge.jsx';
import Button from '../ui/Button.jsx';
import {
  STATUS_LOOK, TYPE_META, customerStatusLabel, daysUntil, deliverySoon, formatDate, formatMoney, formatNumber, productName,
  requestKind, requestReference, saveErrorText, statusLabel, totalQuantity,
} from './requestsModel.js';
import { customizationLabel, organizationTypeLabel } from './wholesaleFields.js';
import s from './RequestParts.module.css';

const pick = (english, ar, en) => (english ? en : ar);

const KIND_ICONS = { wholesale: Boxes, restoration: Wrench };

/** What kind of request it is: its sign and one word. */
export function KindTag({ request, english }) {
  const kind = requestKind(request);
  const Icon = KIND_ICONS[kind] ?? Sparkles;
  return (
    <span className={s.kind}>
      <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
      {TYPE_META[kind].short[english ? 'en' : 'ar']}
    </span>
  );
}

export function StatusBadge({ status, english }) {
  return <Badge variant={STATUS_LOOK[status]} text={statusLabel(status, english)} />;
}

export function UnreadDot({ english }) {
  return <span className={s.unreadDot} role="img" aria-label={pick(english, 'غير مقروء', 'Unread')} />;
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
    <p className={s.quiet}>
      {pick(english, 'يراه العميل في «طلباتي»:', 'The customer sees in My orders:')}
      {' '}
      {/* One run of text, so the suffix's comma never starts a line of its own. */}
      <span>
        <strong>{customerStatusLabel(request, english)}</strong>
        {staffNote}
      </span>
    </p>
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

/** A wholesale delivery date that comes near: red once it passed, orange within two days (round-4 test, 13 Dec 2026). */
export function DeliveryFlag({ request, english }) {
  if (!deliverySoon(request)) return null;
  const days = daysUntil(request.delivery.date);
  let text = pick(english, `التسليم بعد ${countWords('day', days, 'ar', { afterPreposition: true })}`, `Delivery in ${countWords('day', days, 'en')}`);
  if (days < 0) text = pick(english, 'فات موعد التسليم', 'Delivery date passed');
  else if (days === 0) text = pick(english, 'التسليم اليوم', 'Delivery today');
  else if (days === 1) text = pick(english, 'التسليم غداً', 'Delivery tomorrow');
  return (
    <span className={s.deliveryFlag} data-tone={days < 0 ? 'overdue' : days <= 2 ? 'soon' : undefined} title={formatDate(request.delivery.date, english)}>
      <CalendarClock size={14} strokeWidth={1.75} aria-hidden="true" />
      {text}
    </span>
  );
}

const NO_NOTE = ['لم يكتب العميل ملاحظة', 'The customer wrote no note'];

/**
 * What the customer asks for, in one line that is cut at its end: the products with their quantities, or a restoration's
 * note, which has none. A text alone in the line is cut at its own end, so an English note keeps its first words.
 *
 * @param {boolean} [wraps] — a restoration's note takes a second line where it needs one
 */
export function WhatLine({ request, english, wraps }) {
  if (requestKind(request) === 'restoration') {
    const { note } = request.restoration;
    if (wraps && note) return <span className={`${s.what} ${s.wraps}`}><bdi>{note}</bdi></span>;
    return <span className={s.what}>{note ? <TruncatedValue>{note}</TruncatedValue> : pick(english, ...NO_NOTE)}</span>;
  }
  const { items } = request;
  // What the customer wrote says more than «أخرى».
  const nameOf = (item) => (!item.product && !item.product_name && item.description) || productName(item, english);
  const count = (item) => (item.quantity > 1 ? <bdi dir={english ? 'ltr' : 'rtl'}>{formatNumber(item.quantity, english)} ×</bdi> : null);
  if (items.length === 1) return <span className={`${s.what} ${s.one}`}>{count(items[0])}<TruncatedValue>{nameOf(items[0])}</TruncatedValue></span>;
  return (
    <span className={s.what}>
      {items.map((item, index) => (
        <Fragment key={item.position}>{index > 0 ? (english ? ', ' : '، ') : null}{count(item)} <bdi>{nameOf(item)}</bdi></Fragment>
      ))}
    </span>
  );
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
    <div data-wide={wide ? '' : undefined}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const telHref = (phone) => `tel:${String(phone).replace(/\s/g, '')}`;

/** What the customer wrote with a restoration: it asks for no product, quantity or budget. */
export function RestorationNote({ request, english }) {
  const { note } = request.restoration;
  if (!note) return <p className={s.quiet}>{pick(english, ...NO_NOTE)}</p>;
  return <p className={s.prose} dir="auto">{note}</p>;
}

/**
 * What else the customer sent with a custom or a wholesale request. The budget, the delivery and the photo say so when
 * the customer left them out; the rest stands only when it was given. The phone is in the contact row alone (owner, round 5).
 */
export function RequestFacts({ request, english }) {
  const none = <span className={s.quiet}>{pick(english, 'لم يُحدَّد', 'Not given')}</span>;
  const wholesale = request.type === 'wholesale' && request.organization;
  return (
    <dl className={s.facts}>
      <Fact label={wholesale ? pick(english, 'الميزانية التقريبية', 'Approximate budget') : pick(english, 'الميزانية', 'Budget')}>
        {isolateMoney(budgetText(request, english)) ?? none}
      </Fact>
      {wholesale ? (
        <>
          <Fact label={pick(english, 'موعد التسليم المطلوب', 'Requested delivery')}>
            {request.delivery?.date ? formatDate(request.delivery.date, english) : none}
            {request.delivery?.city ? <> · <bdi>{request.delivery.city}</bdi></> : null}
          </Fact>
          <Fact label={pick(english, 'الجهة', 'Organization')}>
            <bdi>{request.organization.name}</bdi> · {organizationTypeLabel(request.organization.type, english)}
          </Fact>
          <Fact label={pick(english, 'الشخص المسؤول', 'Contact person')}><bdi>{request.contact?.name}</bdi></Fact>
        </>
      ) : null}
      {request.legacy?.category ? <Fact label={pick(english, 'الفئة', 'Category')}><bdi>{request.legacy.category}</bdi></Fact> : null}
      {request.legacy?.variants ? <Fact label={pick(english, 'المواصفات', 'Specifications')}><bdi>{request.legacy.variants}</bdi></Fact> : null}
      {request.photo ? null : (
        <Fact label={pick(english, 'الصورة المرجعية', 'Reference photo')}><span className={s.quiet}>{pick(english, 'لم يرفق العميل صورة', 'No photo attached')}</span></Fact>
      )}
      {/* Named as the form's step 3 names it (round 4 default 11). */}
      {request.customizations?.length ? (
        <Fact label={pick(english, 'ملاحظات على الطلب', 'Notes on the request')} wide>
          {request.customizations.map((value) => customizationLabel(value, english)).join(english ? ', ' : '، ')}
        </Fact>
      ) : null}
      {request.notes ? (
        <Fact label={pick(english, 'ملاحظات العميل', 'Customer notes')} wide><p className={s.prose} dir="auto">{request.notes}</p></Fact>
      ) : null}
    </dl>
  );
}

/**
 * The product lines of a custom or a wholesale request: a catalog product or what the customer wrote, and the quantity.
 * A picture is big enough to see and opens larger (owner, round 5).
 *
 * @param onEnlarge `({ src, alt })`
 */
export function RequestItems({ request, english, onEnlarge }) {
  const quantity = (value) => <span className={s.quantity}>{pick(english, 'الكمية', 'Quantity')} <strong>{formatNumber(value, english)}</strong></span>;
  return (
    <ul className={s.items} aria-label={pick(english, 'المنتجات المطلوبة', 'Requested products')}>
      {request.items.map((item) => {
        const fromCatalog = Boolean(item.product || item.product_name);
        const name = productName(item, english);
        const image = item.product?.image_url;
        return (
          <li key={item.position}>
            {image ? (
              <button type="button" className={s.itemPicture} onClick={() => onEnlarge({ src: image, alt: name })} aria-label={pick(english, `تكبير صورة ${name}`, `Enlarge the picture of ${name}`)}>
                <img src={image} alt="" loading="lazy" />
                <span className={s.zoom} aria-hidden="true"><ZoomIn size={14} /></span>
              </button>
            ) : null}
            <div className={s.itemWords}>
              {/* What the customer wrote says more than «أخرى»; a product of the shop needs no word about it. */}
              {fromCatalog || !item.description ? <strong>{fromCatalog ? <bdi>{name}</bdi> : name}</strong> : null}
              {item.description ? <p dir="auto">{item.description}</p> : null}
              {item.product ? null : (
                <small>{item.product_name ? pick(english, 'لم يعد في المتجر', 'No longer in the catalog') : pick(english, 'غير موجود في المتجر', 'Not in the catalog')}</small>
              )}
            </div>
            {quantity(item.quantity)}
          </li>
        );
      })}
      {request.items.length > 1 ? (
        <li className={s.itemsTotal}>
          <span>{pick(english, 'المجموع', 'Total')}</span>
          {quantity(totalQuantity(request.items))}
        </li>
      ) : null}
    </ul>
  );
}

/** The photo the customer sent with the request, with a zoom button; one that did not load says so. */
export function RequestPhoto({ request, english, onEnlarge }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <p className={s.broken} role="status">
        <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
        {pick(english, 'تعذّر تحميل الصورة المرفقة. حدّث الصفحة أو افتحها لاحقاً.', 'The attached photo did not load. Refresh or try again later.')}
      </p>
    );
  }
  const alt = pick(english, `صورة مرجعية أرفقها ${request.customer.name}`, `Reference photo from ${request.customer.name}`);
  return (
    <button type="button" className={s.photo} onClick={() => onEnlarge({ src: request.photo, alt })} aria-label={pick(english, 'تكبير الصورة المرجعية', 'Enlarge the reference photo')}>
      <img src={request.photo} alt={alt} onError={() => setBroken(true)} loading="lazy" />
      <span className={s.zoom} aria-hidden="true"><ZoomIn size={16} /></span>
    </button>
  );
}

/** Who sent it and how to reach them about this request. */
export function ContactBlock({ request, english, actions }) {
  const conversation = request.support_conversation;
  const busy = actions.busy(`contact:${request.key}`);
  const phone = request.contact?.phone ?? request.customer.phone;
  return (
    <div className={s.contact}>
      {/* The name alone gives the group its direction, so the phone and the email stand after it (ADR 0039). */}
      <div className={s.contactWho} dir="auto">
        <strong>{request.customer.name}</strong>
        {phone ? (
          <a href={telHref(phone)}>
            <Phone size={14} strokeWidth={1.75} aria-hidden="true" />
            <bdi dir="ltr">{phone}</bdi>
          </a>
        ) : null}
        {request.customer.email ? (
          <a href={`mailto:${request.customer.email}`}>
            <Mail size={14} strokeWidth={1.75} aria-hidden="true" />
            <bdi dir="ltr">{request.customer.email}</bdi>
          </a>
        ) : null}
      </div>
      {conversation ? (
        <Button variant="outline" size="sm" icon={MessagesSquare} disabled={!actions.openConversation} onClick={() => actions.openConversation(request)}>
          {pick(english, 'فتح المحادثة', 'Open the conversation')}
          {conversation.unread ? <span className={`${s.unreadCount} centred-digits`} role="img" aria-label={countWords('unreadMessage', conversation.unread, english ? 'en' : 'ar')}>{conversation.unread}</span> : null}
        </Button>
      ) : (
        <Button variant="outline" size="sm" icon={MessageSquareText} loading={busy} disabled={!actions.startConversation} onClick={() => actions.startConversation(request)}>
          {pick(english, 'مراسلة العميل', 'Message the customer')}
        </Button>
      )}
    </div>
  );
}

/** An answer recorded before the site had conversations. */
export function ReplyNote({ request, english }) {
  if (!request.reply) return null;
  return <p className={s.quiet}>{pick(english, 'آخر رد مسجّل:', 'Last recorded reply:')} <bdi>{request.reply}</bdi></p>;
}

/**
 * Every action on a request, with its busy and error state: `busy('<kind>:<request key>')` while that is saving, and
 * `errorFor(request, place)` the board's own text for that request's last failed save (`saveErrorText`, never the
 * server's), where `place` is 'dialog' for what a dialog saves and 'page' for the button that saves at once.
 * The save actions resolve to true on success, so a dialog knows when to close; each success
 * notice says where the request went (no card leaves the screen unannounced).
 * `handlers` holds the saves the server supports; an action without one is left out, and its
 * button renders disabled: `quote(request, price, message)`, `accept(request, price)`,
 * `reject(request, reason)`, `close(request, note)`, `advance(request, next, amount?)`
 * (`amount` at «تم التسليم»), `cancel(request, reason)`, `openConversation(request)`,
 * `startConversation(request)`. `notify` is the host app's toast.
 */
export function useRequestActions({ handlers = {}, notify, english }) {
  // A set, because one request can still be saving when another one's save starts.
  const [saving, setSaving] = useState(() => new Set());
  const [failure, setFailure] = useState(null);

  const run = useCallback(async (kind, request, save, success, place = 'dialog') => {
    const key = `${kind}:${request.key}`;
    setSaving((keys) => new Set(keys).add(key));
    setFailure(null);
    try {
      await save();
      notify?.({ type: 'success', message: isolateMoney(success), duration: 6000 });
      return true;
    } catch (error) {
      console.error('useRequestActions.run: save failed', { kind, requestId: request.id, status: error?.status, code: error?.body?.code });
      const text = saveErrorText(error, english);
      setFailure({ key: request.key, place, text });
      notify?.({ type: 'error', message: text });
      return false;
    } finally {
      setSaving((keys) => new Set([...keys].filter((other) => other !== key)));
    }
  }, [notify, english]);

  const { quote, accept, reject, close, advance, cancel, openConversation, startConversation } = handlers;
  const actions = {
    busy: (key) => saving.has(key),
    errorFor: (request, place) => (failure?.key === request.key && failure.place === place ? failure.text : null),
  };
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
      next === 'completed' ? 'dialog' : 'page',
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
  return actions;
}
