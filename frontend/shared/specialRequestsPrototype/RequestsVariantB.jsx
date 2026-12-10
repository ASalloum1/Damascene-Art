// PROTOTYPE variant B (#244): its own sidebar page. One summary strip whose counts are
// also filters, one toolbar (type, status, search, unread), a dense table of every
// request, and the full request in a side panel (native <dialog>) with the status and
// the contact actions in its footer. Phones get the table as stacked rows.

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Mail, X } from 'lucide-react';
import {
  ContactBlock, DeliveryFlag, ListState, NoMatches, ReplyNote, RequestFacts, RequestPhoto, StatusPicker, StatusPill,
  TypeTag, UnreadDot, WholesaleItems, budgetText, listStatus, scopeClass, useRequestActions, whatLine,
} from './RequestParts.jsx';
import {
  STATUSES, STATUS_META, countRequests, deliverySoon, filterRequests, formatAge, formatDate, formatNumber, requestReference,
} from './requestsModel.js';
import { totalQuantity } from './wholesaleFields.js';
import { openRequestParam, setRequestsState, useRequestsStore } from './useRequestsPrototype.js';
import s from './RequestsVariantB.module.css';

const EMPTY_FILTERS = { type: 'all', status: 'open', search: '', unreadOnly: false, soon: false };

