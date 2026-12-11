// PROTOTYPE log variant 1 (#244, round 2): «جدول الفترة». One period at a time: week or
// month, a stepper and a jump list for earlier periods, the period's figures, then a
// table of the requests decided in it with the agreed price, the amount collected and
// where the request is now. The footer row is the period's total collected.

import { useState } from 'react';
import {
  DecisionTag, EmptyPeriod, LogFigures, LogFrame, PeriodJump, PeriodStepper, RequestLink, UnitSwitch, nowLabel, who,
  whatLine,
} from './LogParts.jsx';
import { collectedAmount, formatDate, formatMoney, formatNumber } from './requestsModel.js';
import s from './RequestsLog1.module.css';

const FILTERS = [
  ['all', 'الكل', 'All'],
  ['accepted', 'المقبولة', 'Accepted'],
  ['rejected', 'المرفوضة', 'Rejected'],
];

export default function RequestsLog1(props) {
  return <LogFrame {...props}>{(log) => <PeriodTable log={log} />}</LogFrame>;
}

function PeriodTable({ log }) {
  const { english, period, periods } = log;
  const [filter, setFilter] = useState('all');
  const t = (ar, en) => (english ? en : ar);
  const rows = filter === 'all' ? log.rows : log.rows.filter((r) => r.decision.kind === filter);
  const counts = { all: log.rows.length, accepted: log.accepted, rejected: log.rejected };

  return (
    <div className={s.wrap}>
      <div className={s.controls}>
        <UnitSwitch period={period} english={english} />
        <PeriodStepper period={period} periods={periods} english={english} />
        <PeriodJump period={period} periods={periods} english={english} />
      </div>

      <LogFigures log={log} english={english} />

      {log.rows.length === 0 ? (
        <EmptyPeriod period={period} periods={periods} english={english} />
      ) : (
        <section className={s.panel} aria-label={t('طلبات الفترة', 'Requests in the period')}>
          <div className={s.filters} role="group" aria-label={t('القرار', 'Decision')}>
            {FILTERS.map(([key, ar, en]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {english ? en : ar}
                <span className={s.count}>{formatNumber(counts[key], english)}</span>
              </button>
            ))}
          </div>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <caption className={s.srOnly}>{t('الطلبات التي قُبلت أو رُفضت في الفترة', 'Requests accepted or rejected in the period')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('الطلب', 'Request')}</th>
                  <th scope="col">{t('الزبون أو الجهة', 'Customer or organization')}</th>
                  <th scope="col">{t('تاريخ القرار', 'Decided')}</th>
                  <th scope="col">{t('القرار', 'Decision')}</th>
                  <th scope="col" className={s.num}>{t('السعر المتفق عليه', 'Agreed price')}</th>
                  <th scope="col" className={s.num}>{t('المحصّل', 'Collected')}</th>
                  <th scope="col">{t('الحالة الآن', 'Now')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((request) => (
                  <tr key={request.key} data-kind={request.decision.kind}>
                    <td data-label={t('الطلب', 'Request')}><RequestLink request={request} english={english} onOpen={log.openRequest} /></td>
                    <td data-label={t('الزبون أو الجهة', 'Customer')}>
                      <strong className={s.who}>{who(request)}</strong>
                      <span className={s.what}>{whatLine(request, english)}</span>
                    </td>
                    <td data-label={t('تاريخ القرار', 'Decided')} className={s.date}>{formatDate(request.decision.at, english)}</td>
                    <td data-label={t('القرار', 'Decision')}><DecisionTag request={request} english={english} /></td>
                    {request.decision.kind === 'accepted' ? (
                      <>
                        <td data-label={t('السعر المتفق عليه', 'Agreed')} className={s.num}>{formatMoney(request.decision.price, english)}</td>
                        <td data-label={t('المحصّل', 'Collected')} className={s.num} data-short={collectedAmount(request) < request.decision.price ? '' : undefined}>
                          {formatMoney(collectedAmount(request), english)}
                        </td>
                        <td data-label={t('الحالة الآن', 'Now')} className={s.now}>{nowLabel(request, english)}</td>
                      </>
                    ) : (
                      <td colSpan={3} data-label={t('السبب', 'Reason')} className={s.reason}>
                        {request.decision.reason ? <bdi>{request.decision.reason}</bdi> : t('لم يُذكر سبب.', 'No reason given.')}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={5}>{t('مجموع المحصّل في الفترة', 'Total collected in the period')}</th>
                  <td className={s.num}>{formatMoney(log.collected, english)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
