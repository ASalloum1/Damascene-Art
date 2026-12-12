// The admin's board of custom and wholesale requests (spec #245), ported from the
// approved prototype, variant C (#244, 59788eac, approved 11 Dec 2026): one column per
// stage before the decision and one for accepted requests being executed. Each card
// moves to its next stage with one button and carries the request's actions: the site
// messages with the customer, accept (with the agreed price) and reject; an accepted
// card steps through the online-order statuses and records the amounts collected.
// Delivered, rejected and closed requests leave the board for the log («السجلّ»), so the
// board keeps its six columns. «رفض» on a card opens the dialog that ends a request,
// with «رفض» (the store declines it) or «إغلاق» (the inquiry ended, or the customer chose
// not to go on); the request's page has a button for each (bc84f058, proposed by the
// prototype session and pending the owner's look).
// Opening a card replaces the board with the request's own page. Phones show one
// column at a time.
//
// A button whose action has no handler renders disabled (see useRequestActions). #260 wires
// the stage step, accept, reject, close, the execution steps and «إلغاء الطلب»; the last is not
// in the prototype (one button in the stage panel of an accepted request, pending the owner's look).
// SEAM(#263) collected amounts. SEAM(#262) «الرسائل». The type chips filter and count custom and
// wholesale requests (#259).

import { useMemo, useState } from 'react';
import {
  Archive, ArrowLeft, ArrowRight, Ban, Check, CheckCircle2, Circle, CircleSlash, Mail, MessagesSquare, Wallet,
} from 'lucide-react';
import {
  ContactBlock, CustomerSees, DeliveryFlag, ListState, MoneySummary, NoMatches, ReplyNote, RequestFacts, RequestItems,
  RequestPhoto, StatusPicker, StatusPill, TypeTag, UnreadDot, budgetText, scopeClass, useRequestActions, whatLine,
} from './RequestParts.jsx';
import RequestDialog from './RequestDialogs.jsx';
import {
  BOARD_COLUMNS, EXECUTION_STATUSES, STATUSES, collectedAmount, columnOf, countRequests, filterRequests, formatAge,
  formatDate, formatMoney, formatNumber, isExecuting, isOpen, nextExecutionStatus, onBoard, requestReference,
  shortStatusLabel, statusLabel, totalQuantity,
} from './requestsModel.js';
import p from './RequestParts.module.css';
import s from './RequestsBoard.module.css';

// The one forward step on each card before the decision.
const NEXT_STEP = {
  new: { to: 'in_progress', ar: 'بدء المعالجة', en: 'Start working on it' },
  in_progress: { to: 'replied', ar: 'تم الرد على الزبون', en: 'Mark as replied' },
  replied: { to: 'awaiting_quote', ar: 'تحويل إلى التسعير', en: 'Move to pricing' },
  awaiting_quote: { to: 'awaiting_customer', ar: 'أُرسل السعر للزبون', en: 'Price sent to the customer' },
};

const EXECUTION_STEP = {
  shipped: { ar: 'تم الشحن', en: 'Mark as shipped' },
  completed: { ar: 'تم التسليم', en: 'Mark as delivered' },
};

/**
 * @param requests every request, in the board's shape (`fromApi`)
 * @param status 'loading' | 'error' | 'ready'
 * @param selectedId the request open on its own page (`?request=`), or null
 * @param onOpen `(id | null)` opens a request, or returns to the board
 * @param onMarkUnread `(request)` marks it unread and returns to the board
 * @param handlers the saves the server supports (see useRequestActions)
 */
