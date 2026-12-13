// The admin's requests log («السجلّ», spec #245, #263): round 3's L2 design, which the owner
// brought back in round 5, ported from shared/specialRequestsPrototype/RequestsLog3.jsx on the
// server's data. The period rail (week or month); the period's two figure groups (money, and
// requests); then its rows grouped by day as cards. A request shows in each period where
// something happened to it (owner, 12 Dec 2026). Rows that ended without being made are listed
// apart from the money rows. Each card opens its request.

import { useEffect, useState } from 'react';
import { Archive, Ban, CheckCircle2, HandCoins, History, Undo2 } from 'lucide-react';
import { ListState, TypeTag, whatLine } from './RequestParts.jsx';
import { formatMoney, formatNumber, fromApi, statusLabel } from './requestsModel.js';
import {
  byDay, dayLabel, periodLabel, rowAmount, rowKind, splitRows, switchUnitKey, timeOf,
} from './requestsLog.js';
import s from './RequestsLog.module.css';

const pick = (english, ar, en) => (english ? en : ar);

// What is still to collect (owner, round 5): every accepted request not yet delivered or
// cancelled, as of today. The owner may rename it; this is its only copy.
const PENDING_LABEL = ['بانتظار القبض', 'Awaiting collection'];

const EVENT_META = {
  collected: { icon: HandCoins, long: ['قُبض عند التسليم', 'Received at delivery'] },
  accepted: { icon: CheckCircle2, long: ['قُبل الطلب', 'Request accepted'] },
  rejected: { icon: Ban, long: ['رُفض الطلب', 'Request rejected'] },
  closed: { icon: Archive, long: ['أُغلق الطلب', 'Request closed'] },
  cancelled: { icon: Undo2, long: ['أُلغي بعد القبول', 'Cancelled after acceptance'] },
};

const who = (request) => request.organization?.name ?? request.customer.name;

/**
 * @param api `{ log(period, { signal }) → the log payload }`
 * @param periodKey the period in the URL, or null for the current month
 * @param onPeriod `(key)` shows another period
 * @param onOpen `(id)` opens a request's page
 */
