// PROTOTYPE log variant 2 (#244, round 2): «مخطط الفترات». A column per week or month,
// from the first period to now, shows the amount collected; choosing a column opens that
// period below, with its figures and two lists: accepted requests (agreed price and
// amount collected) and rejected ones (with the reason). Time runs from the start side
// (oldest) to the end side (now), like the reading direction.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EmptyPeriod, LogFigures, LogFrame, PeriodStepper, RequestLink, UnitSwitch, nowLabel, who,
} from './LogParts.jsx';
import { collectedAmount, formatMoney, formatNumber } from './requestsModel.js';
import { isCurrent, periodLabel, periodLog, periodShortLabel } from './requestsLog.js';
import { setLogPeriod } from './useRequestsPrototype.js';
import s from './RequestsLog2.module.css';

export default function RequestsLog2(props) {
  return <LogFrame {...props}>{(log) => <PeriodChart log={log} />}</LogFrame>;
}

/** A round axis top above the largest value: 1, 2 or 5 times a power of ten. */
function niceMax(value) {
  if (value <= 0) return 100;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 5, 10].map((step) => step * power).find((step) => step >= value);
}

function PeriodChart({ log }) {
  const { english, period, periods } = log;
  const t = (ar, en) => (english ? en : ar);
  const bars = useMemo(() => [...periods].reverse().map((option) => periodLog(log.requests, option)), [periods, log.requests]);
  const chosenIndex = bars.findIndex((bar) => bar.period.key === period.key);
  const top = niceMax(Math.max(...bars.map((bar) => bar.collected)));
  const [hover, setHover] = useState(null);
  const selectedRef = useRef(null);
  const accepted = log.rows.filter((r) => r.decision.kind === 'accepted');
  const rejected = log.rows.filter((r) => r.decision.kind === 'rejected');

  // Keep the chosen column in view when the chart scrolls (weeks on a phone).
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [period.key]);

  return (
    <div className={s.wrap}>
      <section className={s.chartPanel} aria-labelledby="log2-chart">
        <header className={s.chartHead}>
          <div>
            <h2 id="log2-chart" className={s.chartTitle}>
              {period.unit === 'week' ? t('المحصّل في كل أسبوع', 'Collected each week') : t('المحصّل في كل شهر', 'Collected each month')}
            </h2>
            <p className={s.chartNote}>{t('اختر عموداً لعرض طلبات فترته.', 'Choose a column to see its requests.')}</p>
          </div>
          <UnitSwitch period={period} english={english} />
        </header>

        <div className={s.plot}>
          <div className={s.grid} aria-hidden="true">
            {[1, 0.5, 0].map((share) => (
              <span key={share} style={{ insetBlockEnd: `${share * 100}%` }}>
                <em>{formatMoney(top * share, english)}</em>
              </span>
            ))}
          </div>
          <div className={s.scroller}>
            <ol className={s.bars} data-unit={period.unit}>
              {bars.map((bar, index) => {
                const chosen = bar.period.key === period.key;
                const quiet = bar.period.unit === 'week' && !chosen
                  && ((bars.length - 1 - index) % 4 !== 0 || Math.abs(index - chosenIndex) < 2);
                const label = periodLabel(bar.period, english);
                return (
                  <li key={bar.period.key} className={s.slot}>
                    <button
                      ref={chosen ? selectedRef : undefined}
                      type="button"
                      className={s.barBtn}
                      aria-pressed={chosen}
                      aria-label={t(
                        `${label}: المحصّل ${formatMoney(bar.collected, false)}، ${bar.accepted} مقبول و${bar.rejected} مرفوض`,
                        `${label}: ${formatMoney(bar.collected, true)} collected, ${bar.accepted} accepted, ${bar.rejected} rejected`,
                      )}
                      onClick={() => setLogPeriod(bar.period.key)}
                      onPointerEnter={() => setHover(bar.period.key)}
                      onPointerLeave={() => setHover(null)}
                      onFocus={() => setHover(bar.period.key)}
                      onBlur={() => setHover(null)}
                    >
                      <span className={s.track}>
                        {chosen ? <span className={s.value}>{formatMoney(bar.collected, english)}</span> : null}
                        <span
                          className={s.bar}
                          data-empty={bar.collected ? undefined : ''}
                          style={{ blockSize: `${(bar.collected / top) * 100}%` }}
                        />
                      </span>
                      <span className={s.tick} data-quiet={quiet ? '' : undefined}>{periodShortLabel(bar.period, english)}</span>
                      {hover === bar.period.key && !chosen ? (
                        <span className={s.tooltip} role="presentation">
                          <strong>{label}</strong>
                          <span>{t('المحصّل', 'Collected')}: {formatMoney(bar.collected, english)}</span>
                          <span>{t(`${formatNumber(bar.accepted, false)} مقبول · ${formatNumber(bar.rejected, false)} مرفوض`, `${bar.accepted} accepted · ${bar.rejected} rejected`)}</span>
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </section>

      <section className={s.periodPanel} aria-label={periodLabel(period, english)}>
        <div className={s.periodHead}>
          <PeriodStepper period={period} periods={periods} english={english} />
          {isCurrent(period) ? <span className={s.currentTag}>{t('الفترة الحالية', 'Current period')}</span> : null}
        </div>
        <LogFigures log={log} english={english} />

        {log.rows.length === 0 ? (
          <EmptyPeriod period={period} periods={periods} english={english} />
        ) : (
          <div className={s.lists}>
            <div className={s.list} data-kind="accepted">
              <h3>{t('المقبولة', 'Accepted')} <span>{formatNumber(accepted.length, english)}</span></h3>
              {accepted.length ? (
                <ul>
                  {accepted.map((request) => (
                    <li key={request.key}>
                      <RequestLink request={request} english={english} onOpen={log.openRequest} />
                      <span className={s.listWho}>
                        <strong>{who(request)}</strong>
                        <em>{nowLabel(request, english)}</em>
                      </span>
                      <span className={s.listMoney}>
                        <strong>{formatMoney(collectedAmount(request), english)}</strong>
                        <em>{t(`من ${formatMoney(request.decision.price, false)}`, `of ${formatMoney(request.decision.price, true)}`)}</em>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className={s.none}>{t('لا طلبات مقبولة في هذه الفترة.', 'None accepted in this period.')}</p>}
            </div>
            <div className={s.list} data-kind="rejected">
              <h3>{t('المرفوضة', 'Rejected')} <span>{formatNumber(rejected.length, english)}</span></h3>
              {rejected.length ? (
                <ul>
                  {rejected.map((request) => (
                    <li key={request.key}>
                      <RequestLink request={request} english={english} onOpen={log.openRequest} />
                      <span className={s.listWho}>
                        <strong>{who(request)}</strong>
                        <em>{request.decision.reason ? <bdi>{request.decision.reason}</bdi> : t('لم يُذكر سبب.', 'No reason given.')}</em>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className={s.none}>{t('لا طلبات مرفوضة في هذه الفترة.', 'None rejected in this period.')}</p>}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