export default function RequestsBoard({
  requests, status, onRetry, selectedId, onOpen, onMarkUnread, english, notify, handlers,
}) {
  const actions = useRequestActions({ handlers, notify, english });
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');
  const [phoneColumn, setPhoneColumn] = useState('new');
  const [dialog, setDialog] = useState(null);
  const t = (ar, en) => (english ? en : ar);

  const board = useMemo(() => requests.filter(onBoard), [requests]);
  const visible = useMemo(() => filterRequests(board, { type, search }), [board, type, search]);
  const counts = useMemo(() => countRequests(board), [board]);
  const columns = useMemo(
    () => BOARD_COLUMNS.map((column) => ({ column, items: visible.filter((r) => columnOf(r) === column) })),
    [visible],
  );
  // A notification can open a request that has left the board (decided), so look in every request.
  const active = selectedId ? requests.find((r) => r.id === selectedId) ?? null : null;
  const state = status === 'ready' && board.length === 0 ? 'empty' : status;
  const openDialog = (kind, request) => setDialog({ kind, key: request.key });
  const dialogRequest = dialog ? requests.find((r) => r.key === dialog.key) : null;

  const dialogs = (
    <RequestDialog kind={dialog?.kind} request={dialogRequest} english={english} actions={actions} onClose={() => setDialog(null)} />
  );

  if (active) {
    return (
      <>
        <RequestPage
          request={active}
          english={english}
          actions={actions}
          onDialog={openDialog}
          onBack={() => onOpen(null)}
          backLabel={t('العودة إلى اللوحة', 'Back to the board')}
          onMarkUnread={onMarkUnread ? () => onMarkUnread(active) : undefined}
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
            ['all', t('كل الطلبات', 'All requests'), counts.all],
            ['custom', t('المخصصة', 'Custom'), counts.custom],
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
          placeholder={t('زبون أو جهة أو منتج أو رقم', 'Customer, organization, product or number')}
          aria-label={t('بحث في الطلبات', 'Search requests')}
        />
      </div>

      {state !== 'ready' ? (
        <div className={s.statePanel}><ListState status={state} english={english} onRetry={onRetry} rows={4} /></div>
      ) : visible.length === 0 ? (
        <div className={s.statePanel}><NoMatches english={english} onClear={() => { setType('all'); setSearch(''); }} /></div>
      ) : (
        <>
          <div className={s.phoneColumns} role="tablist" aria-label={t('المرحلة', 'Stage')}>
            {columns.map(({ column, items }) => (
              <button key={column} type="button" role="tab" aria-selected={phoneColumn === column} data-status={column} onClick={() => setPhoneColumn(column)}>
                {shortStatusLabel(column, english)}
                <span className={s.count}>{formatNumber(items.length, english)}</span>
              </button>
            ))}
          </div>
          <div className={s.board}>
            {columns.map(({ column, items }) => (
              <section
                key={column}
                className={s.column}
                data-status={column}
                data-phone-visible={phoneColumn === column ? '' : undefined}
                aria-label={statusLabel(column, english)}
              >
                <h3 className={s.columnHead}>
                  <span className={s.columnDot} aria-hidden="true" />
                  <span className={s.columnName}>{statusLabel(column, english)}</span>
                  <span className={s.count}>{formatNumber(items.length, english)}</span>
                </h3>
                {column === 'execution' ? (
                  <p className={s.columnNote}>{t('بعد القبول: قيد التجهيز، ثم تم الشحن، ثم تم التسليم.', 'After acceptance: Preparing, Shipped, then Delivered.')}</p>
                ) : null}
                <div className={s.cards}>
                  {items.length === 0 ? (
                    <p className={s.columnEmpty}>{t('لا طلبات في هذه المرحلة.', 'No requests at this stage.')}</p>
                  ) : items.map((request) => (
                    <RequestCard key={request.key} request={request} english={english} actions={actions} onDialog={openDialog} onOpen={onOpen} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
      {dialogs}
    </div>
  );
}

function MessagesButton({ request, english, actions }) {
  const busy = actions.busyKey === `contact:${request.key}`;
  const unread = request.support_conversation?.unread;
  // SEAM(#262): opens or starts the site conversation about this request.
  const open = actions.messagesFor(request);
  return (
    <button type="button" className={s.actionBtn} disabled={busy || !open} onClick={() => open?.(request)}>
      <MessagesSquare size={14} aria-hidden="true" />
      {busy ? (english ? 'Starting...' : 'جارٍ البدء...') : (english ? 'Messages' : 'الرسائل')}
      {unread ? <span className={s.actionCount}>{formatNumber(unread, english)}</span> : null}
    </button>
  );
}

function RequestCard({ request, english, actions, onDialog, onOpen }) {
  const executing = isExecuting(request);
  const nextExecution = executing ? nextExecutionStatus(request.status) : null;
  const next = executing ? { to: nextExecution, ...EXECUTION_STEP[nextExecution] } : NEXT_STEP[request.status];
  const pending = actions.busyKey === `status:${request.key}`;
  const failed = actions.errorKey === request.key;
  const NextIcon = english ? ArrowRight : ArrowLeft;
  const quantity = totalQuantity(request.items);
  const paidInFull = executing && collectedAmount(request) >= (request.decision?.price ?? 0);
  const t = (ar, en) => (english ? en : ar);
  // SEAM(#263): collected amounts.
  const moveAction = executing ? actions.advance : actions.changeStatus;
  const canDecide = Boolean(actions.accept);

  function move() {
    moveAction?.(request, next.to);
  }

  return (
    <article className={s.card} data-unread={request.unread ? '' : undefined}>
      <button type="button" className={s.cardOpen} onClick={() => onOpen(request.id)}>
        <span className={s.cardTop}>
          <TypeTag type={request.type} english={english} compact />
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
        {executing ? (
          <span className={s.cardFacts}>
            <StatusPill status={request.status} english={english} />
            <span>
              {t(
                `المحصّل ${formatMoney(collectedAmount(request), false)} من ${formatMoney(request.decision?.price ?? 0, false)}`,
                `${formatMoney(collectedAmount(request), true)} of ${formatMoney(request.decision?.price ?? 0, true)} collected`,
              )}
            </span>
          </span>
        ) : (
          <span className={s.cardFacts}>
            <span>{english ? `${formatNumber(quantity, true)} item${quantity === 1 ? '' : 's'}` : `الكمية ${formatNumber(quantity, false)}`}</span>
            {budgetText(request, english) ? <span>{t(`الميزانية ${budgetText(request, false)}`, `Budget ${budgetText(request, true)}`)}</span> : null}
          </span>
        )}
        {request.type === 'wholesale' ? <span className={s.flagRow}><DeliveryFlag request={request} english={english} /></span> : null}
      </button>
      <div className={s.cardFooter}>
        {next ? (
          <button type="button" className={s.moveBtn} disabled={pending || !moveAction} onClick={move}>
            {pending ? t('جارٍ الحفظ...', 'Saving...') : (
              <>
                {next[english ? 'en' : 'ar']}
                <NextIcon size={14} aria-hidden="true" />
              </>
            )}
          </button>
        ) : (
          <button type="button" className={s.moveBtn} disabled={!canDecide} onClick={() => onDialog('accept', request)}>
            <Check size={14} aria-hidden="true" />
            {t('قبول بالسعر المتفق عليه', 'Accept at the agreed price')}
          </button>
        )}
        <div className={s.cardActions}>
          <MessagesButton request={request} english={english} actions={actions} />
          {executing ? (
            <button type="button" className={s.actionBtn} onClick={() => onDialog('payment', request)} disabled={paidInFull || !actions.recordPayment}>
              <Wallet size={14} aria-hidden="true" />
              {paidInFull ? t('حُصّل كاملاً', 'Paid in full') : t('تسجيل مبلغ', 'Record amount')}
            </button>
          ) : (
            <>
              {next ? (
                <button type="button" className={s.actionBtn} data-tone="success" disabled={!canDecide} onClick={() => onDialog('accept', request)}>
                  <Check size={14} aria-hidden="true" />
                  {t('قبول', 'Accept')}
                </button>
              ) : null}
              <button type="button" className={s.actionBtn} data-tone="danger" disabled={!actions.reject && !actions.close} onClick={() => onDialog('reject', request)}>
                <Ban size={14} aria-hidden="true" />
                {t('رفض', 'Reject')}
              </button>
            </>
          )}
        </div>
      </div>
      {failed ? <p className={s.cardError} role="alert">{actions.errorText}</p> : null}
    </article>
  );
}

/** The stages before the decision, or, once accepted, the online-order steps. */
function StageTrack({ request, english }) {
  const accepted = request.decision?.kind === 'accepted';
  const steps = accepted ? EXECUTION_STATUSES : STATUSES;
  const reached = steps.indexOf(request.status);
  return (
    <ol className={s.track} aria-label={english ? 'Stages' : 'المراحل'}>
      {accepted ? (
        <li data-done="">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>{english ? 'Accepted' : 'مقبول'}</span>
          <span className={s.trackDate}>{formatDate(request.decision.at, english, true)}</span>
        </li>
      ) : null}
      {steps.map((status, index) => {
        const done = index <= reached;
        const Icon = done ? CheckCircle2 : Circle;
        return (
          <li key={status} data-done={done ? '' : undefined} aria-current={index === reached ? 'step' : undefined}>
            <Icon size={16} aria-hidden="true" />
            <span>{statusLabel(status, english)}</span>
            {!accepted && index === 0 ? <span className={s.trackDate}>{formatDate(request.date, english, true)}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** The decision: accept, reject or close while open; what was decided, when, and why, after. */
function DecisionPanel({ request, english, actions, onDialog }) {
  const t = (ar, en) => (english ? en : ar);
  const { decision } = request;
  let body;
  if (!decision) {
    body = (
      <>
        <p className={s.panelLead}>
          {t(
            'بعد الاتفاق مع الزبون على السعر اقبل الطلب. ارفضه إن كان المتجر لن ينفّذه، وأغلقه إن انتهى الاستفسار أو لم يتابع الزبون.',
            'Once you agree a price with the customer, accept the request. Reject it if the store will not make it; close it if the inquiry ended or the customer did not go on.',
          )}
        </p>
        <div className={s.decisionButtons}>
          <button type="button" className={p.btn} data-tone="primary" disabled={!actions.accept} onClick={() => onDialog('accept', request)}>
            <Check size={15} aria-hidden="true" />
            {t('قبول الطلب', 'Accept')}
          </button>
          <button type="button" className={p.btn} data-tone="danger-soft" disabled={!actions.reject} onClick={() => onDialog('reject', request)}>
            <Ban size={15} aria-hidden="true" />
            {t('رفض الطلب', 'Reject')}
          </button>
          <button type="button" className={p.btn} disabled={!actions.close} onClick={() => onDialog('close', request)}>
            <Archive size={15} aria-hidden="true" />
            {t('إغلاق الطلب', 'Close')}
          </button>
        </div>
      </>
    );
  } else if (decision.kind === 'accepted') {
    const { cancellation } = request;
    body = (
      <>
        <p className={s.decisionDone} data-kind="accepted">
          <CheckCircle2 size={16} aria-hidden="true" />
          {t(
            `قُبل في ${formatDate(decision.at, false, true)} بسعر ${formatMoney(decision.price, false)}.`,
            `Accepted on ${formatDate(decision.at, true, true)} at ${formatMoney(decision.price, true)}.`,
          )}
        </p>
        {/* «ملغي» (#260): stopped after acceptance; the agreed price stays above. */}
        {request.status === 'cancelled' ? (
          <div className={s.decisionDone} data-kind="cancelled">
            <CircleSlash size={16} aria-hidden="true" />
            <span>
              {cancellation?.at
                ? t(`أُلغي في ${formatDate(cancellation.at, false, true)}.`, `Cancelled on ${formatDate(cancellation.at, true, true)}.`)
                : t('أُلغي.', 'Cancelled.')}
              {cancellation?.reason ? (
                <span className={s.decisionReason}>
                  {t('السبب: ', 'Reason: ')}
                  <bdi>{cancellation.reason}</bdi>
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
      </>
    );
  } else {
    const closed = decision.kind === 'closed';
    const EndIcon = closed ? Archive : Ban;
    body = (
      <div className={s.decisionDone} data-kind={decision.kind}>
        <EndIcon size={16} aria-hidden="true" />
        <span>
          {/* A request rejected or closed before #258 has no decision date. */}
          {closed
            ? (decision.at
              ? t(`أُغلق في ${formatDate(decision.at, false, true)}.`, `Closed on ${formatDate(decision.at, true, true)}.`)
              : t('أُغلق.', 'Closed.'))
            : (decision.at
              ? t(`رُفض في ${formatDate(decision.at, false, true)}.`, `Rejected on ${formatDate(decision.at, true, true)}.`)
              : t('رُفض.', 'Rejected.'))}
          {decision.reason ? (
            <span className={s.decisionReason}>
              {closed ? t('ملاحظة: ', 'Note: ') : t('السبب: ', 'Reason: ')}
              <bdi>{decision.reason}</bdi>
            </span>
          ) : null}
        </span>
      </div>
    );
  }
  return (
    <section className={s.panel} aria-labelledby="c-decision">
      <h3 id="c-decision" className={s.panelTitle}>{t('القرار', 'Decision')}</h3>
      {body}
      <CustomerSees request={request} english={english} />
    </section>
  );
}

/**
 * One request on its own page. The board and the log both open it.
 * @param onDialog `(kind, request)` opens the accept, reject, close, cancel or payment dialog
 * @param onMarkUnread omitted where unread does not apply (the log)
 */
export function RequestPage({ request, english, actions, onDialog, onBack, backLabel, onMarkUnread }) {
  const BackIcon = english ? ArrowLeft : ArrowRight;
  const t = (ar, en) => (english ? en : ar);
  const nextExecution = isExecuting(request) ? nextExecutionStatus(request.status) : null;
  const pending = actions.busyKey === `status:${request.key}`;
  const accepted = request.decision?.kind === 'accepted';
  const paidInFull = accepted && collectedAmount(request) >= (request.decision.price ?? 0);
  return (
    <div className={`${scopeClass} ${s.page}`}>
      <nav className={s.crumbs} aria-label={t('مسار الصفحة', 'Breadcrumb')}>
        <button type="button" className={s.backBtn} onClick={onBack}>
          <BackIcon size={16} aria-hidden="true" />
          {backLabel}
        </button>
        <span aria-hidden="true">/</span>
        <span>{requestReference(request, english)}</span>
      </nav>

      <header className={s.pageHead}>
        <div>
          <p className={s.pageRef}>
            <TypeTag type={request.type} english={english} />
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

      <div className={s.pageGrid}>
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
          <section className={s.panel} aria-labelledby="c-stage">
            <h3 id="c-stage" className={s.panelTitle}>{t('المرحلة', 'Stage')}</h3>
            {['rejected', 'closed', 'cancelled'].includes(request.status) ? (
              <p className={s.pageRef}><StatusPill status={request.status} english={english} /></p>
            ) : (
              <StageTrack request={request} english={english} />
            )}
            {isOpen(request) ? <StatusPicker request={request} english={english} actions={actions} label={false} /> : null}
            {nextExecution ? (
              <button type="button" className={p.btn} data-tone="primary" disabled={pending || !actions.advance} onClick={() => actions.advance?.(request, nextExecution)}>
                {pending ? t('جارٍ الحفظ...', 'Saving...') : EXECUTION_STEP[nextExecution][english ? 'en' : 'ar']}
              </button>
            ) : null}
            {nextExecution && actions.errorKey === request.key ? (
              <p className={s.cardError} role="alert">{actions.errorText}</p>
            ) : null}
            {nextExecution ? (
              <button type="button" className={p.btn} data-tone="danger-soft" disabled={pending || !actions.cancel} onClick={() => onDialog('cancel', request)}>
                <CircleSlash size={15} aria-hidden="true" />
                {t('إلغاء الطلب', 'Cancel the request')}
              </button>
            ) : null}
          </section>
          <DecisionPanel request={request} english={english} actions={actions} onDialog={onDialog} />
          {accepted ? (
            <section className={s.panel} aria-labelledby="c-money">
              <h3 id="c-money" className={s.panelTitle}>{t('المبالغ المحصّلة', 'Amounts collected')}</h3>
              <MoneySummary request={request} english={english} />
              <button type="button" className={p.btn} data-tone="secondary" disabled={paidInFull || !actions.recordPayment} onClick={() => onDialog('payment', request)}>
                <Wallet size={15} aria-hidden="true" />
                {paidInFull ? t('حُصّل المبلغ كاملاً', 'Collected in full') : t('تسجيل مبلغ محصّل', 'Record a collected amount')}
              </button>
            </section>
          ) : null}
          <section className={s.panel} aria-labelledby="c-photo">
            <h3 id="c-photo" className={s.panelTitle}>{t('الصورة المرجعية', 'Reference photo')}</h3>
            <RequestPhoto request={request} english={english} />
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
