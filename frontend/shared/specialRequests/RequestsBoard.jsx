// The admin's board of custom and wholesale requests (spec #245), prototype round 4 (owner,
// 12 Dec 2026): it answers «الدور عند مين؟», whose turn is it. Three columns fill the board
// at every desktop width: «بانتظارنا» (new first, badged «جديد»; then the requests we are
// talking about and pricing), «بانتظار العميل» (we sent the price) and «قيد التنفيذ»
// (preparing, shipped). No route line above them (owner, round 5).
// Each card has one button, and it does exactly what it says: «أرسل السعر للعميل»,
// «العميل وافق», «تم الشحن», then «تم التسليم» (asks for the amount received). Reject, close
// and cancel are on the request's own page. A card that changes column says where it went
// (the toast), and one that leaves the board for the log leaves a notice with a link to it.
// Phones show one column at a time. Opening a card replaces the board with the request page.

import { useId, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, History, MessageSquareText, PackageCheck, Search, ThumbsUp, Truck, X } from 'lucide-react';
import SendIcon from '../SendIcon.jsx';
import { countWords } from '../countWords.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import look from '../tabLook.module.css';
import { useTabKeys } from '../useTabKeys.js';
import { ListState, NoMatches, StatusPill, TypeTag, UnreadDot, budgetText, useRequestActions, useSettledPress, whatLine } from './RequestParts.jsx';
import RequestDialog from './RequestDialogs.jsx';
import RequestPage from './RequestPage.jsx';
import RestorationCardNote from './restoration/RestorationCardNote.jsx';
import {
  LANES, LANE_META, countRequests, filterRequests, formatAge, formatMoney, formatNumber, laneLabel,
  laneRequests, mainAction, onBoard, requestKind, totalQuantity,
} from './requestsModel.js';
import s from './RequestsBoard.module.css';

const pick = (english, ar, en) => (english ? en : ar);

/** The one button on a card, by stage. `dialog` opens a dialog; `to` saves the next step at once. */
export function nextStep(request) {
  switch (request.status) {
    case 'awaiting_customer':
      return { dialog: 'accept', icon: ThumbsUp, label: ['العميل وافق', 'Customer approved'] };
    case 'processing':
      return { to: 'shipped', icon: Truck, label: ['تم الشحن', 'Mark as shipped'] };
    case 'shipped':
      return { dialog: 'deliver', icon: PackageCheck, label: ['تم التسليم', 'Mark as delivered'] };
    case 'new':
    case 'in_progress':
    case 'replied':
    case 'awaiting_quote':
      return { dialog: 'quote', icon: SendIcon, label: ['أرسل السعر للعميل', 'Send the price to the customer'] };
    default:
      return null;
  }
}

/**
 * @param requests every request, in the board's shape (`fromApi`)
 * @param status 'loading' | 'error' | 'ready'
 * @param loadError the failed load's error, for its reason
 * @param filters `{ search, type, turn }`: `turn` is the column a phone shows
 * @param onFilters `(changed)` puts changed filters in the URL
 * @param selectedId the request open on its own page (`?request=`), or null
 * @param onOpen `(id | null)` opens a request, or returns to where it was opened from
 * @param onMarkUnread `(request)` marks it unread and returns to the board
 * @param onShowLog opens the log (a notice's «فتح السجلّ»)
 * @param handlers the saves the server supports (see useRequestActions)
 */
