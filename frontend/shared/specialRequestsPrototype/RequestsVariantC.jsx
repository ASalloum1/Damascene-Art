// PROTOTYPE board (#244, design C), round 3 (owner, 12 Dec 2026, follow-ups 35, 36 and 54):
// two tabs above the board. «قبل القرار» has three columns: جديد، قيد المتابعة (in progress
// and replied; a replied request is badged «تم الرد»)، التسعير (awaiting a quote and
// awaiting the customer, badged with which). «قيد التنفيذ» has two: قيد التجهيز، تم الشحن.
// Delivered, rejected, closed and cancelled requests leave the board for the log.
// Each card has one button for its next step and a small messages button. «رفض» and
// «إغلاق» live only on the request's own page, which opens from the card. The columns
// share the width (no sideways scroll); a phone shows one column at a time.

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Mail, MessagesSquare, PackageCheck, Send, Tag, Truck } from 'lucide-react';
import {
  ContactBlock, DeliveryFlag, ListState, NoMatches, ReplyNote, RequestFacts, RequestItems,
  RequestPhoto, StatusPill, TypeTag, UnreadDot, budgetText, listStatus, scopeClass, useRequestActions, whatLine,
} from './RequestParts.jsx';
import RequestDialog from './RequestDialogs.jsx';
import { DecisionSection } from './DecisionSection.jsx';
import {
  BOARD_TABS, columnOf, countRequests, filterRequests, formatAge, formatMoney, formatNumber, isExecuting,
  onBoard, requestReference, statusLabel, tabOf,
} from './requestsModel.js';
import { totalQuantity } from './wholesaleFields.js';
import {
  decisionVariantOf, openRequestParam, setBoardColumn, setBoardTab, setRequestsState, useRequestsStore,
} from './useRequestsPrototype.js';
import s from './RequestsVariantC.module.css';

const TAB_COPY = {
  before: { ar: 'قبل القرار', en: 'Before the decision' },
  execution: { ar: 'قيد التنفيذ', en: 'Being executed' },
};

// The card's one button, by the request's stage (owner, follow-up 36 and 54ج B).
const NEXT_STEP = {
  new: { kind: 'status', to: 'in_progress', forward: true, ar: 'بدء المتابعة', en: 'Start following up' },
  in_progress: { kind: 'status', to: 'awaiting_quote', icon: Tag, ar: 'تحديد السعر', en: 'Set the price' },
  replied: { kind: 'status', to: 'awaiting_quote', icon: Tag, ar: 'تحديد السعر', en: 'Set the price' },
  awaiting_quote: { kind: 'status', to: 'awaiting_customer', icon: Send, ar: 'أرسل السعر للزبون', en: 'Send the price to the customer' },
  awaiting_customer: { kind: 'dialog', dialog: 'accept', icon: Check, ar: 'قبول', en: 'Accept' },
  processing: { kind: 'advance', to: 'shipped', icon: Truck, ar: 'تم الشحن', en: 'Mark as shipped' },
  shipped: { kind: 'dialog', dialog: 'deliver', icon: PackageCheck, ar: 'تم التسليم', en: 'Mark as delivered' },
};

// The badge a merged column puts on a card, so the admin sees which stage it is at.
const CARD_BADGE = {
  replied: 'replied',
  awaiting_quote: 'awaiting_quote',
  awaiting_customer: 'awaiting_customer',
};