export default function RequestsLog({ api, periodKey, onPeriod, onOpen, english }) {
  const [reloadKey, setReloadKey] = useState(0);
  // The last answer and the load it answers: until the current load answers, the page
  // is loading and keeps showing the previous period.
  const loadKey = `${periodKey ?? ''}:${reloadKey}`;
  const [result, setResult] = useState({ key: null, status: 'loading', data: null });
  const state = result.key === loadKey ? result : { status: 'loading', data: result.data };
  const t = (ar, en) => pick(english, ar, en);

  useEffect(() => {
    const controller = new AbortController();
    api.log(periodKey, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult({
          key: loadKey,
          status: 'ready',
          data: { ...data, rows: (data?.rows ?? []).map((row) => ({ ...row, request: fromApi(row.request) })) },
        });
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return;
        console.error('RequestsLog.load: failed to load the requests log', { period: periodKey, status: error?.status });
        setResult({ key: loadKey, status: 'error', data: null });
      });
    return () => controller.abort();
  }, [api, periodKey, loadKey]);

  const { data } = state;
  if (!data) {
    return (
      <div className={s.statePanel}>
        <ListState status={state.status === 'error' ? 'error' : 'loading'} english={english} onRetry={() => setReloadKey((k) => k + 1)} rows={5} />
      </div>
    );
  }

  const { period, periods, totals, pending, rows } = data;
  const { money, endings } = splitRows(rows);

  return (
    <div className={s.wrap} data-loading={state.status === 'loading' ? '' : undefined}>
      <nav className={s.rail} aria-label={t('الفترات', 'Periods')}>
        <div className={s.railHead}>
          <div className={s.unitSwitch} role="radiogroup" aria-label={t('طول الفترة', 'Period length')}>
            {[['week', t('أسبوع', 'Week')], ['month', t('شهر', 'Month')]].map(([unit, label]) => (
              <button
                key={unit}
                type="button"
                role="radio"
                aria-checked={period.unit === unit}
                onClick={() => (period.unit === unit ? null : onPeriod(switchUnitKey(period, unit)))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <ol className={s.periods}>
          {periods.map((entry) => {
            const entryEnded = entry.rejected + entry.closed + entry.cancelled;
            return (
              <li key={entry.key}>
                <button type="button" className={s.periodBtn} aria-current={entry.key === period.key ? 'true' : undefined} onClick={() => onPeriod(entry.key)}>
                  <span className={s.periodTitle}>
                    {periodLabel(entry, english)}
                    {entry.current ? <span className={s.nowTag}>{t('الحالية', 'Current')}</span> : null}
                  </span>
                  <span className={s.periodTotal}>{formatMoney(entry.collected, english)}</span>
                  <span className={s.periodCounts}>
                    {entry.rows === 0
                      ? t('لا حركة', 'No activity')
                      : t(
                        `قُبل ${formatNumber(entry.accepted, false)} · انتهى ${formatNumber(entryEnded, false)} دون تنفيذ`,
                        `${entry.accepted} accepted · ${entryEnded} ended unmade`,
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
          <h2 className={s.ledgerTitle}>{periodLabel(period, english)}</h2>
          <FiguresGroups totals={totals} pending={pending} english={english} />
        </header>

        {rows.length === 0 ? (
          <div className={s.emptyPeriod}>
            <History size={26} aria-hidden="true" />
            <h3>{t('لا حركة على الطلبات في هذه الفترة', 'Nothing happened to a request in this period')}</h3>
            <p>
              {t(
                'يظهر الطلب في كل فترة حدث له فيها شيء: قبوله، أو قبض مبلغه عند التسليم، أو رفضه، أو إغلاقه، أو إلغاؤه.',
                'A request appears in each period where something happened to it: accepted, an amount received at delivery, rejected, closed or cancelled.',
              )}
            </p>
            {period.previous && periods.some((entry) => entry.key === period.previous) ? (
              <button type="button" className={s.textBtn} onClick={() => onPeriod(period.previous)}>
                {t('عرض الفترة السابقة', 'Show the period before')}
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {money.length ? (
              <section className={s.group} aria-labelledby="rq-log-money">
                <h3 id="rq-log-money" className={s.groupTitle}>{t('القبول والمقبوض', 'Accepted and received')}</h3>
                {byDay(money).map(([key, dayRows]) => (
                  <Day key={key} dayKey={key} rows={dayRows} english={english} onOpen={onOpen} />
                ))}
              </section>
            ) : null}
            {endings.length ? (
              <section className={s.group} data-endings="" aria-labelledby="rq-log-endings">
                <h3 id="rq-log-endings" className={s.groupTitle}>
                  {t('انتهت دون تنفيذ', 'Ended without being made')}
                  <span className={s.groupHint}>{t('مرفوضة، مغلقة، ملغاة', 'Rejected, closed, cancelled')}</span>
                </h3>
                {byDay(endings).map(([key, dayRows]) => (
                  <Day key={key} dayKey={key} rows={dayRows} english={english} onOpen={onOpen} />
                ))}
              </section>
            ) : null}
            <p className={s.ledgerTotal}>
              <span>{t('مجموع المقبوض في الفترة', 'Total received in the period')}</span>
              <strong>{formatMoney(totals.collected, english)}</strong>
            </p>
          </>
        )}
      </section>
    </div>
  );
}

function Day({ dayKey, rows, english, onOpen }) {
  return (
    <div className={s.day}>
      <h4 className={s.dayTitle}>{dayLabel(dayKey, english)}</h4>
      <ul className={s.entries}>
        {rows.map((row) => (
          <li key={`${row.event}:${row.request.id}:${row.at}`}>
            <CardRow row={row} english={english} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The line under the request: the price and where it is now, or the reason. */
function rowDetail(row, english) {
  const { request } = row;
  switch (rowKind(row)) {
    case 'accepted':
      return pick(
        english,
        `بسعر ${formatMoney(request.decision?.price, false)} · الآن: ${statusLabel(request.status, false)}`,
        `at ${formatMoney(request.decision?.price, true)} · now: ${statusLabel(request.status, true)}`,
      );
    case 'collected':
      return pick(
        english,
        `من السعر المتفق عليه ${formatMoney(request.decision?.price, false)}`,
        `of the agreed ${formatMoney(request.decision?.price, true)}`,
      );
    case 'cancelled':
      return request.cancellation?.reason ?? pick(
        english,
        `كان قد قُبل بسعر ${formatMoney(request.decision?.price, false)}. لم يُكتب سبب.`,
        `Had been accepted at ${formatMoney(request.decision?.price, true)}. No reason written.`,
      );
    default:
      return request.decision?.reason ?? pick(english, 'لم يُكتب سبب.', 'No reason written.');
  }
}

/** The amount a row shows: received (counts in the total), agreed (does not), or none. */
function RowAmount({ row, english }) {
  const kind = rowKind(row);
  const amount = rowAmount(row);
  if (amount === null) {
    return <span className={s.amount} data-kind="none"><span>{pick(english, 'لا مبلغ', 'No amount')}</span></span>;
  }
  return (
    <span className={s.amount} data-kind={kind}>
      <strong>{formatMoney(amount, english)}</strong>
      <span>{kind === 'collected' ? pick(english, 'مقبوض', 'received') : pick(english, 'متفق عليه', 'agreed')}</span>
    </span>
  );
}

/** A card row: icon tile, the request, what was asked, what happened, and the amount block. */
function CardRow({ row, english, onOpen }) {
  const kind = rowKind(row);
  const meta = EVENT_META[kind];
  const Icon = meta.icon;
  return (
    <button type="button" className={s.cardRow} data-kind={kind} onClick={() => onOpen(row.request.id)}>
      <span className={s.cardIcon} aria-hidden="true"><Icon size={18} /></span>
      <span className={s.cardMain}>
        <span className={s.cardTop}>
          <TypeTag type={row.request.type} english={english} compact />
          <span className={s.ref}>#{row.request.id}</span>
          <strong className={s.cardWho}><bdi>{who(row.request)}</bdi></strong>
          <span className={s.cardTime}>{timeOf(row.at, english)}</span>
        </span>
        <span className={s.cardWhat}>{whatLine(row.request, english)}</span>
        <span className={s.cardNote}>
          <strong>{pick(english, ...meta.long)}</strong>
          {' · '}
          <bdi>{rowDetail(row, english)}</bdi>
        </span>
      </span>
      <RowAmount row={row} english={english} />
    </button>
  );
}

/** The period's figures: money on one side, requests on the other. */
function FiguresGroups({ totals, pending, english }) {
  const t = (ar, en) => pick(english, ar, en);
  const counts = [
    ['accepted', t('مقبولة', 'Accepted'), totals.accepted],
    ['rejected', t('مرفوضة', 'Rejected'), totals.rejected],
    ['closed', t('مغلقة', 'Closed'), totals.closed],
    ['cancelled', t('ملغاة', 'Cancelled'), totals.cancelled],
  ];
  return (
    <div className={s.figGroups}>
      <dl className={s.figMoney}>
        <div data-lead="">
          <dt>{t('المقبوض في الفترة', 'Received in the period')}</dt>
          <dd>{formatMoney(totals.collected, english)}</dd>
          <span className={s.figNote}>
            {t(`الطلبات المسلَّمة: ${formatNumber(totals.collected_count, false)}`, `Requests delivered: ${totals.collected_count}`)}
          </span>
        </div>
        {/* As of today and from every month, so the same on every period (owner, round 5). */}
        <div>
          <dt>{pick(english, ...PENDING_LABEL)}</dt>
          <dd>{formatMoney(pending.amount, english)}</dd>
          <span className={s.figNote}>{t('يُقبض عند التسليم', 'Collected on delivery')}</span>
        </div>
      </dl>
      <dl className={s.figCounts} data-figures="counts">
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
