// PROTOTYPE log design 3 (#244, approved in #257), round 3: the period rail, then the period's
// figures, then its rows grouped by day (the owner keeps this concept). Rows are events
// (owner, 57): a request shows in each period where it was accepted, its amount received,
// or it was rejected, closed or cancelled, so each period's figures are its rows' sums.
// Rejected, closed and cancelled requests are listed apart from the money rows. Every row
// opens its request. Three variants of the figures strip and the row:
// L1: one summary line, and statement rows (time, event, request, amount in a column).
// L2: two figure groups (money and requests), and card rows.
// L3: figures that filter the rows, and timeline rows.

import { useMemo, useState } from 'react';
import { Archive, Ban, CheckCircle2, ChevronLeft, ChevronRight, HandCoins, Undo2 } from 'lucide-react';
import { TypeTag } from './RequestParts.jsx';
import { EmptyPeriod, LogFrame, UnitSwitch, nowLabel, who, whatLine } from './LogParts.jsx';
import { formatDate, formatMoney, formatNumber, typeLabel } from './requestsModel.js';
import { byDay, dayLabel, isCurrent, periodLabel, periodLog } from './requestsLog.js';
import { setLogPeriod } from './useRequestsPrototype.js';
import s from './RequestsLog3.module.css';

const pick = (english, ar, en) => (english ? en : ar);

const EVENT_META = {
  collected: { icon: HandCoins, word: ['قُبض', 'Received'], long: ['قُبض عند التسليم', 'Received at delivery'] },
  accepted: { icon: CheckCircle2, word: ['قُبل', 'Accepted'], long: ['قُبل الطلب', 'Request accepted'] },
  rejected: { icon: Ban, word: ['رُفض', 'Rejected'], long: ['رُفض الطلب', 'Request rejected'] },
  closed: { icon: Archive, word: ['أُغلق', 'Closed'], long: ['أُغلق الطلب', 'Request closed'] },
  cancelled: { icon: Undo2, word: ['أُلغي', 'Cancelled'], long: ['أُلغي بعد القبول', 'Cancelled after acceptance'] },
};

/** The time of day only: «05:00 م», "17:00". */
const timeOf = (iso, english) => new Intl.DateTimeFormat(english ? 'en-GB' : 'ar-SY-u-nu-latn', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Damascus',
}).format(new Date(iso));

export default function RequestsLog3(props) {
  return <LogFrame {...props}>{(log) => <PeriodLedger log={log} />}</LogFrame>;
}

