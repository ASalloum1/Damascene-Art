// Log design 3, L2 (#244, approved in #257), ported verbatim from round 3's
// shared/specialRequestsPrototype/RequestsLog3.jsx (e8811a1b^) in #245 round 5; the L1 and L3
// branches are left out. The period rail, then the period's figures, then its rows grouped by
// day. Rows are events (owner, 57): a request shows in each period where it was accepted, its
// amount received, or it was rejected, closed or cancelled, so each period's figures are its
// rows' sums. Rejected, closed and cancelled requests are listed apart from the money rows.
// Every row opens its request. The data comes from the server through fromLogApi.js.

import { Archive, Ban, CheckCircle2, HandCoins, Undo2 } from 'lucide-react';
import { TypeTag } from './TypeTag.jsx';
import { EmptyPeriod, UnitSwitch, nowLabel, who, whatLine } from './LogParts.jsx';
import { formatMoney, formatNumber } from '../requestsModel.js';
import { byDay, dayLabel, isCurrent, periodLabel } from './fromLogApi.js';
import s from './RequestsLog3.module.css';

const pick = (english, ar, en) => (english ? en : ar);

// What is still to collect (owner, round 5): every accepted request not yet delivered or
// cancelled, as of today, the same on every period. The owner may rename it; this is its only copy.
const PENDING_LABEL = ['بانتظار القبض', 'Awaiting collection'];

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

/** `log`: the period's rows and figures, from fromLogApi(); `onPeriod(key)` shows another period. */
export default function RequestsLog3({ log, onPeriod }) {
  return <PeriodLedger log={log} onPeriod={onPeriod} />;
}

function PeriodLedger({ log, onPeriod }) {
  const { english, period, periods, variant } = log;
  const t = (ar, en) => pick(english, ar, en);
  const totals = log.rail;
  const moneyDays = byDay(log.money);
  const endingDays = byDay(log.endings);
  const Row = CardRow;

  return (
    <div className={s.wrap} data-variant={variant}>
      <nav className={s.rail} aria-label={t('الفترات', 'Periods')}>
        <div className={s.railHead}>
          <UnitSwitch period={period} english={english} onPeriod={onPeriod} />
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
                  onClick={() => onPeriod(entry.period.key)}
                >
                  <span className={s.periodTitle}>
                    {periodLabel(entry.period, english)}
                    {isCurrent(entry.period) ? <span className={s.nowTag}>{t('الحالية', 'Current')}</span> : null}
                  </span>
                  <span className={s.periodTotal}>{formatMoney(entry.collected, english)}</span>
                  <span className={s.periodCounts}>
                    {entry.rowCount === 0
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

      <section className={s.ledger} aria-label={t('السجلّ', 'Log')}>
        <header className={s.ledgerHead}>
          <h2 id="log3-title" className={s.ledgerTitle}>{periodLabel(period, english)}</h2>
          <FiguresGroups log={log} english={english} />
        </header>

        {log.rows.length === 0 ? (
          <EmptyPeriod period={period} periods={periods} english={english} onPeriod={onPeriod} />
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

// L2: a card row. Icon tile, the request, what was asked, what happened, and the amount block.
function CardRow({ event, english, onOpen }) {
  const meta = EVENT_META[event.kind];
  const Icon = meta.icon;
  return (
    <button type="button" className={s.cardRow} data-kind={event.kind} onClick={() => onOpen(event.request)}>
      <span className={s.cardIcon} aria-hidden="true"><Icon size={18} /></span>
      <span className={s.cardMain}>
        {/* The customer leads, then the reference; the type and the time on the far side (owner, round 5). */}
        <span className={s.cardTop}>
          <strong className={s.cardWho}>{who(event.request)}</strong>
          <span className={s.ref}>#{event.request.id}</span>
          <span className={s.cardSide}>
            <TypeTag type={event.request.type_key} english={english} compact />
            <span className={s.cardTime}>{timeOf(event.at, english)}</span>
          </span>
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

// ---------------------------------------------------------------------------
// The period's figures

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
            {t(`الطلبات المسلَّمة: ${formatNumber(log.received, false)}`, `Requests delivered: ${log.received}`)}
          </span>
        </div>
        <div>
          <dt>{pick(english, ...PENDING_LABEL)}</dt>
          <dd>{formatMoney(log.pending, english)}</dd>
          <span className={s.figNote}>{t('يُقبض عند التسليم', 'Collected on delivery')}</span>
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
