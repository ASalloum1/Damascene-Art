// PROTOTYPE variant A (#244): a third tab in Messages, «الطلبات الخاصة والجملة», beside
// «دعم الزبائن». It follows the approved support-tab layout (#230 layout B): the list
// is grouped by what needs doing, and the actions sit at the bottom of the detail
// pane where the reply box is in support. Contacting the customer opens or starts a
// support conversation linked to the request, one tab away.

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, Inbox, MailOpen } from 'lucide-react';
import {
  ContactBlock, DeliveryFlag, ListState, NoMatches, PrototypeNote, ReplyNote, RequestFacts, RequestPhoto,
  StatusPicker, TypeTag, UnreadDot, WholesaleItems, budgetText, listStatus, requestSummary, scopeClass,
  useRequestActions,
} from './RequestParts.jsx';
import { countRequests, filterRequests, formatAge, formatDate, requestReference } from './requestsModel.js';
import { openRequestParam, setRequestsState, useRequestsStore } from './useRequestsPrototype.js';
import s from './RequestsVariantA.module.css';

const GROUPS = [
  { key: 'new', title: ['جديدة', 'New'] },
  { key: 'in_progress', title: ['قيد المعالجة', 'In progress'] },
  { key: 'replied', title: ['تم الرد', 'Replied'] },
  { key: 'closed', title: ['مغلقة', 'Closed'], collapsible: true },
];

const TYPE_FILTERS = [
  { key: 'all', label: ['الكل', 'All'] },
  { key: 'special_order', label: ['خاصة', 'Special'] },
  { key: 'wholesale', label: ['جملة', 'Wholesale'] },
];