export default function RequestsBoard({ prototype, english, notify }) {
  const store = useRequestsStore({ failSaves: prototype.state === 'save-error' });
  const actions = useRequestActions({ store, notify, english });
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null);
  const selectedKey = prototype.requestKey;
  const { markRead } = store;
  const t = (ar, en) => (english ? en : ar);

  const board = useMemo(() => store.list.filter(onBoard), [store.list]);
  const visible = useMemo(() => filterRequests(board, { type, search }), [board, type, search]);
  const typeCounts = useMemo(() => countRequests(board), [board]);
  const counts = useMemo(() => countRequests(visible), [visible]);
  const active = store.list.find((r) => r.key === selectedKey) ?? null;
  const state = listStatus(prototype.state, board);
  // A search that matches only the other tab's requests opens that tab.
  const tab = prototype.tab
    ?? (counts.before === 0 && counts.execution > 0 ? 'execution' : 'before');
  const columns = useMemo(
    () => BOARD_TABS[tab].map((column) => ({ column, items: visible.filter((r) => columnOf(r) === column) })),
    [visible, tab],
  );
  const phoneColumn = BOARD_TABS[tab].includes(prototype.column) ? prototype.column : BOARD_TABS[tab][0];
  const otherTab = tab === 'before' ? 'execution' : 'before';
  const openDialog = (kind, request) => setDialog({ kind, key: request.key });
  const dialogRequest = dialog ? store.list.find((r) => r.key === dialog.key) : null;

  useEffect(() => {
    if (selectedKey) markRead(selectedKey);
  }, [selectedKey, markRead]);

  const dialogs = (
    <RequestDialog kind={dialog?.kind} request={dialogRequest} english={english} actions={actions} onClose={() => setDialog(null)} />
  );

  if (active && state === 'ready') {
    return (
      <>
        <RequestPage
          request={active}
          english={english}
          actions={actions}
          onDialog={openDialog}
          decisionVariant={decisionVariantOf(prototype)}
          forcePhotoError={prototype.state === 'photo-error'}
          onBack={() => {
            // Back to the tab that holds the request now (an accepted request moved to «قيد التنفيذ»).
            if (onBoard(active)) setBoardTab(tabOf(active));
            openRequestParam(null);
          }}
          backLabel={t('العودة إلى اللوحة', 'Back to the board')}
          onMarkUnread={() => { store.markUnread(active.key); openRequestParam(null); }}
        />
        {dialogs}
      </>
    );
  }

  return (
    <div className={s.wrap}>
      <div className={s.toolbar}>
        <div className={s.typeSwitch} role="group" aria-label={t('نوع الطلب', 'Request type')}>
          {[
            ['all', t('كل الطلبات', 'All requests'), typeCounts.all],
            ['special_order', t('المخصصة', 'Custom'), typeCounts.special_order],
            ['wholesale', t('الجملة', 'Wholesale'), typeCounts.wholesale],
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
          placeholder={t('زبون أو جهة أو منتج أو رقم', 'Customer, organization, product or number')}
          aria-label={t('بحث في الطلبات', 'Search requests')}
        />
      </div>

      <div className={s.stageTabs} role="tablist" aria-label={t('مراحل اللوحة', 'Board stages')}>
        {Object.keys(BOARD_TABS).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`board-tab-${key}`}
            aria-selected={tab === key}
            aria-controls="board-panel"
            className={s.stageTab}
            onClick={() => setBoardTab(key)}
          >
            <span className={s.stageTabName}>
              {TAB_COPY[key][english ? 'en' : 'ar']}
              <span className={s.stageTabCount}>{formatNumber(counts[key], english)}</span>
            </span>
            <span className={s.stageTabStages}>
              {BOARD_TABS[key].map((column) => statusLabel(column, english)).join(' · ')}
            </span>
          </button>
        ))}
      </div>

      <div id="board-panel" role="tabpanel" aria-labelledby={`board-tab-${tab}`} className={s.boardPanel}>
        {state !== 'ready' ? (
          <div className={s.statePanel}><ListState status={state} english={english} onRetry={() => setRequestsState('ok')} rows={4} /></div>
        ) : visible.length === 0 ? (
          <div className={s.statePanel}><NoMatches english={english} onClear={() => { setType('all'); setSearch(''); }} /></div>
        ) : (
          <>
            {search && counts[otherTab] > 0 ? (
              <p className={s.otherTabHint}>
                {t(
                  `يطابق البحث أيضاً ${formatNumber(counts[otherTab], false)} في «${TAB_COPY[otherTab].ar}».`,
                  `The search also matches ${counts[otherTab]} in ${TAB_COPY[otherTab].en}.`,
                )}
                {' '}
                <button type="button" className={s.linkBtn} onClick={() => setBoardTab(otherTab)}>{t('عرضها', 'Show them')}</button>
              </p>
            ) : null}
            <div className={s.columnPicker} role="radiogroup" aria-label={t('العمود المعروض', 'Column in view')}>
              {columns.map(({ column, items }) => (
                <button
                  key={column}
                  type="button"
                  role="radio"
                  aria-checked={phoneColumn === column}
                  data-status={column}
                  onClick={() => setBoardColumn(column)}
                >
                  <span className={s.columnDot} aria-hidden="true" />
                  {statusLabel(column, english)}
                  <span className={s.count}>{formatNumber(items.length, english)}</span>
                </button>
              ))}
            </div>
            <div className={s.board} data-columns={columns.length}>
              {columns.map(({ column, items }) => (
                <section
                  key={column}
                  className={s.column}
                  data-status={column}
                  data-current={phoneColumn === column ? '' : undefined}
                  aria-label={statusLabel(column, english)}
                >
                  <h3 className={s.columnHead}>
                    <span className={s.columnDot} aria-hidden="true" />
                    <span className={s.columnName}>{statusLabel(column, english)}</span>
                    <span className={s.count}>{formatNumber(items.length, english)}</span>
                  </h3>
                  <div className={s.cards}>
                    {items.length === 0 ? (
                      <p className={s.columnEmpty}>{t('لا طلبات في هذه المرحلة.', 'No requests at this stage.')}</p>
                    ) : items.map((request) => (
                      <RequestCard key={request.key} request={request} english={english} actions={actions} onDialog={openDialog} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
      {dialogs}
    </div>
  );
}

/** The small messages button: opens the linked conversation, or starts one. */
function MessagesIcon({ request, english, actions }) {
  const busy = actions.busyKey === `contact:${request.key}`;
  const unread = request.support_conversation?.unread;
  const label = request.support_conversation
    ? (english ? 'Messages with the customer' : 'الرسائل مع الزبون')
    : (english ? 'Message the customer' : 'مراسلة الزبون');
  const unreadText = english ? `${unread} unread` : `${formatNumber(unread ?? 0, false)} غير مقروءة`;
  return (
    <button
      type="button"
      className={s.messagesBtn}
      disabled={busy}
      aria-busy={busy}
      onClick={() => actions.messages(request)}
      aria-label={unread ? `${label} (${unreadText})` : label}
      title={label}
    >
      <MessagesSquare size={17} aria-hidden="true" />
      {unread ? <span className={s.messagesCount} aria-hidden="true">{formatNumber(unread, english)}</span> : null}
    </button>
  );
}

function RequestCard({ request, english, actions, onDialog }) {
  const executing = isExecuting(request);
  const next = NEXT_STEP[request.status];
  const pending = actions.busyKey === `status:${request.key}`;
  const failed = actions.errorKey === request.key;
  const quantity = totalQuantity(request.items);
  const badge = CARD_BADGE[request.status];
  const t = (ar, en) => (english ? en : ar);
  const NextIcon = next.forward ? (english ? ArrowRight : ArrowLeft) : next.icon;

  function move() {
    if (next.kind === 'dialog') onDialog(next.dialog, request);
    else if (next.kind === 'advance') actions.advance(request, next.to);
    else actions.changeStatus(request, next.to);
  }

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
        {badge ? <span className={s.cardBadge}><StatusPill status={badge} english={english} short /></span> : null}
        <span className={s.cardFacts}>
          {executing ? (
            <span>{t(`السعر المتفق عليه ${formatMoney(request.decision.price, false)}`, `Agreed ${formatMoney(request.decision.price, true)}`)}</span>
          ) : (
            <>
              <span>{english ? `${formatNumber(quantity, true)} item${quantity === 1 ? '' : 's'}` : `الكمية ${formatNumber(quantity, false)}`}</span>
              {budgetText(request, english) ? <span>{t(`الميزانية ${budgetText(request, false)}`, `Budget ${budgetText(request, true)}`)}</span> : null}
            </>
          )}
        </span>
        {request.type_key === 'wholesale' ? <span className={s.flagRow}><DeliveryFlag request={request} english={english} /></span> : null}
      </button>
      <div className={s.cardFooter}>
        <button type="button" className={s.moveBtn} disabled={pending} onClick={move}>
          {pending ? t('جارٍ الحفظ...', 'Saving...') : (
            <>
              <NextIcon size={15} aria-hidden="true" />
              {next[english ? 'en' : 'ar']}
            </>
          )}
        </button>
        <MessagesIcon request={request} english={english} actions={actions} />
      </div>
      {failed ? <p className={s.cardError} role="alert">{t('لم يُحفظ. أعد المحاولة.', 'Not saved. Try again.')}</p> : null}
    </article>
  );
}

/**
 * One request on its own page. The board and the log both open it.
 * The decision section has three variants (R1 to R3); the rest of the page is design C.
 * @param onDialog `(kind, request)` opens the accept, reject, close, cancel or deliver dialog
 * @param onMarkUnread omitted where unread does not apply (the log)
 */
export function RequestPage({
  request, english, actions, onDialog, decisionVariant = 1, forcePhotoError, onBack, backLabel, onMarkUnread,
}) {
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const t = (ar, en) => (english ? en : ar);
  const decision = (placement) => (
    <DecisionSection
      variant={decisionVariant}
      placement={placement}
      request={request}
      english={english}
      actions={actions}
      onDialog={onDialog}
      onMarkUnread={onMarkUnread}
    />
  );
  return (
    <div className={`${scopeClass} ${s.page}`} data-decision={decisionVariant}>
      <nav className={s.crumbs} aria-label={t('مسار الصفحة', 'Breadcrumb')}>
        <button type="button" className={s.backBtn} onClick={onBack}>
          <BackIcon size={16} aria-hidden="true" />
          {backLabel}
        </button>
        <span aria-hidden="true">/</span>
        <span>{requestReference(request, english)}</span>
      </nav>

      {decisionVariant === 2 ? decision('header') : (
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
          {onMarkUnread ? (
            <button type="button" className={s.unreadBtn} onClick={onMarkUnread}>
              <Mail size={14} aria-hidden="true" />
              {t('تحديد كغير مقروء', 'Mark unread')}
            </button>
          ) : null}
        </header>
      )}

      {decisionVariant === 1 ? decision('band') : null}

      <div className={s.pageGrid}>
        {decisionVariant === 3 ? <div className={s.decisionArea}>{decision('timeline')}</div> : null}
        <div className={s.main}>
          <section className={s.panel} aria-labelledby="c-items">
            <h3 id="c-items" className={s.panelTitle}>{t('المنتجات المطلوبة', 'Requested products')}</h3>
            <RequestItems request={request} english={english} />
          </section>
          <section className={s.panel} aria-labelledby="c-details">
            <h3 id="c-details" className={s.panelTitle}>{t('تفاصيل الطلب', 'Request details')}</h3>
            <RequestFacts request={request} english={english} />
          </section>
          <ReplyNote request={request} english={english} />
        </div>
        <aside className={s.aside}>
          {decisionVariant !== 3 ? decision('aside') : null}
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
