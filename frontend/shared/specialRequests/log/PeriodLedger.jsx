// One period of the requests log (#244 design 3, approved in #257; #404): its figures, then its rows. Requests that ended
// without being made stand apart from the money. Every row opens its request.

import { countWords } from '../../countWords.mjs';
import { isolateMoney } from '../../inlineValue.jsx';
import { pressedRow } from '../../pressedRow.mjs';
import { dateTimeText } from '../../staffDateTime.mjs';
import figures from '../../ui/figures.module.css';
import table from '../../ui/table.module.css';
import { KindTag, StatusBadge, WhatLine } from '../RequestParts.jsx';
import { formatMoney, statusLabel, whoSent } from '../requestsModel.js';
import { periodLabel } from '../requestsLog.js';
import { EmptyPeriod } from './LogParts.jsx';
import s from './PeriodLedger.module.css';

const pick = (english, ar, en) => (english ? en : ar);

/** @param log from fromLogApi(); `onPeriod(key)` shows another period; `onOpen(id)` opens a request */
export default function PeriodLedger({ log, selectedId, onPeriod, onOpen, english }) {
  const t = (ar, en) => pick(english, ar, en);
  const { period, periods } = log;
  const row = (event) => ({
    'data-kind': event.kind,
    'data-selected': event.request.id === selectedId || undefined,
    onClick: (press) => { if (pressedRow(press)) onOpen(event.request.id); },
  });
  const money = (amount) => <bdi dir="ltr">{formatMoney(amount)}</bdi>;

  return (
    <section className={s.ledger} aria-label={t('السجلّ', 'Log')}>
      <h2 className={s.title}>{periodLabel(period, english)}</h2>
      <Figures log={log} english={english} />

      {log.rows.length === 0 ? <EmptyPeriod period={period} periods={periods} english={english} onPeriod={onPeriod} /> : null}

      {log.money.length ? (
        <section className={s.part} aria-labelledby="requests-log-money">
          <h3 id="requests-log-money">{t('القبول والمقبوض', 'Accepted and received')}</h3>
          <div className={table.card}>
            <div className={table.scroll}>
              <table className={`${table.table} ${table.opens} ${s.rows}`}>
                <thead>
                  <tr>
                    <th scope="col">{t('الطلب', 'Request')}</th>
                    <th scope="col">{t('ما حدث', 'What happened')}</th>
                    <th scope="col">{t('التاريخ', 'Date')}</th>
                    <th scope="col" className={table.end}>{t('المتفق عليه', 'Agreed')}</th>
                    <th scope="col" className={table.end}>{t('المقبوض', 'Received')}</th>
                  </tr>
                </thead>
                <tbody>
                  {log.money.map((event) => (
                    <tr key={event.key} {...row(event)}>
                      <RequestCell event={event} english={english} onOpen={onOpen} />
                      <td>
                        {event.kind === 'collected' ? t('قُبض عند التسليم', 'Received at delivery') : t('قُبل الطلب', 'Accepted')}
                        {event.kind === 'accepted' ? <small>{t(`الآن: ${statusLabel(event.request.status, false)}`, `Now: ${statusLabel(event.request.status, true)}`)}</small> : null}
                      </td>
                      <td>{dateTimeText(event.at, english, event.timeZone)}</td>
                      <td className={table.end}>{money(event.request.decision.price)}</td>
                      <td className={table.end}>{event.kind === 'collected' ? <strong>{money(event.amount)}</strong> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={4}>{t('مجموع المقبوض في الفترة', 'Total received in the period')}</th>
                    <td className={table.end}>{money(log.collected)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </section>
      ) : null}

      {log.endings.length ? (
        <section className={s.part} aria-labelledby="requests-log-endings">
          <h3 id="requests-log-endings">{t('انتهت دون تنفيذ', 'Ended without being made')}</h3>
          <div className={table.card}>
            <div className={table.scroll}>
              <table className={`${table.table} ${table.opens} ${s.rows}`}>
                <thead>
                  <tr>
                    <th scope="col">{t('الطلب', 'Request')}</th>
                    <th scope="col">{t('كيف انتهى', 'How it ended')}</th>
                    <th scope="col">{t('التاريخ', 'Date')}</th>
                    <th scope="col">{t('السبب', 'Reason')}</th>
                  </tr>
                </thead>
                <tbody>
                  {log.endings.map((event) => (
                    <tr key={event.key} {...row(event)}>
                      <RequestCell event={event} english={english} onOpen={onOpen} />
                      <td>
                        <StatusBadge status={event.kind} english={english} />
                        {event.kind === 'cancelled' ? <small>{isolateMoney(t(`كان قد قُبل بسعر ${formatMoney(event.request.decision.price)}`, `Had been accepted at ${formatMoney(event.request.decision.price)}`))}</small> : null}
                      </td>
                      <td>{dateTimeText(event.at, english, event.timeZone)}</td>
                      <td className={s.reason}>{event.reason ? <bdi>{event.reason}</bdi> : <span>{t('لم يُكتب سبب', 'No reason written')}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : null}
    </section>
  );
}

/** Who sent it and what for, with its kind and number (the owner's order of a row, #257). */
function RequestCell({ event: { request }, english, onOpen }) {
  return (
    <th scope="row">
      <button type="button" className={table.open} data-request={request.id} aria-haspopup="dialog" onClick={() => onOpen(request.id)}><bdi>{whoSent(request)}</bdi></button>
      <span className={s.what}>
        <KindTag request={request} english={english} />
        <span>#{request.id}</span>
        <WhatLine request={request} english={english} />
      </span>
    </th>
  );
}

function Figures({ log, english }) {
  const t = (ar, en) => pick(english, ar, en);
  const counts = [
    [t('مقبولة', 'Accepted'), log.accepted],
    [t('مرفوضة', 'Rejected'), log.rejected],
    [t('مغلقة', 'Closed'), log.closed],
    [t('ملغاة', 'Cancelled'), log.cancelled],
  ];
  return (
    <dl className={`${figures.strip} ${s.figures}`}>
      <div className={figures.figure}>
        <dt>{t('المقبوض في الفترة', 'Received in the period')}</dt>
        <dd>{formatMoney(log.collected)}</dd>
        <small>{log.received ? t(`من تسليم ${countWords('request', log.received, 'ar', { afterPreposition: true })}`, `${countWords('request', log.received, 'en')} delivered`) : t('لم يُسلَّم طلب', 'No request delivered')}</small>
      </div>
      {/* The same in every period: every accepted request not yet delivered or cancelled, as of today (owner, round 5). The note says so. */}
      <div className={figures.figure}>
        <dt>{t('بانتظار القبض', 'Awaiting collection')}</dt>
        <dd>{formatMoney(log.pending)}</dd>
        <small>{t('حتى اليوم، ويُقبض عند التسليم', 'As of today, collected on delivery')}</small>
      </div>
      {counts.map(([label, value]) => (
        <div key={label} className={figures.figure} data-count="" data-quiet={value === 0 || undefined}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}