export default function RequestsVariantA({ prototype, english, notify }) {
  const store = useRequestsStore({ failSaves: prototype.state === 'save-error' });
  const actions = useRequestActions({ store, notify, english });
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [closedOpen, setClosedOpen] = useState(false);
  const selectedKey = prototype.requestKey;
  const { markRead } = store;

  const counts = useMemo(() => countRequests(store.list), [store.list]);
  const visible = useMemo(
    () => filterRequests(store.list, { type, status, search }),
    [store.list, type, status, search],
  );
  const active = store.list.find((r) => r.key === selectedKey) ?? null;
  const state = listStatus(prototype.state, store.list);

  // Opening a request (from the list or a notification link) marks it read.
  useEffect(() => {
    if (selectedKey) markRead(selectedKey);
  }, [selectedKey, markRead]);

  const BackIcon = english ? ArrowLeft : ArrowRight;
  const filtering = type !== 'all' || status !== 'all' || search.trim() !== '';

  return (
    <div className={`${scopeClass} ${s.wrap}`}>
      <PrototypeNote english={english} />
      <div className={`im-layout ${s.layout}`} data-mobile-view={active ? 'thread' : 'list'}>
        <aside className={`im-sidebar ${s.sidebar}`} aria-label={english ? 'Special and wholesale requests' : 'الطلبات الخاصة والجملة'}>
          <div className={s.sidebarTop}>
            <div className={s.typeFilter} role="group" aria-label={english ? 'Request type' : 'نوع الطلب'}>
              {TYPE_FILTERS.map((filter) => (
                <button key={filter.key} type="button" aria-pressed={type === filter.key} onClick={() => setType(filter.key)}>
                  {filter.label[english ? 1 : 0]}
                  <span className={s.filterCount}>{counts[filter.key]}</span>
                </button>
              ))}
            </div>
            <div className={s.searchRow}>
              <input
                type="search"
                className="im-search-input"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={english ? 'Customer, organization or #number' : 'زبون أو جهة أو رقم الطلب'}
                aria-label={english ? 'Search requests' : 'بحث في الطلبات'}
              />
              <select
                className={s.statusSelect}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                aria-label={english ? 'Status' : 'الحالة'}
              >
                <option value="all">{english ? 'All statuses' : 'كل الحالات'}</option>
                {GROUPS.map((group) => <option key={group.key} value={group.key}>{group.title[english ? 1 : 0]}</option>)}
              </select>
            </div>
          </div>

          <div className={`im-conv-list ${s.list}`}>
            {state !== 'ready' ? (
              <ListState status={state} english={english} onRetry={() => setRequestsState('ok')} />
            ) : visible.length === 0 ? (
              <NoMatches english={english} onClear={() => { setType('all'); setStatus('all'); setSearch(''); }} />
            ) : (
              GROUPS.map((group) => {
                const items = visible.filter((r) => r.status === group.key);
                if (items.length === 0 && (filtering || group.key !== 'new')) return null;
                const collapsed = group.collapsible && !closedOpen && status !== 'closed';
                const title = group.title[english ? 1 : 0];
                return (
                  <section key={group.key} className={s.group} aria-label={title}>
                    {group.collapsible ? (
                      <button type="button" className={s.groupHead} aria-expanded={!collapsed} onClick={() => setClosedOpen((open) => !open)}>
                        <span>{title}</span>
                        <span className={s.groupCount}>{items.length}</span>
                        <ChevronDown size={14} aria-hidden="true" className={s.chevron} />
                      </button>
                    ) : (
                      <h3 className={s.groupHead} data-tone={group.key}>
                        <span>{title}</span>
                        <span className={s.groupCount}>{items.length}</span>
                      </h3>
                    )}
                    {collapsed ? null : items.length === 0 ? (
                      <p className={s.groupEmpty}>{english ? 'Nothing new. Well done.' : 'لا طلبات جديدة.'}</p>
                    ) : (
                      <div role="list">
                        {items.map((request) => (
                          <div key={request.key} role="listitem">
                            <button
                              type="button"
                              className={`im-conv-item ${s.row}`}
                              data-active={selectedKey === request.key ? 'true' : 'false'}
                              data-unread={request.unread ? '' : undefined}
                              aria-current={selectedKey === request.key ? 'true' : undefined}
                              onClick={() => openRequestParam(request.key)}
                            >
                              <span className={s.rowTop}>
                                {request.unread ? <UnreadDot english={english} /> : null}
                                <span className={s.name}>{request.organization?.name ?? request.customer.name}</span>
                                <span className={s.time}>{formatAge(request.date, english)}</span>
                              </span>
                              <span className={s.rowMid}>
                                <TypeTag type={request.type_key} english={english} compact />
                                <span className={s.preview}>{requestSummary(request, english)}</span>
                              </span>
                              {request.type_key === 'wholesale' ? <span className={s.flagRow}><DeliveryFlag request={request} english={english} /></span> : null}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })
            )}
          </div>
        </aside>

        <div className={`im-thread-panel ${s.panel}`}>
          {!active || state !== 'ready' ? (
            <div className="im-empty-box">
              <Inbox size={34} aria-hidden="true" />
              <h2 className="im-empty-title">{english ? 'Choose a request' : 'اختر طلباً'}</h2>
              <p>{english ? 'Its full details, photo and status open here.' : 'تظهر هنا تفاصيله كاملة مع الصورة والحالة.'}</p>
            </div>
          ) : (
            <RequestPane
              key={active.key}
              request={active}
              english={english}
              actions={actions}
              forcePhotoError={prototype.state === 'photo-error'}
              onBack={() => openRequestParam(null)}
              onMarkUnread={() => { store.markUnread(active.key); openRequestParam(null); }}
              BackIcon={BackIcon}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function RequestPane({ request, english, actions, forcePhotoError, onBack, onMarkUnread, BackIcon }) {
  const title = request.type_key === 'wholesale' ? request.organization.name : request.customer.name;

  return (
    <>
      <div className={s.header}>
        <button type="button" className="im-secondary-btn im-back-btn" onClick={onBack} aria-label={english ? 'Back to the list' : 'العودة إلى القائمة'}>
          <BackIcon size={16} aria-hidden="true" />
        </button>
        <div className={s.headerMain}>
          <p className={s.reference}>
            <TypeTag type={request.type_key} english={english} />
            <span>{requestReference(request, english)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDate(request.date, english, true)}</span>
          </p>
          <h2 className={s.title}>{title}</h2>
          <p className={s.headerMeta}>
            {requestSummary(request, english)}
            {budgetText(request, english) ? <span className={s.budget}>{budgetText(request, english)}</span> : null}
          </p>
        </div>
        <button type="button" className={`im-secondary-btn ${s.unreadBtn}`} onClick={onMarkUnread}>
          <MailOpen size={15} aria-hidden="true" />
          <span>{english ? 'Mark unread' : 'تحديد كغير مقروء'}</span>
        </button>
      </div>

      <div className={s.body}>
        <section className={s.section} aria-labelledby={`${request.key}-details`}>
          <h3 id={`${request.key}-details`} className={s.sectionTitle}>{english ? 'Request details' : 'تفاصيل الطلب'}</h3>
          <div className={s.detailGrid}>
            <RequestFacts request={request} english={english} />
            <div className={s.photoCol}>
              <RequestPhoto request={request} english={english} forceError={forcePhotoError} />
            </div>
          </div>
        </section>
        {request.type_key === 'wholesale' ? (
          <section className={s.section} aria-labelledby={`${request.key}-items`}>
            <h3 id={`${request.key}-items`} className={s.sectionTitle}>{english ? 'Requested products' : 'المنتجات المطلوبة'}</h3>
            <WholesaleItems request={request} english={english} />
          </section>
        ) : null}
        <ReplyNote request={request} english={english} />
      </div>

      <div className={s.actionBar}>
        <StatusPicker request={request} english={english} actions={actions} />
        <ContactBlock request={request} english={english} actions={actions} layout="row" />
      </div>
    </>
  );
}
