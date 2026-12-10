// PROTOTYPE ONLY (#244). Pieces every staff variant shares: the type and status
// tags, the request's facts (custom or wholesale), its photo, the contact block,
// the status picker, the list states, and the status-change and contact actions.
// Each variant arranges them in its own layout.

import { useCallback, useState } from 'react';
import {
  AlertTriangle, Boxes, CalendarClock, Check, FlaskConical, ImageOff, Mail, MessageSquareText,
  MessagesSquare, Phone, RefreshCw, Sparkles, ZoomIn,
} from 'lucide-react';
import ImageLightbox from '../ImageLightbox.jsx';
import {
  STATUSES, STATUS_META, TYPE_META, daysUntil, deliverySoon, formatDate, formatMoney, formatNumber, statusLabel,
} from './requestsModel.js';
import {
  categoryLabel, customizationLabel, organizationTypeLabel, standInProduct, totalQuantity,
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

export function StatusPill({ status, english }) {
  return <span className={s.statusPill} data-status={status}>{statusLabel(status, english)}</span>;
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

/** One-line summary for list rows and cards. */
export function requestSummary(request, english) {
  if (request.type_key === 'wholesale') {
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
  return `${categoryLabel(request.category, english)}${request.variants ? ` · ${isolate(request.variants)}` : ''}`;
}

/** What is asked for: the wholesale lines' products or categories, or the custom category and details. */
export function whatLine(request, english) {
  if (request.type_key === 'wholesale') {
    return request.items
      .map((item) => isolate(item.product_id ? standInProduct(item.product_id)?.name : categoryLabel(item.category, english)))
      .join(english ? ', ' : '، ');
  }
  return `${categoryLabel(request.category, english)}${request.variants ? ` · ${isolate(request.variants)}` : ''}`;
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
  return (
    <dl className={s.facts}>
      <Fact label={pick(english, 'نوع المنتج', 'Product type')}>{categoryLabel(request.category, english)}</Fact>
      <Fact label={pick(english, 'الميزانية التقريبية', 'Approximate budget')}>{budgetText(request, english) ?? none}</Fact>
      <Fact label={pick(english, 'الأبعاد التقريبية', 'Approximate dimensions')}>{request.dimensions ? <bdi>{request.dimensions}</bdi> : none}</Fact>
      <Fact label={pick(english, 'الألوان والتفاصيل', 'Colors and details')}>{request.variants ? <bdi>{request.variants}</bdi> : none}</Fact>
      <Fact label={pick(english, 'الوصف', 'Description')} wide>
        <p className={s.prose}><bdi>{request.description}</bdi></p>
      </Fact>
    </dl>
  );
}

/** The wholesale lines: catalog products or described categories, with quantities. */
export function WholesaleItems({ request, english }) {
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
              // eslint-disable-next-line react/no-array-index-key
              <tr key={index}>
                <td>
                  <span className={s.itemName}>
                    {product ? <img src={product.image} alt="" className={s.itemThumb} loading="lazy" /> : <span className={s.itemThumb} data-empty="" aria-hidden="true"><Boxes size={14} /></span>}
                    <span>
                      <strong>{product ? product.name : categoryLabel(item.category, english)}</strong>
                      <span className={s.itemMeta}>
                        {product
                          ? pick(english, 'من المتجر', 'From the catalog')
                          : pick(english, 'فئة وصفها الزبون', 'Category described by the customer')}
                        {item.note ? ` · ${item.note}` : ''}
                      </span>
                    </span>
                  </span>
                </td>
                <td className={s.num}>{formatNumber(item.quantity, english)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{pick(english, 'المجموع', 'Total')}</th>
            <td className={s.num}>{formatNumber(total, english)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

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
  return (
    <div className={s.contact} data-layout={layout}>
      <div className={s.contactWho}>
        <strong>{request.customer.name}</strong>
        <a href={`mailto:${request.customer.email}`} dir="ltr" className={s.factLink}>
          <Mail size={13} aria-hidden="true" />
          {request.customer.email}
        </a>
        {request.contact?.phone ? (
          <a href={`tel:${request.contact.phone.replace(/\s/g, '')}`} dir="ltr" className={s.factLink}>
            <Phone size={13} aria-hidden="true" />
            {request.contact.phone}
          </a>
        ) : null}
      </div>
      {conversation ? (
        <button type="button" className={s.btn} data-tone="secondary" onClick={() => actions.openConversation(request)}>
          <MessagesSquare size={15} aria-hidden="true" />
          {pick(english, `فتح محادثة الدعم #${conversation.id}`, `Open support thread #${conversation.id}`)}
          {conversation.unread ? <span className={s.countBadge}>{conversation.unread}</span> : null}
        </button>
      ) : (
        <button type="button" className={s.btn} data-tone="secondary" disabled={busy} onClick={() => actions.startConversation(request)}>
          <MessageSquareText size={15} aria-hidden="true" />
          {busy ? pick(english, 'جارٍ البدء...', 'Starting...') : pick(english, 'مراسلة الزبون عن هذا الطلب', 'Message the customer about it')}
        </button>
      )}
    </div>
  );
}

/** The four server statuses as one radio group; the change saves at once. */
export function StatusPicker({ request, english, actions, label = true }) {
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
            {STATUS_META[status][english ? 'en' : 'ar']}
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
      <h3>{pick(english, 'لا توجد طلبات خاصة أو طلبات جملة بعد', 'No special or wholesale requests yet')}</h3>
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

/**
 * Status change and contact actions with their busy and error state, shared by
 * every variant. `notify` is the host app's toast.
 */
export function useRequestActions({ store, notify, english }) {
  const [busyKey, setBusyKey] = useState(null);
  const [errorKey, setErrorKey] = useState(null);

  const changeStatus = useCallback(async (request, status) => {
    setBusyKey(`status:${request.key}`);
    setErrorKey(null);
    try {
      await store.setStatus(request.key, status);
      notify?.({
        type: 'success',
        message: pick(english, `أصبحت حالة الطلب: ${statusLabel(status, false)}`, `Status changed to ${statusLabel(status, true)}`),
      });
    } catch {
      setErrorKey(request.key);
      notify?.({ type: 'error', message: pick(english, 'لم تُحفظ الحالة.', 'The status was not saved.') });
    } finally {
      setBusyKey(null);
    }
  }, [store, notify, english]);

  // The real page opens Messages on the support tab: onNavigate('messages', { tab: 'support', conversationId }).
  const openConversation = useCallback((request) => {
    notify?.({
      type: 'info',
      message: pick(
        english,
        `نموذج أولي: هنا تُفتح صفحة الرسائل على محادثة الدعم #${request.support_conversation.id} المرتبطة بالطلب.`,
        `Prototype: Messages would open on support thread #${request.support_conversation.id}, linked to this request.`,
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
          `نموذج أولي: بدأت محادثة دعم #${id} مرتبطة بالطلب، ويراها الزبون في حسابه.`,
          `Prototype: support thread #${id} started, linked to the request; the customer sees it in their account.`,
        ),
      });
    } finally {
      setBusyKey(null);
    }
  }, [store, notify, english]);

  return { busyKey, errorKey, changeStatus, openConversation, startConversation };
}

/** The data state a variant shows: forced from the bar, else ready (or no requests at all). */
export function listStatus(state, list) {
  if (state === 'list-loading') return 'loading';
  if (state === 'list-error') return 'error';
  if (state === 'list-empty' || list.length === 0) return 'empty';
  return 'ready';
}
