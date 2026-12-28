// The admin's requests log («السجلّ», #245, #263, #404): the periods, and what happened in the open one. A request shows in
// each period where something happened to it (owner, 12 Dec 2026): it was accepted, its amount received, or it was
// rejected, closed or cancelled. So a period's figures are the sums of its rows.

import LoadFailure from '../LoadFailure.jsx';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import c from '../ui/controls.module.css';
import SelectField from '../ui/SelectField.jsx';
import PeriodLedger from './log/PeriodLedger.jsx';
import { UnitSwitch } from './log/LogParts.jsx';
import { formatMoney } from './requestsModel.js';
import { periodLabel } from './requestsLog.js';
import s from './log/PeriodLedger.module.css';

/** What happened in a period, beside its money: how many were accepted and how many ended without being made. */
function movesText({ rows, accepted, rejected, closed, cancelled }, english) {
  if (!rows) return english ? 'No activity' : 'لا حركة';
  const ended = rejected + closed + cancelled;
  return [
    accepted ? (english ? `${accepted} accepted` : `قُبل ${accepted}`) : null,
    ended ? (english ? `${ended} ended unmade` : `انتهى ${ended} دون تنفيذ`) : null,
  ].filter(Boolean).join(' · ') || (english ? 'Payments only' : 'مقبوضات فقط');
}

/**
 * @param log from fromLogApi(), or null before its first answer
 * @param onPeriod `(key)` shows another period
 * @param onOpen `(id)` opens a request beside the log
 */
export default function RequestsLog({ status, error, log, selectedId, onPeriod, onOpen, onRetry, english }) {
  if (!log && status === 'error') {
    return (
      <LoadFailure title={english ? 'The log did not load' : 'تعذّر تحميل السجلّ'} cause={error ? apiErrorMessage(error, { lang: english ? 'en' : 'ar' }) : undefined} onRetry={onRetry} />
    );
  }
  if (!log) return <div className={s.wrap} role="status" aria-label={english ? 'Loading the log' : 'جارٍ تحميل السجلّ'}><i className={s.skeleton} /><i className={s.skeleton} /></div>;

  const { period, periods } = log;
  return (
    <div className={s.wrap} aria-busy={status === 'loading' || undefined}>
      <nav className={s.rail} aria-label={english ? 'Periods' : 'الفترات'}>
        <UnitSwitch period={period} english={english} onPeriod={onPeriod} />
        <div className={s.periodSelect}>
          <SelectField ariaLabel={english ? 'Period' : 'الفترة'} value={period.key} onChange={(event) => onPeriod(event.target.value)}
            options={periods.map((entry) => ({ value: entry.key, label: `${periodLabel(entry, english)} · ${formatMoney(entry.collected)}` }))} />
        </div>
        <ol className={s.periods}>
          {periods.map((entry) => (
            <li key={entry.key}>
              <button type="button" className={`${c.btn} ${s.period}`} aria-current={entry.key === period.key ? 'true' : undefined} data-quiet={entry.rows === 0 || undefined} onClick={() => onPeriod(entry.key)}>
                <span>{periodLabel(entry, english)}</span>
                <bdi dir="ltr">{formatMoney(entry.collected)}</bdi>
                <small>{movesText(entry, english)}</small>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <PeriodLedger log={log} selectedId={selectedId} onPeriod={onPeriod} onOpen={onOpen} english={english} />
    </div>
  );
}