function PeriodLedger({ log }) {
  const { english, period, periods, variant } = log;
  const t = (ar, en) => pick(english, ar, en);
  const [filter, setFilter] = useState('all');
  const totals = useMemo(() => periods.map((option) => periodLog(log.requests, option)), [periods, log.requests]);
  // L3's figures filter the rows; the other variants always show every row.
  const filtering = variant === 3 && filter !== 'all';
  const shown = (events) => (filtering ? events.filter((e) => e.kind === filter) : events);
  const moneyDays = byDay(shown(log.money));
  const endingDays = byDay(shown(log.endings));
  const Row = variant === 2 ? CardRow : variant === 3 ? TimelineRow : StatementRow;

  return (
    <div className={s.wrap} data-variant={variant}>
      <nav className={s.rail} aria-label={t('الفترات', 'Periods')}>
        <div className={s.railHead}>
          <UnitSwitch period={period} english={english} />
        </div>
        <ol className={s.periods}>
          {totals.map((entry) => {
            const ended = entry.rejected + entry.closed + entry.cancelled;
            return (
              <li key={entry.period.key}>
                <button
                  type="button"
                  className={s.periodBtn}
                  aria-current={entry.period.key === period.key ? 'true' : undefined}
                  onClick={() => { setFilter('all'); setLogPeriod(entry.period.key); }}
                >
                  <span className={s.periodTitle}>
                    {periodLabel(entry.period, english)}
                    {isCurrent(entry.period) ? <span className={s.nowTag}>{t('الحالية', 'Current')}</span> : null}
                  </span>
                  <span className={s.periodTotal}>{formatMoney(entry.collected, english)}</span>
                  <span className={s.periodCounts}>
                    {entry.rows.length === 0
                      ? t('لا حركة', 'No activity')
                      : t(
                        `قُبل ${formatNumber(entry.accepted, false)} · انتهى ${formatNumber(ended, false)} دون تنفيذ`,
                        `${entry.accepted} accepted · ${ended} ended unmade`,
                      )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <section className={s.ledger} aria-labelledby="log3-title">
        <header className={s.ledgerHead}>
          <h2 id="log3-title" className={s.ledgerTitle}>{periodLabel(period, english)}</h2>
          {variant === 2 ? <FiguresGroups log={log} english={english} />
            : variant === 3 ? <FiguresFilter log={log} english={english} filter={filter} onFilter={setFilter} />
              : <FiguresLine log={log} english={english} />}
        </header>

        {log.rows.length === 0 ? (
          <EmptyPeriod period={period} periods={periods} english={english} />
        ) : (
          <>
            {moneyDays.length ? (
              <section className={s.group} aria-labelledby="log3-money">
                <h3 id="log3-money" className={s.groupTitle}>{t('القبول والمقبوض', 'Accepted and received')}</h3>
                {moneyDays.map(([key, events]) => (
                  <Day key={key} dayKey={key} events={events} english={english} Row={Row} onOpen={log.openRequest} />
                ))}
              </section>
            ) : null}

            {endingDays.length ? (
              <section className={s.group} data-endings="" aria-labelledby="log3-endings">
                <h3 id="log3-endings" className={s.groupTitle}>
                  {t('انتهت دون تنفيذ', 'Ended without being made')}
                  <span className={s.groupHint}>{t('مرفوضة، مغلقة، ملغاة', 'Rejected, closed, cancelled')}</span>
                </h3>
                {endingDays.map(([key, events]) => (
                  <Day key={key} dayKey={key} events={events} english={english} Row={Row} onOpen={log.openRequest} />
                ))}
              </section>
            ) : null}

            {!moneyDays.length && !endingDays.length ? (
              <p className={s.filterEmpty}>{t('لا حركة من هذا النوع في الفترة.', 'No activity of this kind in the period.')}</p>
            ) : null}

            <p className={s.ledgerTotal}>
              <span>{t('مجموع المقبوض في الفترة', 'Total received in the period')}</span>
              <strong>{formatMoney(log.collected, english)}</strong>
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function Day({ dayKey, events, english, Row, onOpen }) {
  return (
    <div className={s.day}>
      <h4 className={s.dayTitle}>{dayLabel(dayKey, english)}</h4>
      <ul className={s.entries}>
        {events.map((event) => (
          <li key={event.key}>
            <Row event={event} english={english} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// What a row says

/** The line under the request: the price and where it is now, or the reason. */
function eventDetail(event, english) {
  const { request } = event;
  switch (event.kind) {
    case 'accepted':
      return pick(
        english,
        `بسعر ${formatMoney(event.amount, false)} · الآن: ${nowLabel(request, false)}`,
        `at ${formatMoney(event.amount, true)} · now: ${nowLabel(request, true)}`,
      );
    case 'collected':
      return pick(
        english,
        `من السعر المتفق عليه ${formatMoney(request.decision.price, false)}`,
        `of the agreed ${formatMoney(request.decision.price, true)}`,
      );
    case 'cancelled':
      return event.reason ?? pick(
        english,
        `كان قد قُبل بسعر ${formatMoney(request.decision.price, false)}. لم يُكتب سبب.`,
        `Had been accepted at ${formatMoney(request.decision.price, true)}. No reason written.`,
      );
    default:
      return event.reason ?? pick(english, 'لم يُكتب سبب.', 'No reason written.');
  }
}

/** The amount a row shows: received (counts in the total), agreed (does not), or none. */
function EventAmount({ event, english }) {
  if (event.kind === 'collected' || event.kind === 'accepted') {
    return (
      <span className={s.amount} data-kind={event.kind}>
        <strong>{formatMoney(event.amount, english)}</strong>
        <span>{event.kind === 'collected' ? pick(english, 'مقبوض', 'received') : pick(english, 'متفق عليه', 'agreed')}</span>
      </span>
    );
  }
  return <span className={s.amount} data-kind="none"><span>{pick(english, 'لا مبلغ', 'No amount')}</span></span>;
}

// L1: a statement row. Time, event, request and detail, then the amount in its own column.
function StatementRow({ event, english, onOpen }) {
  const meta = EVENT_META[event.kind];
  const Icon = meta.icon;
  const Chevron = english ? ChevronRight : ChevronLeft;
  return (
    <button type="button" className={s.statement} data-kind={event.kind} onClick={() => onOpen(event.request)}>
      <span className={s.stTime}>{timeOf(event.at, english)}</span>
      <span className={s.stEvent}><Icon size={15} aria-hidden="true" />{pick(english, ...meta.word)}</span>
      <span className={s.stRequest}>
        <span className={s.stWho}>
          <TypeTag type={event.request.type_key} english={english} compact />
          <span className={s.ref}>#{event.request.id}</span>
          <strong>{who(event.request)}</strong>
        </span>
        <span className={s.stDetail}><bdi>{eventDetail(event, english)}</bdi></span>
      </span>
      <EventAmount event={event} english={english} />
      <Chevron size={16} className={s.chevron} aria-hidden="true" />
    </button>
  );
}

// L2: a card row. Icon tile, the request, what was asked, what happened, and the amount block.
function CardRow({ event, english, onOpen }) {
  const meta = EVENT_META[event.kind];
  const Icon = meta.icon;
  return (
    <button type="button" className={s.cardRow} data-kind={event.kind} onClick={() => onOpen(event.request)}>
      <span className={s.cardIcon} aria-hidden="true"><Icon size={18} /></span>
      <span className={s.cardMain}>
        <span className={s.cardTop}>
          <TypeTag type={event.request.type_key} english={english} compact />
          <span className={s.ref}>#{event.request.id}</span>
          <strong className={s.cardWho}>{who(event.request)}</strong>
          <span className={s.cardTime}>{timeOf(event.at, english)}</span>
        </span>
        <span className={s.cardWhat}>{whatLine(event.request, english)}</span>
        <span className={s.cardNote}>
          <strong>{pick(english, ...meta.long)}</strong>
          {' · '}
          <bdi>{eventDetail(event, english)}</bdi>
        </span>
      </span>
      <EventAmount event={event} english={english} />
    </button>
  );
}

// L3: a timeline row. A dot on the day's line, the time, one sentence, and the amount.
function TimelineRow({ event, english, onOpen }) {
  const meta = EVENT_META[event.kind];
  const Icon = meta.icon;
  return (
    <button type="button" className={s.tlRow} data-kind={event.kind} onClick={() => onOpen(event.request)}>
      <span className={s.tlDot} aria-hidden="true"><Icon size={13} /></span>
      <span className={s.tlTime}>{timeOf(event.at, english)}</span>
      <span className={s.tlText}>
        <span className={s.tlSentence}>
          <strong>{pick(english, ...meta.long)}</strong>
          {' · '}
          <span className={s.tlRef}>{`${typeLabel(event.request.type_key, english)} #${event.request.id}`}</span>
          {' · '}
          <bdi>{who(event.request)}</bdi>
        </span>
        <span className={s.tlDetail}><bdi>{eventDetail(event, english)}</bdi></span>
      </span>
      <EventAmount event={event} english={english} />
    </button>
  );
}

// ---------------------------------------------------------------------------
// The period's figures

// L1: one line that reads as a sentence.
function FiguresLine({ log, english }) {
  const t = (ar, en) => pick(english, ar, en);
  const ended = log.rejected + log.closed + log.cancelled;
  return (
    <div className={s.figLine}>
      <p className={s.figLead}>
        <span>{t('المقبوض في الفترة', 'Received in the period')}</span>
        <strong>{formatMoney(log.collected, english)}</strong>
      </p>
      <p className={s.figSentence}>
        <span data-tone="success">
          <CheckCircle2 size={15} aria-hidden="true" />
          {t(
            `قُبل ${formatNumber(log.accepted, false)} بقيمة ${formatMoney(log.agreed, false)}`,
            `${log.accepted} accepted, worth ${formatMoney(log.agreed, true)}`,
          )}
        </span>
        <span data-tone="ended">
          <Ban size={15} aria-hidden="true" />
          {t(
            `انتهى ${formatNumber(ended, false)} دون تنفيذ: مرفوض ${formatNumber(log.rejected, false)}، مغلق ${formatNumber(log.closed, false)}، ملغي ${formatNumber(log.cancelled, false)}`,
            `${ended} ended unmade: ${log.rejected} rejected, ${log.closed} closed, ${log.cancelled} cancelled`,
          )}
        </span>
      </p>
    </div>
  );
}

// L2: money on one side, requests on the other.
function FiguresGroups({ log, english }) {
  const t = (ar, en) => pick(english, ar, en);
  const counts = [
    ['accepted', t('مقبولة', 'Accepted'), log.accepted],
    ['rejected', t('مرفوضة', 'Rejected'), log.rejected],
    ['closed', t('مغلقة', 'Closed'), log.closed],
    ['cancelled', t('ملغاة', 'Cancelled'), log.cancelled],
  ];
  return (
    <div className={s.figGroups}>
      <dl className={s.figMoney}>
        <div data-lead="">
          <dt>{t('المقبوض في الفترة', 'Received in the period')}</dt>
          <dd>{formatMoney(log.collected, english)}</dd>
          <span className={s.figNote}>
            {t(`عند تسليم ${formatNumber(log.received, false)} طلب`, `at ${log.received} deliver${log.received === 1 ? 'y' : 'ies'}`)}
          </span>
        </div>
        <div>
          <dt>{t('المتفق عليه لما قُبل', 'Agreed for those accepted')}</dt>
          <dd>{formatMoney(log.agreed, english)}</dd>
          <span className={s.figNote}>{t('يُقبض عند التسليم', 'received at delivery')}</span>
        </div>
      </dl>
      <dl className={s.figCounts}>
        {counts.map(([kind, label, value]) => {
          const Icon = EVENT_META[kind].icon;
          return (
            <div key={kind} data-kind={kind}>
              <dt><Icon size={15} aria-hidden="true" />{label}</dt>
              <dd>{formatNumber(value, english)}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

// L3: each figure is also a filter for the rows below it.
function FiguresFilter({ log, english, filter, onFilter }) {
  const t = (ar, en) => pick(english, ar, en);
  const chips = [
    ['all', t('كل الحركة', 'All activity'), formatNumber(log.rows.length, english)],
    ['collected', t('المقبوض', 'Received'), formatMoney(log.collected, english)],
    ['accepted', t('مقبولة', 'Accepted'), formatNumber(log.accepted, english)],
    ['rejected', t('مرفوضة', 'Rejected'), formatNumber(log.rejected, english)],
    ['closed', t('مغلقة', 'Closed'), formatNumber(log.closed, english)],
    ['cancelled', t('ملغاة', 'Cancelled'), formatNumber(log.cancelled, english)],
  ];
  return (
    <div className={s.figFilter}>
      <div className={s.figChips} role="radiogroup" aria-label={t('عرض حركة الفترة', 'Show the period’s activity')}>
        {chips.map(([kind, label, value]) => (
          <button key={kind} type="button" role="radio" aria-checked={filter === kind} data-kind={kind} onClick={() => onFilter(kind)}>
            <span className={s.chipLabel}>{label}</span>
            <strong className={s.chipValue}>{value}</strong>
          </button>
        ))}
      </div>
      <p className={s.figNote}>
        {t(
          `المتفق عليه لما قُبل في الفترة: ${formatMoney(log.agreed, false)}، ويُقبض عند التسليم.`,
          `Agreed for those accepted in the period: ${formatMoney(log.agreed, true)}, received at delivery.`,
        )}
      </p>
    </div>
  );
}