export default function RequestsVariantB({ prototype, english, notify }) {
  const store = useRequestsStore({ failSaves: prototype.state === 'save-error' });
  const actions = useRequestActions({ store, notify, english });
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const selectedKey = prototype.requestKey;
  const { markRead } = store;

  const counts = useMemo(() => countRequests(store.list), [store.list]);
  const soonCount = useMemo(() => store.list.filter(deliverySoon).length, [store.list]);
  const rows = useMemo(() => {
    const matched = filterRequests(store.list, filters);
    return filters.soon ? matched.filter(deliverySoon) : matched;
  }, [store.list, filters]);
  const active = store.list.find((r) => r.key === selectedKey) ?? null;
  const state = listStatus(prototype.state, store.list);

  useEffect(() => {
    if (selectedKey) markRead(selectedKey);
  }, [selectedKey, markRead]);

  const set = (patch) => setFilters((current) => ({ ...current, ...patch }));
  const t = (ar, en) => (english ? en : ar);

  const strip = [
    { key: 'attention', label: t('تحتاج انتباهاً', 'Need attention'), value: counts.attention, apply: { ...EMPTY_FILTERS, status: 'all', unreadOnly: true }, active: filters.unreadOnly, tone: 'gold' },
    { key: 'new', label: STATUS_META.new[english ? 'en' : 'ar'], value: counts.new, apply: { ...EMPTY_FILTERS, status: 'new' }, active: filters.status === 'new' && !filters.unreadOnly, tone: 'info' },
    { key: 'in_progress', label: STATUS_META.in_progress[english ? 'en' : 'ar'], value: counts.in_progress, apply: { ...EMPTY_FILTERS, status: 'in_progress' }, active: filters.status === 'in_progress', tone: 'warning' },
    { key: 'soon', label: t('تسليم خلال 3 أسابيع', 'Delivery within 3 weeks'), value: soonCount, apply: { ...EMPTY_FILTERS, soon: true }, active: filters.soon, tone: 'danger' },
  ];

  return (
    <div className={s.wrap}>
      {state === 'ready' ? (
        <div className={s.strip} role="group" aria-label={t('ملخص الطلبات', 'Requests summary')}>
          {strip.map((item) => (
            <button key={item.key} type="button" className={s.stripItem} data-tone={item.tone} aria-pressed={item.active} onClick={() => setFilters(item.active ? EMPTY_FILTERS : item.apply)}>
              <span className={s.stripValue}>{formatNumber(item.value, english)}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      ) : null}

      <section className={s.card} aria-label={t('قائمة الطلبات', 'Requests list')}>
        <div className={s.toolbar}>
          <div className={s.typeTabs} role="tablist" aria-label={t('نوع الطلب', 'Request type')}>
            {[
              ['all', t('الكل', 'All'), counts.all],
              ['special_order', t('الطلبات الخاصة', 'Special orders'), counts.special_order],
              ['wholesale', t('طلبات الجملة', 'Wholesale'), counts.wholesale],
            ].map(([key, label, count]) => (
              <button key={key} type="button" role="tab" aria-selected={filters.type === key} onClick={() => set({ type: key })}>
                {label}
                <span className={s.tabCount}>{formatNumber(count, english)}</span>
              </button>
            ))}
          </div>
          <div className={s.toolbarEnd}>
            <select className={s.select} value={filters.status} onChange={(event) => set({ status: event.target.value })} aria-label={t('الحالة', 'Status')}>
              <option value="open">{t('المفتوحة (غير المغلقة)', 'Open (not closed)')}</option>
              <option value="all">{t('كل الحالات', 'All statuses')}</option>
              {STATUSES.map((status) => <option key={status} value={status}>{STATUS_META[status][english ? 'en' : 'ar']}</option>)}
            </select>
            <input
              type="search"
              className={s.search}
              value={filters.search}
              onChange={(event) => set({ search: event.target.value })}
              placeholder={t('زبون أو جهة أو رقم', 'Customer, organization or number')}
              aria-label={t('بحث في الطلبات', 'Search requests')}
            />
            <label className={s.check}>
              <input type="checkbox" checked={filters.unreadOnly} onChange={(event) => set({ unreadOnly: event.target.checked })} />
              {t('غير المقروءة فقط', 'Unread only')}
            </label>
          </div>
        </div>

        {state !== 'ready' ? (
          <ListState status={state} english={english} onRetry={() => setRequestsState('ok')} />
        ) : rows.length === 0 ? (
          <NoMatches english={english} onClear={() => setFilters({ ...EMPTY_FILTERS, status: 'all' })} />
        ) : (
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th scope="col">{t('الطلب', 'Request')}</th>
                  <th scope="col">{t('الزبون أو الجهة', 'Customer or organization')}</th>
                  <th scope="col">{t('المطلوب', 'What they ask for')}</th>
                  <th scope="col" className={s.num}>{t('الكمية', 'Qty')}</th>
                  <th scope="col" className={s.num}>{t('الميزانية', 'Budget')}</th>
                  <th scope="col">{t('التسليم', 'Delivery')}</th>
                  <th scope="col">{t('الحالة', 'Status')}</th>
                  <th scope="col">{t('وصل', 'Received')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((request) => (
                  <tr
                    key={request.key}
                    data-unread={request.unread ? '' : undefined}
                    data-active={selectedKey === request.key ? '' : undefined}
                    onClick={() => openRequestParam(request.key)}
                  >
                    <td data-label={t('الطلب', 'Request')}>
                      <span className={s.refCell}>
                        {request.unread ? <UnreadDot english={english} /> : <span className={s.dotSpace} aria-hidden="true" />}
                        <TypeTag type={request.type_key} english={english} compact />
                        <button type="button" className={s.refButton} onClick={(event) => { event.stopPropagation(); openRequestParam(request.key); }}>
                          #{request.id}
                          <span className={s.srOnly}>{` ${t('عرض التفاصيل', 'view details')}`}</span>
                        </button>
                      </span>
                    </td>
                    <td data-label={t('الزبون أو الجهة', 'Customer or organization')}>
                      <span className={s.who}>{request.organization?.name ?? request.customer.name}</span>
                      {request.organization ? <span className={s.sub}>{request.customer.name}</span> : null}
                    </td>
                    <td data-label={t('المطلوب', 'What they ask for')} className={s.summaryCell}>
                      {whatLine(request, english)}
                    </td>
                    <td data-label={t('الكمية', 'Qty')} className={s.num}>
                      {request.type_key === 'wholesale'
                        ? formatNumber(totalQuantity(request.items), english)
                        : <span className={s.srOnly}>{t('لا تنطبق', 'Not applicable')}</span>}
                    </td>
                    <td data-label={t('الميزانية', 'Budget')} className={s.num}>{budgetText(request, english) ?? <span className={s.sub}>{t('لم تُحدَّد', 'Not given')}</span>}</td>
                    <td data-label={t('التسليم', 'Delivery')}>
                      {request.delivery ? (
                        <span className={s.delivery}>
                          {formatDate(request.delivery.date, english)}
                          <DeliveryFlag request={request} english={english} />
                        </span>
                      ) : <span className={s.sub}>{t('حسب الاتفاق', 'To agree')}</span>}
                    </td>
                    <td data-label={t('الحالة', 'Status')}><StatusPill status={request.status} english={english} /></td>
                    <td data-label={t('وصل', 'Received')} className={s.age}>{formatAge(request.date, english)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RequestSheet
        request={state === 'ready' ? active : null}
        english={english}
        actions={actions}
        forcePhotoError={prototype.state === 'photo-error'}
        onClose={() => openRequestParam(null)}
        onMarkUnread={() => { store.markUnread(active.key); openRequestParam(null); }}
        rows={rows}
      />
    </div>
  );
}

function RequestSheet({ request, english, actions, forcePhotoError, onClose, onMarkUnread, rows }) {
  const ref = useRef(null);
  const t = (ar, en) => (english ? en : ar);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (request && !dialog.open) dialog.showModal();
    if (!request && dialog.open) dialog.close();
  }, [request]);

  const index = request ? rows.findIndex((r) => r.key === request.key) : -1;
  const previous = index > 0 ? rows[index - 1] : null;
  const next = index >= 0 && index < rows.length - 1 ? rows[index + 1] : null;
  const PrevIcon = english ? ChevronLeft : ChevronRight;
  const NextIcon = english ? ChevronRight : ChevronLeft;

  return (
    <dialog
      ref={ref}
      className={`${scopeClass} ${s.sheet}`}
      data-approved-theme=""
      aria-labelledby="request-sheet-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === ref.current) onClose(); }}
    >
      {request ? (
        <div className={s.sheetInner}>
          <div className={s.sheetHeader}>
            <div className={s.sheetHeadMain}>
              <p className={s.sheetRef}>
                <TypeTag type={request.type_key} english={english} />
                <span>{requestReference(request, english)}</span>
                <StatusPill status={request.status} english={english} />
              </p>
              <h2 id="request-sheet-title" className={s.sheetTitle}>{request.organization?.name ?? request.customer.name}</h2>
              <p className={s.sheetMeta}>
                <CalendarClock size={13} aria-hidden="true" />
                {t(`وصل ${formatDate(request.date, false, true)}`, `Received ${formatDate(request.date, true, true)}`)}
              </p>
            </div>
            <div className={s.sheetTools}>
              <button type="button" className={s.iconBtn} disabled={!previous} onClick={() => openRequestParam(previous.key)} aria-label={t('الطلب السابق', 'Previous request')}>
                <PrevIcon size={18} aria-hidden="true" />
              </button>
              <button type="button" className={s.iconBtn} disabled={!next} onClick={() => openRequestParam(next.key)} aria-label={t('الطلب التالي', 'Next request')}>
                <NextIcon size={18} aria-hidden="true" />
              </button>
              <button type="button" className={s.iconBtn} onClick={onClose} aria-label={t('إغلاق', 'Close')}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className={s.sheetBody}>
            <RequestPhoto request={request} english={english} forceError={forcePhotoError} />
            <RequestFacts request={request} english={english} />
            {request.type_key === 'wholesale' ? (
              <section className={s.sheetSection} aria-label={t('المنتجات المطلوبة', 'Requested products')}>
                <h3 className={s.sheetSectionTitle}>{t('المنتجات المطلوبة', 'Requested products')}</h3>
                <WholesaleItems request={request} english={english} />
              </section>
            ) : null}
            <ReplyNote request={request} english={english} />
            <section className={s.sheetSection} aria-label={t('التواصل', 'Contact')}>
              <h3 className={s.sheetSectionTitle}>{t('التواصل مع الزبون', 'Contact the customer')}</h3>
              <ContactBlock request={request} english={english} actions={actions} />
            </section>
          </div>

          <div className={s.sheetFooter}>
            <StatusPicker request={request} english={english} actions={actions} />
            <button type="button" className={s.textBtn} onClick={onMarkUnread}>
              <Mail size={14} aria-hidden="true" />
              {t('تحديد كغير مقروء', 'Mark unread')}
            </button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
