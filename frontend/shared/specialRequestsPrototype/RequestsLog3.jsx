// PROTOTYPE log variant 3 (#244, approved in #257): «دفتر الفترات». Every week or month up to now
// is listed down the side with its total collected and its counts, so the admin sees all
// periods at once and opens any of them; the chosen period reads as a ledger, grouped by
// day, each decision with its amount. Phones turn the period list into a strip.

import { useMemo } from 'react';
import { Archive, Ban, CheckCircle2 } from 'lucide-react';
import {
  EmptyPeriod, LogFigures, LogFrame, RequestLink, UnitSwitch, nowLabel, who, whatLine,
} from './LogParts.jsx';
import { collectedAmount, formatDate, formatMoney, formatNumber } from './requestsModel.js';
import { dayKey, dayLabel, isCurrent, periodLabel, periodLog } from './requestsLog.js';
import { setLogPeriod } from './useRequestsPrototype.js';
import s from './RequestsLog3.module.css';

export default function RequestsLog3(props) {
  return <LogFrame {...props}>{(log) => <PeriodLedger log={log} />}</LogFrame>;
}

function PeriodLedger({ log }) {
  const { english, period, periods } = log;
  const t = (ar, en) => (english ? en : ar);
  const totals = useMemo(() => periods.map((option) => periodLog(log.requests, option)), [periods, log.requests]);
  const days = useMemo(() => {
    const groups = new Map();
    for (const request of log.rows) {
      const key = dayKey(request.decision.at);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(request);
    }
    return [...groups];
  }, [log.rows]);

  return (
    <div className={s.wrap}>
      <nav className={s.rail} aria-label={t('الفترات', 'Periods')}>
        <div className={s.railHead}>
          <UnitSwitch period={period} english={english} />
        </div>
        <ol className={s.periods}>
          {totals.map((entry) => (
            <li key={entry.period.key}>
              <button
                type="button"
                className={s.periodBtn}
                aria-current={entry.period.key === period.key ? 'true' : undefined}
                onClick={() => setLogPeriod(entry.period.key)}
              >
                <span className={s.periodTitle}>
                  {periodLabel(entry.period, english)}
                  {isCurrent(entry.period) ? <span className={s.nowTag}>{t('الحالية', 'Current')}</span> : null}
                </span>
                <span className={s.periodTotal}>{formatMoney(entry.collected, english)}</span>
                <span className={s.periodCounts}>
                  {entry.rows.length === 0
                    ? t('لا قرارات', 'No decisions')
                    : t(
                      `${formatNumber(entry.accepted, false)} مقبول · ${formatNumber(entry.rejected, false)} مرفوض · ${formatNumber(entry.closed, false)} مغلق`,
                      `${entry.accepted} accepted · ${entry.rejected} rejected · ${entry.closed} closed`,
                    )}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section className={s.ledger} aria-labelledby="log3-title">
        <header className={s.ledgerHead}>
          <h2 id="log3-title" className={s.ledgerTitle}>{periodLabel(period, english)}</h2>
          <LogFigures log={log} english={english} layout="inline" />
        </header>

        {days.length === 0 ? (
          <EmptyPeriod period={period} periods={periods} english={english} />
        ) : days.map(([key, requests]) => (
          <div key={key} className={s.day}>
            <h3 className={s.dayTitle}>{dayLabel(key, english)}</h3>
            <ul className={s.entries}>
              {requests.map((request) => {
                const { kind } = request.decision;
                const accepted = kind === 'accepted';
                const Icon = accepted ? CheckCircle2 : kind === 'closed' ? Archive : Ban;
                return (
                  <li key={request.key} className={s.entry} data-kind={request.decision.kind}>
                    <span className={s.entryIcon} aria-hidden="true"><Icon size={16} /></span>
                    <div className={s.entryMain}>
                      <div className={s.entryTop}>
                        <RequestLink request={request} english={english} onOpen={log.openRequest} />
                        <strong className={s.entryWho}>{who(request)}</strong>
                        <span className={s.entryTime}>{formatDate(request.decision.at, english, true)}</span>
                      </div>
                      <p className={s.entryWhat}>{whatLine(request, english)}</p>
                      {accepted ? (
                        <p className={s.entryNote}>
                          {t(
                            `قُبل بسعر ${formatMoney(request.decision.price, false)} · الآن: ${nowLabel(request, false)}`,
                            `Accepted at ${formatMoney(request.decision.price, true)} · now: ${nowLabel(request, true)}`,
                          )}
                        </p>
                      ) : (
                        <p className={s.entryNote}>
                          {kind === 'closed' ? t('أُغلق', 'Closed') : t('رُفض', 'Rejected')}
                          {request.decision.reason ? <>{t(': ', ': ')}<bdi>{request.decision.reason}</bdi></> : null}
                        </p>
                      )}
                    </div>
                    <div className={s.entryAmount}>
                      {accepted ? (
                        <>
                          <strong>{formatMoney(collectedAmount(request), english)}</strong>
                          <span>{t('محصّل', 'collected')}</span>
                        </>
                      ) : <span>{t('لا مبلغ', 'No amount')}</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {days.length ? (
          <p className={s.ledgerTotal}>
            <span>{t('مجموع المحصّل في الفترة', 'Total collected in the period')}</span>
            <strong>{formatMoney(log.collected, english)}</strong>
          </p>
        ) : null}
      </section>
    </div>
  );
}
