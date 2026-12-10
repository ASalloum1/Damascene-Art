// PROTOTYPE variant C (#244): its own sidebar page as a board with one column per
// server status. Each card moves to the next stage with one button; opening a card
// replaces the board with the request's own page (main details, and an aside with the
// photo, the stage track and the contact block). Phones show one column at a time.

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Circle, Mail, RotateCcw } from 'lucide-react';
import {
  ContactBlock, DeliveryFlag, ListState, NoMatches, ReplyNote, RequestFacts, RequestPhoto, StatusPicker, StatusPill,
  TypeTag, UnreadDot, WholesaleItems, budgetText, listStatus, scopeClass, useRequestActions, whatLine,
} from './RequestParts.jsx';
import {
  STATUSES, STATUS_META, countRequests, filterRequests, formatAge, formatDate, formatNumber, requestReference,
} from './requestsModel.js';
import { totalQuantity } from './wholesaleFields.js';
import { openRequestParam, setRequestsState, useRequestsStore } from './useRequestsPrototype.js';
import s from './RequestsVariantC.module.css';

// The one forward action on each card.
const NEXT_STEP = {
  new: { to: 'in_progress', ar: 'بدء المعالجة', en: 'Start working on it' },
  in_progress: { to: 'replied', ar: 'تم الرد على الزبون', en: 'Mark as replied' },
  replied: { to: 'closed', ar: 'إغلاق الطلب', en: 'Close the request' },
  closed: { to: 'in_progress', ar: 'إعادة فتح', en: 'Reopen', back: true },
};

