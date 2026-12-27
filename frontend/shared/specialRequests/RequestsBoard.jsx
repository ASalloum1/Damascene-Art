// The admin's board of custom, wholesale and restoration requests (#245, #404). It answers «الدور عند مين؟», whose turn is
// it (owner, 12 Dec 2026), in three columns: «بانتظارنا» (new first, then what we are talking about and pricing), «بانتظار
// العميل» (we sent the price) and «قيد التنفيذ» (preparing, shipped).
// Each card has one button, and it does exactly what it says: «أرسل السعر», «العميل وافق», «تم الشحن», then «تم التسليم»
// (asks for the amount received). Reject, close and cancel are in the request's panel. A card that changes column says
// where it went, and one that leaves the board leaves a notice with a link to the log. Phones show one column at a time.

import { useId } from 'react';
import { ClipboardList, History, MessageSquareText, PackageCheck, ThumbsUp, Truck, X } from 'lucide-react';
import LoadFailure from '../LoadFailure.jsx';
import SendIcon from '../SendIcon.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import { countWords } from '../countWords.mjs';
import { ageOf } from '../home/homeModel.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { pressedRow } from '../pressedRow.mjs';
import look from '../tabLook.module.css';
import Button from '../ui/Button.jsx';
import c from '../ui/controls.module.css';
import EmptyList from '../ui/EmptyList.jsx';
import { TabTools } from '../ui/PageTabs.jsx';
import SearchInput from '../ui/SearchInput.jsx';
import Tabs from '../ui/Tabs.jsx';
import { DeliveryFlag, KindTag, StatusBadge, UnreadDot, WhatLine, budgetText, useSettledPress } from './RequestParts.jsx';
import { formatDate, formatMoney, formatNumber, laneLabel, laneOf, laneSince, leftAt, mainAction, whoSent } from './requestsModel.js';
import s from './RequestsBoard.module.css';

const pick = (english, ar, en) => (english ? en : ar);

/** The one button on a card, by what it does: the word on it, and its whole name where the word is shorter. */
const STEPS = {
  quote: { icon: SendIcon, label: ['أرسل السعر', 'Send the price'], name: ['أرسل السعر للعميل', 'Send the price to the customer'] },
  accept: { icon: ThumbsUp, label: ['العميل وافق', 'Customer approved'] },
  ship: { icon: Truck, label: ['تم الشحن', 'Mark as shipped'], title: ['اضغط بعد تجهيز الطلب وشحنه.', 'Press once the order is prepared and sent.'] },
  deliver: { icon: PackageCheck, label: ['تم التسليم', 'Mark as delivered'] },
};

/** A request that was delivered, in the notice about it. */
const DEPARTED = {
  custom: ['الطلب المخصص', 'Custom order'],
  wholesale: ['طلب الجملة', 'Wholesale request'],
  restoration: ['طلب الترميم', 'Restoration request'],
};

/** Which day a card's age counts from, for who wants to know. */
const SINCE = {
  ours: ['أُرسل الطلب في', 'Sent on'],
  customer: ['أُرسل السعر في', 'Price sent on'],
  execution: ['قُبل في', 'Accepted on'],
};

/**
 * @param status 'loading' | 'error' | 'ready'
 * @param {Array<{ lane: string, items: Array<object>, empty: boolean }>} lanes — the columns as searched and filtered;
 *   `empty` is a column that has no request at all
 * @param {Array<object>} left — while searching, the matching requests that left the board
 * @param counts `countRequests` of the whole board
 * @param filters `{ search, type, turn }`: `turn` is the column a phone shows; `onFilters(changed)` puts changed ones in the URL
 * @param selectedId the request open beside the board
 * @param departed `{ id, kind }` of the requests that left the board from here, each with a notice; `onDismiss(id)`
 * @param movedId the card that just changed its column, outlined for a moment so the eye finds it
 * @param onDialog `(kind, request)`, `onShip(request)`, `onOpen(id)`, `onShowLog()`
 */
