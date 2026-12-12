// The admin's requests log («السجلّ», spec #245, #263), the L1 design the owner kept in
// round 4: the period rail (week or month), one summary line for the period, then its rows
// grouped by day as statement rows (time, what happened, the request, the amount in its own
// column). A request shows in each period where something happened to it (owner, 12 Dec
// 2026). Rows that ended without being made are listed apart from the money rows. Each row
// opens its request, and «الرسائل» opens the request's conversation with the customer.

import { useEffect, useState } from 'react';
import {
  Archive, Ban, CheckCircle2, ChevronLeft, ChevronRight, HandCoins, History, MessagesSquare, Undo2,
} from 'lucide-react';
import { ListState, TypeTag } from './RequestParts.jsx';
import { formatMoney, formatNumber, fromApi, statusLabel } from './requestsModel.js';
import {
  byDay, dayLabel, periodLabel, rowAmount, rowKind, splitRows, switchUnitKey, timeOf,
} from './requestsLog.js';
import s from './RequestsLog.module.css';

const pick = (english, ar, en) => (english ? en : ar);

const EVENT_META = {
  // Two words apart at a glance (round-4 test, 13 Dec 2026).
  collected: { icon: HandCoins, word: ['قُبض المبلغ', 'Payment received'] },
  accepted: { icon: CheckCircle2, word: ['تم القبول', 'Accepted'] },
  rejected: { icon: Ban, word: ['رُفض', 'Rejected'] },
  closed: { icon: Archive, word: ['أُغلق', 'Closed'] },
  cancelled: { icon: Undo2, word: ['أُلغي', 'Cancelled'] },
};

const who = (request) => request.organization?.name ?? request.customer.name;

/**
 * @param api `{ log(period, { signal }) → the log payload }`
 * @param periodKey the period in the URL, or null for the current month
 * @param onPeriod `(key)` shows another period
 * @param onOpen `(id)` opens a request's page
 * @param onMessages `(request)` opens the request's conversation, or starts one
 */
export default function RequestsLog({ api, periodKey, onPeriod, onOpen, onMessages, english }) {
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

  const { period, periods, totals, rows } = data;
  const { money, endings } = splitRows(rows);
  const ended = totals.rejected + totals.closed + totals.cancelled;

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
          <p className={s.ledgerIntro}>
            {t(
              'يسرد السجلّ كل حدث على الطلبات (القبول، وقبض المبلغ، والانتهاء دون تنفيذ) في الفترة التي حدث فيها، فقد يظهر الطلب نفسه في أكثر من سطر.',
              'The log lists each event on a request (acceptance, payment received, ending without being made) in the period it happened, so one request can have more than one row.',
            )}
          </p>
          <div className={s.figLine}>
            <p className={s.figLead}>
              <span>{t('المقبوض في الفترة', 'Received in the period')}</span>
              <strong>{formatMoney(totals.collected, english)}</strong>
            </p>
            <p className={s.figSentence}>
              <span data-tone="success">
                <CheckCircle2 size={15} aria-hidden="true" />
                {t(
                  `قُبل ${formatNumber(totals.accepted, false)} بقيمة ${formatMoney(totals.agreed, false)}`,
                  `${totals.accepted} accepted, worth ${formatMoney(totals.agreed, true)}`,
                )}
              </span>
              <span data-tone="ended">
                <Ban size={15} aria-hidden="true" />
                {t(
                  `انتهى ${formatNumber(ended, false)} دون تنفيذ: مرفوض ${formatNumber(totals.rejected, false)}، مغلق ${formatNumber(totals.closed, false)}، ملغي ${formatNumber(totals.cancelled, false)}`,
                  `${ended} ended unmade: ${totals.rejected} rejected, ${totals.closed} closed, ${totals.cancelled} cancelled`,
                )}
              </span>
            </p>
          </div>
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
                  <Day key={key} dayKey={key} rows={dayRows} english={english} onOpen={onOpen} onMessages={onMessages} />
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
                  <Day key={key} dayKey={key} rows={dayRows} english={english} onOpen={onOpen} onMessages={onMessages} />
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

function Day({ dayKey, rows, english, onOpen, onMessages }) {
  return (
    <div className={s.day}>
      <h4 className={s.dayTitle}>{dayLabel(dayKey, english)}</h4>
      <ul className={s.entries}>
        {rows.map((row) => (
          <li key={`${row.event}:${row.request.id}:${row.at}`} className={s.entry}>
            <StatementRow row={row} english={english} onOpen={onOpen} />
            <MessagesButton request={row.request} english={english} onMessages={onMessages} />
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

function StatementRow({ row, english, onOpen }) {
  const kind = rowKind(row);
  const meta = EVENT_META[kind];
  const Icon = meta.icon;
  const Chevron = english ? ChevronRight : ChevronLeft;
  const amount = rowAmount(row);
  return (
    <button type="button" className={s.statement} data-kind={kind} onClick={() => onOpen(row.request.id)}>
      <span className={s.stTime}>{timeOf(row.at, english)}</span>
      <span className={s.stEvent}><Icon size={15} aria-hidden="true" />{pick(english, ...meta.word)}</span>
      <span className={s.stRequest}>
        <span className={s.stWho}>
          <TypeTag type={row.request.type} english={english} compact />
          <span className={s.ref}>#{row.request.id}</span>
          <strong><bdi>{who(row.request)}</bdi></strong>
        </span>
        <span className={s.stDetail}><bdi>{rowDetail(row, english)}</bdi></span>
      </span>
      {amount === null ? (
        <span className={s.amount} data-kind="none"><span>{pick(english, 'لا مبلغ', 'No amount')}</span></span>
      ) : (
        <span className={s.amount} data-kind={kind}>
          <strong>{formatMoney(amount, english)}</strong>
          <span>{kind === 'collected' ? pick(english, 'مقبوض', 'received') : pick(english, 'متفق عليه', 'agreed')}</span>
        </span>
      )}
      <Chevron size={16} className={s.chevron} aria-hidden="true" />
    </button>
  );
}

/** «الرسائل»: the request's conversation with the customer, or a new one. */
function MessagesButton({ request, english, onMessages }) {
  const unread = request.support_conversation?.unread ?? 0;
  return (
    <button
      type="button"
      className={s.messagesBtn}
      disabled={!onMessages}
      onClick={() => onMessages?.(request)}
      title={request.support_conversation
        ? pick(english, `محادثة ${request.support_conversation.id} مع الزبون`, `Conversation ${request.support_conversation.id} with the customer`)
        : pick(english, 'لا محادثة بعد: تبدأ واحدة', 'No conversation yet: starts one')}
    >
      <MessagesSquare size={15} aria-hidden="true" />
      {pick(english, 'الرسائل', 'Messages')}
      {unread ? <span className={s.unread}>{formatNumber(unread, english)}</span> : null}
    </button>
  );
}