export default function RequestsVariantC({ prototype, english, notify }) {
  const store = useRequestsStore({ failSaves: prototype.state === 'save-error' });
  const actions = useRequestActions({ store, notify, english });
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');
  const [phoneColumn, setPhoneColumn] = useState('new');
  const selectedKey = prototype.requestKey;
  const { markRead } = store;
  const t = (ar, en) => (english ? en : ar);

  const visible = useMemo(() => filterRequests(store.list, { type, search }), [store.list, type, search]);
  const counts = useMemo(() => countRequests(store.list), [store.list]);
  const columns = useMemo(
    () => STATUSES.map((status) => ({ status, items: visible.filter((r) => r.status === status) })),
    [visible],
  );
  const active = store.list.find((r) => r.key === selectedKey) ?? null;
  const state = listStatus(prototype.state, store.list);

  useEffect(() => {
    if (selectedKey) markRead(selectedKey);
  }, [selectedKey, markRead]);

  if (active && state === 'ready') {
    return (
      <RequestPage
        request={active}
        english={english}
        actions={actions}
        forcePhotoError={prototype.state === 'photo-error'}
        onBack={() => openRequestParam(null)}
        onMarkUnread={() => { store.markUnread(active.key); openRequestParam(null); }}
      />
    );
  }

  return (
    <div className={s.wrap}>
      <div className={s.toolbar}>
        <div className={s.typeSwitch} role="group" aria-label={t('نوع الطلب', 'Request type')}>
          {[
            ['all', t('كل الطلبات', 'All requests'), counts.all],
            ['special_order', t('الخاصة', 'Special'), counts.special_order],
            ['wholesale', t('الجملة', 'Wholesale'), counts.wholesale],
          ].map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={type === key} onClick={() => setType(key)}>
              {label}
              <span className={s.count}>{formatNumber(count, english)}</span>
            </button>
          ))}
        </div>
        <input
          type="search"
          className={s.search}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('زبون أو جهة أو رقم', 'Customer, organization or number')}
          aria-label={t('بحث في الطلبات', 'Search requests')}
        />
      </div>

      {state !== 'ready' ? (
        <div className={s.statePanel}><ListState status={state} english={english} onRetry={() => setRequestsState('ok')} rows={4} /></div>
      ) : visible.length === 0 ? (
        <div className={s.statePanel}><NoMatches english={english} onClear={() => { setType('all'); setSearch(''); }} /></div>
      ) : (
        <>
          <div className={s.phoneColumns} role="tablist" aria-label={t('المرحلة', 'Stage')}>
            {columns.map((column) => (
              <button key={column.status} type="button" role="tab" aria-selected={phoneColumn === column.status} data-status={column.status} onClick={() => setPhoneColumn(column.status)}>
                {STATUS_META[column.status][english ? 'en' : 'ar']}
                <span className={s.count}>{formatNumber(column.items.length, english)}</span>
              </button>
            ))}
          </div>
          <div className={s.board}>
            {columns.map((column) => (
              <section
                key={column.status}
                className={s.column}
                data-status={column.status}
                data-phone-visible={phoneColumn === column.status ? '' : undefined}
                aria-label={STATUS_META[column.status][english ? 'en' : 'ar']}
              >
                <h3 className={s.columnHead}>
                  <span className={s.columnDot} aria-hidden="true" />
                  {STATUS_META[column.status][english ? 'en' : 'ar']}
                  <span className={s.count}>{formatNumber(column.items.length, english)}</span>
                </h3>
                <div className={s.cards}>
                  {column.items.length === 0 ? (
                    <p className={s.columnEmpty}>{t('لا طلبات في هذه المرحلة.', 'No requests at this stage.')}</p>
                  ) : column.items.map((request) => (
                    <RequestCard key={request.key} request={request} english={english} actions={actions} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function RequestCard({ request, english, actions }) {
  const next = NEXT_STEP[request.status];
  const pending = actions.busyKey === `status:${request.key}`;
  const failed = actions.errorKey === request.key;
  const NextIcon = next.back ? RotateCcw : english ? ArrowRight : ArrowLeft;
  const quantity = request.type_key === 'wholesale' ? totalQuantity(request.items) : null;

  return (
    <article className={s.card} data-unread={request.unread ? '' : undefined}>
      <button type="button" className={s.cardOpen} onClick={() => openRequestParam(request.key)}>
        <span className={s.cardTop}>
          <TypeTag type={request.type_key} english={english} compact />
          <span className={s.cardRef}>#{request.id}</span>
          {request.unread ? <UnreadDot english={english} /> : null}
          <span className={s.cardAge}>{formatAge(request.date, english)}</span>
        </span>
        <span className={s.cardBody}>
          <span className={s.cardText}>
            <strong className={s.cardTitle}>{request.organization?.name ?? request.customer.name}</strong>
            <span className={s.cardWhat}>{whatLine(request, english)}</span>
          </span>
          {request.photo ? <img src={request.photo} alt="" className={s.cardThumb} loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
        </span>
        <span className={s.cardFacts}>
          {quantity ? <span>{english ? `${formatNumber(quantity, true)} items` : `الكمية ${formatNumber(quantity, false)}`}</span> : null}
          {budgetText(request, english) ? <span>{budgetText(request, english)}</span> : null}
          {request.support_conversation?.unread ? (
            <span className={s.cardChat}>{english ? `${request.support_conversation.unread} new messages` : `رسائل جديدة: ${request.support_conversation.unread}`}</span>
          ) : null}
        </span>
        {request.type_key === 'wholesale' ? <span className={s.flagRow}><DeliveryFlag request={request} english={english} /></span> : null}
      </button>
      <div className={s.cardFooter}>
        <button type="button" className={s.moveBtn} data-back={next.back ? '' : undefined} disabled={pending} onClick={() => actions.changeStatus(request, next.to)}>
          {pending ? (english ? 'Saving...' : 'جارٍ الحفظ...') : (
            <>
              {next[english ? 'en' : 'ar']}
              <NextIcon size={14} aria-hidden="true" />
            </>
          )}
        </button>
      </div>
      {failed ? <p className={s.cardError} role="alert">{english ? 'Not saved. Try again.' : 'لم يُحفظ. أعد المحاولة.'}</p> : null}
    </article>
  );
}

function StageTrack({ request, english }) {
  const reached = STATUSES.indexOf(request.status);
  return (
    <ol className={s.track} aria-label={english ? 'Stages' : 'المراحل'}>
      {STATUSES.map((status, index) => {
        const done = index <= reached;
        const Icon = done ? CheckCircle2 : Circle;
        return (
          <li key={status} data-done={done ? '' : undefined} aria-current={index === reached ? 'step' : undefined}>
            <Icon size={16} aria-hidden="true" />
            <span>{STATUS_META[status][english ? 'en' : 'ar']}</span>
            {index === 0 ? <span className={s.trackDate}>{formatDate(request.date, english, true)}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function RequestPage({ request, english, actions, forcePhotoError, onBack, onMarkUnread }) {
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const t = (ar, en) => (english ? en : ar);
  return (
    <div className={`${scopeClass} ${s.page}`}>
      <nav className={s.crumbs} aria-label={t('مسار الصفحة', 'Breadcrumb')}>
        <button type="button" className={s.backBtn} onClick={onBack}>
          <BackIcon size={16} aria-hidden="true" />
          {t('العودة إلى اللوحة', 'Back to the board')}
        </button>
        <span aria-hidden="true">/</span>
        <span>{requestReference(request, english)}</span>
      </nav>

      <header className={s.pageHead}>
        <div>
          <p className={s.pageRef}>
            <TypeTag type={request.type_key} english={english} />
            <StatusPill status={request.status} english={english} />
            <DeliveryFlag request={request} english={english} />
          </p>
          <h2 className={s.pageTitle}>{request.organization?.name ?? request.customer.name}</h2>
          <p className={s.pageWhat}>{whatLine(request, english)}</p>
        </div>
        <button type="button" className={s.unreadBtn} onClick={onMarkUnread}>
          <Mail size={14} aria-hidden="true" />
          {t('تحديد كغير مقروء', 'Mark unread')}
        </button>
      </header>

      <div className={s.pageGrid}>
        <div className={s.main}>
          <section className={s.panel} aria-labelledby="c-details">
            <h3 id="c-details" className={s.panelTitle}>{t('تفاصيل الطلب', 'Request details')}</h3>
            <RequestFacts request={request} english={english} />
          </section>
          {request.type_key === 'wholesale' ? (
            <section className={s.panel} aria-labelledby="c-items">
              <h3 id="c-items" className={s.panelTitle}>{t('المنتجات المطلوبة', 'Requested products')}</h3>
              <WholesaleItems request={request} english={english} />
            </section>
          ) : null}
          <ReplyNote request={request} english={english} />
        </div>
        <aside className={s.aside}>
          <section className={s.panel} aria-labelledby="c-stage">
            <h3 id="c-stage" className={s.panelTitle}>{t('المرحلة', 'Stage')}</h3>
            <StageTrack request={request} english={english} />
            <StatusPicker request={request} english={english} actions={actions} label={false} />
          </section>
          <section className={s.panel} aria-labelledby="c-photo">
            <h3 id="c-photo" className={s.panelTitle}>{t('الصورة المرجعية', 'Reference photo')}</h3>
            <RequestPhoto request={request} english={english} forceError={forcePhotoError} />
          </section>
          <section className={s.panel} aria-labelledby="c-contact">
            <h3 id="c-contact" className={s.panelTitle}>{t('التواصل مع الزبون', 'Contact the customer')}</h3>
            <ContactBlock request={request} english={english} actions={actions} />
          </section>
        </aside>
      </div>
    </div>
  );
}