export default function RequestsBoard({
  status, loadError, onRetry, lanes, left, counts, filters, onFilters, selectedId, departed, onDismiss, movedId, now, actions, onDialog, onShip, onOpen, onShowLog, english,
}) {
  const { search, type, turn: phoneLane } = filters;
  const laneId = useId();
  const t = (ar, en) => pick(english, ar, en);
  const ready = status === 'ready';
  const found = lanes.some(({ items }) => items.length > 0);

  return (
    <div className={s.wrap}>
      <TabTools>
        <div className={s.tools} role="search" aria-label={t('البحث في الطلبات', 'Find requests')}>
          <div className={s.search}>
            <SearchInput lang={english ? 'en' : 'ar'} value={search} onChange={(text) => onFilters({ search: text })} label={t('بحث في الطلبات', 'Search requests')}
              placeholder={t('بحث بالعميل أو الجهة أو المنتج أو الرقم…', 'Search by customer, organization, product or number…')} />
          </div>
          <div className={`${c.segments} ${s.types}`} role="group" aria-label={t('نوع الطلب', 'Request type')}>
            {[
              ['all', t('كل الطلبات', 'All requests')],
              ['custom', t('المخصصة', 'Custom')],
              ['wholesale', t('الجملة', 'Wholesale')],
            ].map(([key, label]) => (
              <button key={key} type="button" className={c.segment} aria-pressed={type === key} onClick={() => onFilters({ type: key })}>
                {label}
                <span className={look.count}>{ready ? formatNumber(counts[key], english) : '—'}</span>
              </button>
            ))}
          </div>
        </div>
      </TabTools>

      {departed.map((gone) => (
        <div key={gone.id} className={s.notice} role="status">
          <History size={18} strokeWidth={1.75} aria-hidden="true" />
          <p>{t(`سُلّم ${DEPARTED[gone.kind][0]} #${gone.id} وخرج من اللوحة. يظهر قبض المبلغ في السجلّ.`, `${DEPARTED[gone.kind][1]} #${gone.id} was delivered and left the board. The payment shows in the log.`)}</p>
          <Button variant="outline" size="sm" data-request-left={gone.id} onClick={onShowLog}>{t('فتح السجلّ', 'Open the log')}</Button>
          <button type="button" className={c.icon} onClick={() => onDismiss(gone.id)} aria-label={t('إخفاء التنبيه', 'Dismiss')}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
        </div>
      ))}

      {status === 'loading' ? (
        <div className={s.board} role="status" aria-label={t('جارٍ تحميل الطلبات', 'Loading requests')}>
          {lanes.map(({ lane }) => <div key={lane} className={s.lane} data-phone-visible={phoneLane === lane || undefined}><i className={s.skeleton} /><i className={s.skeleton} /></div>)}
        </div>
      ) : status === 'error' ? (
        <LoadFailure title={t('تعذّر تحميل الطلبات', 'The requests did not load')} cause={loadError ? apiErrorMessage(loadError, { lang: english ? 'en' : 'ar' }) : undefined} onRetry={onRetry} />
      ) : !found && left.length === 0 && (counts.all > 0 || departed.length === 0) ? (
        <EmptyList icon={ClipboardList} english={english} filtered={counts.all > 0} noMatch={t('لا طلبات تطابق البحث والتصفية', 'No requests match the search and filters')}
          onClear={() => onFilters({ type: 'all', search: '' })} none={t('لا طلبات على اللوحة الآن', 'No requests on the board right now')}
          hint={t('حين يرسل عميل طلباً مخصصاً أو طلب جملة أو طلب ترميم من الموقع يظهر هنا.', 'A custom, wholesale or restoration request sent from the site appears here.')} />
      ) : (
        <>
          <Tabs
            className={s.phoneLanes}
            tabs={lanes.map(({ lane, items }) => ({ id: lane, label: laneLabel(lane, english), count: items.length }))}
            activeTab={phoneLane}
            onChange={(turn) => onFilters({ turn })}
            panelId={(lane) => `${laneId}-${lane}`}
            label={t('لمن الدور الآن؟', 'Whose turn')}
          />
          <div className={s.board} data-board="">
            {lanes.map(({ lane, items, empty }) => (
              <section key={lane} id={`${laneId}-${lane}`} className={s.lane} data-lane={lane} data-empty={empty || undefined} data-phone-visible={phoneLane === lane || undefined} aria-label={laneLabel(lane, english)}>
                <h2 className={s.laneHead}>
                  {laneLabel(lane, english)}
                  <span className={look.count}>{formatNumber(items.length, english)}</span>
                </h2>
                {items.length ? items.map((request) => (
                  <RequestCard key={request.key} request={request} english={english} now={now} actions={actions} open={selectedId === request.id} moved={movedId === request.id}
                    onDialog={onDialog} onShip={onShip} onOpen={onOpen} />
                )) : <p className={s.none}>{empty ? t('لا طلبات هنا الآن.', 'Nothing here right now.') : t('لا شيء هنا يطابق البحث.', 'Nothing here matches.')}</p>}
              </section>
            ))}
          </div>
          {left.length ? <LeftTheBoard requests={left} selectedId={selectedId} onOpen={onOpen} english={english} /> : null}
        </>
      )}
    </div>
  );
}

/** How many of the requests that left the board a search shows. */
const LEFT_SHOWN = 12;