export default function RequestsBoard({
  requests, status, loadError, onRetry, filters, onFilters, selectedId, onOpen, onMarkUnread, onShowLog, backLabel, english, notify, handlers,
}) {
  const actions = useRequestActions({ handlers, notify, english });
  const { search, type, turn: phoneLane } = filters;
  const laneId = useId();
  const { listProps, tabProps } = useTabKeys({
    active: phoneLane, onSelect: (turn) => onFilters({ turn }), panelId: (lane) => `${laneId}-${lane}`,
  });
  const [dialog, setDialog] = useState(null);
  // The requests that left the board from here, each with a notice saying where they went.
  const [departed, setDeparted] = useState([]);
  // The card that just changed column, outlined for a moment so the eye finds it.
  const [movedKey, setMovedKey] = useState(null);
  const t = (ar, en) => pick(english, ar, en);

  const board = useMemo(() => requests.filter(onBoard), [requests]);
  const visible = useMemo(() => filterRequests(board, { type, search }), [board, type, search]);
  const counts = useMemo(() => countRequests(board), [board]);
  const lanes = useMemo(() => LANES.map((lane) => ({ lane, items: laneRequests(visible, lane) })), [visible]);
  // A notification or the log can open a request that has left the board, so look in every request.
  const active = selectedId ? requests.find((r) => r.id === selectedId) ?? null : null;
  const state = status === 'ready' && board.length === 0 && departed.length === 0 ? 'empty' : status;
  const openDialog = (kind, request) => setDialog({ kind, key: request.key });
  const dialogRequest = dialog ? requests.find((r) => r.key === dialog.key) : null;

  function moved(request, saved, kind) {
    if (!saved) return;
    if (kind === 'deliver') {
      setDeparted((list) => [{ key: request.key, id: request.id, kind: requestKind(request) }, ...list.filter((d) => d.key !== request.key)]);
    } else {
      setMovedKey(request.key);
      window.setTimeout(() => setMovedKey((key) => (key === request.key ? null : key)), 2400);
    }
  }

  const dialogs = (
    <RequestDialog
      kind={dialog?.kind}
      request={dialogRequest}
      english={english}
      actions={actions}
      onClose={() => setDialog(null)}
      onSaved={active ? undefined : moved}
    />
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
          backLabel={backLabel}
          onShowLog={onShowLog}
          onMarkUnread={onMarkUnread && onBoard(active) ? () => onMarkUnread(active) : undefined}
        />
        {dialogs}
      </>
    );
  }

  async function shipFromCard(request, to) {
    moved(request, await actions.advance?.(request, to), 'advance');
  }

  return (
    <div className={s.wrap}>
      <div className={s.toolbar}>
        <label className={s.searchField}>
          <Search size={16} aria-hidden="true" />
          <input
            dir="auto"
            type="search"
            value={search}
            onChange={(event) => onFilters({ search: event.target.value })}
            placeholder={t('ابحث باسم العميل أو الجهة أو المنتج أو الرقم', 'Search by customer, organization, product or number')}
            aria-label={t('بحث في الطلبات', 'Search requests')}
          />
        </label>
        <div className={s.typeSwitch} role="group" aria-label={t('نوع الطلب', 'Request type')}>
          {[
            ['all', t('كل الطلبات', 'All requests'), counts.all],
            ['custom', t('المخصصة', 'Custom'), counts.custom],
            ['wholesale', t('الجملة', 'Wholesale'), counts.wholesale],
          ].map(([key, label, count]) => (
            <button key={key} type="button" className={look.sectionTab} aria-pressed={type === key} onClick={() => onFilters({ type: key })}>
              {label}
              <span className={`${look.count} ${s.count}`}>{status === 'ready' ? formatNumber(count, english) : '—'}</span>
            </button>
          ))}
        </div>
      </div>

      {departed.map((gone) => (
        <DepartedNotice
          key={gone.key}
          gone={gone}
          english={english}
          onShowLog={onShowLog}
          onDismiss={() => setDeparted((list) => list.filter((d) => d.key !== gone.key))}
        />
      ))}

      {state !== 'ready' ? (
        <div className={s.statePanel}><ListState status={state} error={loadError} english={english} onRetry={onRetry} rows={4} /></div>
      ) : visible.length === 0 && board.length > 0 ? (
        <div className={s.statePanel}><NoMatches english={english} onClear={() => onFilters({ type: 'all', search: '' })} /></div>
      ) : (
        <>
          <div {...listProps} className={s.phoneLanes} aria-label={t('لمن الدور الآن؟', 'Whose turn')}>
            {lanes.map(({ lane, items }) => (
              <button key={lane} {...tabProps(lane)} className={look.sectionTab} data-lane={lane}>
                <span className={s.laneDot} aria-hidden="true" />
                {laneLabel(lane, english)}
                <span className={`${look.count} ${s.count}`}>{formatNumber(items.length, english)}</span>
              </button>
            ))}
          </div>
          <div className={s.board} data-board="">
            {lanes.map(({ lane, items }) => (
              <section
                key={lane}
                id={`${laneId}-${lane}`}
                className={s.lane}
                data-lane={lane}
                data-phone-visible={phoneLane === lane ? '' : undefined}
                aria-label={laneLabel(lane, english)}
              >
                <header className={s.laneHead}>
                  <h2 className={s.laneTitle}>
                    <span className={s.laneDot} aria-hidden="true" />
                    {laneLabel(lane, english)}
                    <span className={`${look.count} ${s.count}`}>{formatNumber(items.length, english)}</span>
                  </h2>
                  <p className={s.laneHint}>{LANE_META[lane].hint[english ? 'en' : 'ar']}</p>
                </header>
                <div className={s.cards}>
                  {items.length === 0 ? (
                    <p className={s.laneEmpty}>{t('لا طلبات هنا الآن.', 'Nothing here right now.')}</p>
                  ) : items.map((request) => (
                    <RequestCard
                      key={request.key}
                      request={request}
                      english={english}
                      actions={actions}
                      justMoved={movedKey === request.key}
                      onDialog={openDialog}
                      onStep={shipFromCard}
                      onOpen={onOpen}
                    />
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

const DEPARTED_NAMES = {
  custom: ['الطلب المخصص', 'Custom order'],
  wholesale: ['طلب الجملة', 'Wholesale request'],
  restoration: ['طلب الترميم', 'Restoration request'],
};

/** A request that left the board from here: where it went, and the way there. */
function DepartedNotice({ gone, english, onShowLog, onDismiss }) {
  const reference = pick(english, ...DEPARTED_NAMES[gone.kind]);
  return (
    <div className={s.notice} role="status">
      <History size={18} aria-hidden="true" />
      <p>
        {pick(
          english,
          `سُلّم ${reference} #${gone.id} وخرج من اللوحة. يظهر قبض المبلغ في السجلّ.`,
          `${reference} #${gone.id} was delivered and left the board. The payment shows in the log.`,
        )}
      </p>
      {onShowLog ? (
        <button type="button" className={s.noticeLink} onClick={onShowLog}>{pick(english, 'فتح السجلّ', 'Open the log')}</button>
      ) : null}
      <button type="button" className={s.noticeClose} onClick={onDismiss} aria-label={pick(english, 'إخفاء التنبيه', 'Dismiss')}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function RequestCard({ request, english, actions, justMoved, onDialog, onStep, onOpen }) {
  const kind = requestKind(request);
  const step = nextStep(request);
  const pending = actions.busyKey === `status:${request.key}`;
  const failed = actions.errorKey === request.key;
  const t = (ar, en) => pick(english, ar, en);
  const quantity = totalQuantity(request.items);
  const unreadMessages = request.support_conversation?.unread ?? 0;
  const StepIcon = step?.icon;
  const NextIcon = english ? ArrowRight : ArrowLeft;
  const disabled = pending || (step?.to ? !actions.advance : !actions[{ quote: 'quote', accept: 'accept', deliver: 'advance' }[step?.dialog]]);
  // The button changes in place when the stage does: a double click must not run the next one.
  const settled = useSettledPress(mainAction(request.status));

  return (
    <article className={s.card} data-unread={request.unread ? '' : undefined} data-just-moved={justMoved ? '' : undefined}>
      <button type="button" className={s.cardOpen} onClick={() => onOpen(request.id)}>
        <span className={s.cardTop}>
          <TypeTag type={kind} english={english} compact />
          <span className={s.cardRef}>#{request.id}</span>
          {request.unread ? <UnreadDot english={english} /> : null}
          <span className={s.cardAge}>{formatAge(request.date, english)}</span>
        </span>
        <strong className={s.cardTitle}><bdi>{request.organization?.name ?? request.customer.name}</bdi></strong>
        {kind === 'restoration'
          ? <RestorationCardNote request={request} english={english} />
          : <span className={s.cardWhat}>{whatLine(request, english)}</span>}
        <span className={s.cardFacts}>
          <StatusPill status={request.status} english={english} />
          {request.status === 'awaiting_customer' && request.quote ? (
            <span className={s.cardMoney}>{isolateMoney(t(`السعر المرسل ${formatMoney(request.quote.price, false)}`, `Price sent ${formatMoney(request.quote.price, true)}`))}</span>
          ) : request.decision?.kind === 'accepted' ? (
            <span className={s.cardMoney}>{isolateMoney(t(`المتفق عليه ${formatMoney(request.decision.price, false)}`, `Agreed ${formatMoney(request.decision.price, true)}`))}</span>
          ) : kind === 'restoration' ? null : (
            <span>
              {t(`الكمية ${formatNumber(quantity, false)}`, countWords('piece', quantity, 'en'))}
              {budgetText(request, english) ? isolateMoney(` · ${t(`الميزانية ${budgetText(request, false)}`, `budget ${budgetText(request, true)}`)}`) : ''}
            </span>
          )}
        </span>
        {unreadMessages ? (
          <span className={s.cardReply}>
            <MessageSquareText size={14} aria-hidden="true" />
            {t(
              `ردّ العميل: ${countWords('unreadMessage', unreadMessages)}`,
              `The customer replied: ${countWords('unreadMessage', unreadMessages, 'en')}`,
            )}
          </span>
        ) : null}
      </button>
      {step ? (
        <div className={s.cardFooter}>
          <button
            type="button"
            className={s.stepBtn}
            disabled={disabled}
            title={request.status === 'processing' ? t('اضغط بعد تجهيز الطلب وشحنه.', 'Press once the order is prepared and sent.') : undefined}
            onClick={() => {
              if (!settled()) return;
              if (step.to) onStep(request, step.to);
              else onDialog(step.dialog, request);
            }}
          >
            {pending ? t('جارٍ الحفظ…', 'Saving…') : (
              <>
                <StepIcon size={15} aria-hidden="true" />
                {t(...step.label)}
                <NextIcon size={14} className={s.stepArrow} aria-hidden="true" />
              </>
            )}
          </button>
          {failed ? <p className={s.cardError} role="alert">{actions.errorText}</p> : null}
        </div>
      ) : null}
    </article>
  );
}