/** What the search finds among the requests that left the board. */
function LeftTheBoard({ requests, selectedId, onOpen, english }) {
  const t = (ar, en) => pick(english, ar, en);
  const rest = requests.length - LEFT_SHOWN;
  return (
    <section className={s.left} aria-label={t('خرجت من اللوحة', 'Left the board')}>
      <h2>{t('خرجت من اللوحة', 'Left the board')} <span className={look.count}>{formatNumber(requests.length, english)}</span></h2>
      <div className={s.leftCards}>
        {requests.slice(0, LEFT_SHOWN).map((request) => (
          <article key={request.key} className={s.card} aria-labelledby={`left-${request.id}`} data-selected={selectedId === request.id || undefined} onClick={(event) => { if (pressedRow(event)) onOpen(request.id); }}>
            <div className={s.cardTop}>
              <button type="button" id={`left-${request.id}`} className={s.name} data-request={request.id} aria-haspopup="dialog" onClick={() => onOpen(request.id)}><bdi>{whoSent(request)}</bdi></button>
              <time className={s.age} dateTime={leftAt(request)}>{formatDate(leftAt(request), english)}</time>
            </div>
            <WhatOf request={request} english={english} />
            <div className={s.state}>
              <StatusBadge status={request.status} english={english} />
              <span className={s.money}>{moneyLine(request, english)}</span>
            </div>
          </article>
        ))}
      </div>
      {rest > 0 ? <p className={s.none}>{t(`و${countWords('request', rest)} غيرها. اكتب كلمة أخرى لتضييق البحث.`, `And ${countWords('request', rest, 'en')} more. Type another word to narrow the search.`)}</p> : null}
    </section>
  );
}

/** The kind, the number and what the customer asks for: one line of a card, two for a restoration, whose price hangs on its text (owner, 2026-12-27). */
function WhatOf({ request, english }) {
  return (
    <p className={s.what}>
      <KindTag request={request} english={english} />
      <span className={s.number}>#{request.id}</span>
      <WhatLine request={request} english={english} wraps />
    </p>
  );
}

/** What it is worth so far: the agreed price, the price sent, or the customer's budget. */
function moneyLine(request, english) {
  const line = (ar, en, amount) => isolateMoney(pick(english, `${ar} ${amount}`, `${en} ${amount}`));
  if (request.decision?.kind === 'accepted') return line('المتفق عليه', 'Agreed', formatMoney(request.decision.price, english));
  if (request.status === 'awaiting_customer' && request.quote) return line('السعر المرسل', 'Price sent', formatMoney(request.quote.price, english));
  const budget = budgetText(request, english);
  return budget ? line('الميزانية', 'Budget', budget) : null;
}

function RequestCard({ request, english, now, actions, open, moved, onDialog, onShip, onOpen }) {
  const t = (ar, en) => pick(english, ar, en);
  const nameId = useId();
  const lane = laneOf(request);
  const action = mainAction(request.status);
  const step = STEPS[action];
  const age = ageOf(laneSince(request), now, english ? 'en' : 'ar');
  const unreadMessages = request.support_conversation?.unread ?? 0;
  const error = actions.errorFor(request, 'page');
  const can = { quote: actions.quote, accept: actions.accept, ship: actions.advance, deliver: actions.advance }[action];
  // The button changes in place when the stage does: a double click must not run the next one.
  const settled = useSettledPress(action);

  return (
    <article className={s.card} aria-labelledby={nameId} data-selected={open || undefined} data-moved={moved || undefined} onClick={(event) => { if (pressedRow(event)) onOpen(request.id); }}>
      <div className={s.cardTop}>
        {request.unread ? <UnreadDot english={english} /> : null}
        <button type="button" id={nameId} className={s.name} data-request={request.id} aria-haspopup="dialog" onClick={() => onOpen(request.id)}><bdi>{whoSent(request)}</bdi></button>
        {age ? <time className={s.age} dateTime={laneSince(request)} data-late={(lane === 'ours' && age.late) || undefined} title={`${t(...SINCE[lane])} ${formatDate(laneSince(request), english, true)}`}>{age.text}</time> : null}
      </div>
      <WhatOf request={request} english={english} />
      {unreadMessages ? (
        <p className={s.reply}>
          <MessageSquareText size={14} strokeWidth={1.75} aria-hidden="true" />
          {t(`ردّ العميل: ${countWords('unreadMessage', unreadMessages)}`, `The customer replied: ${countWords('unreadMessage', unreadMessages, 'en')}`)}
        </p>
      ) : null}
      <div className={s.cardFoot}>
        <div className={s.state}>
          {/* In «بانتظار العميل» every card is in the one state that names the column. */}
          {lane === 'customer' ? null : <StatusBadge status={request.status} english={english} />}
          <span className={s.money}>{moneyLine(request, english)}</span>
          <DeliveryFlag request={request} english={english} />
        </div>
        <Button
          variant="outline" size="sm" icon={step.icon} loading={actions.busy(`status:${request.key}`)} disabled={!can}
          aria-label={step.name ? t(...step.name) : undefined} title={step.title ? t(...step.title) : undefined}
          onClick={() => {
            if (!settled()) return;
            if (action === 'ship') onShip(request);
            else onDialog(action, request);
          }}
        >
          {t(...step.label)}
        </Button>
      </div>
      {error ? <p className={s.error} role="alert">{error}</p> : null}
    </article>
  );
}
