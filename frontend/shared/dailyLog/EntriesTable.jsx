import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import CourierPayment from '../CourierPayment.jsx';
import { countWords } from '../countWords.mjs';
import { formatNum } from '../dailyWorkbenchHelpers.mjs';
import { pressedRow } from '../pressedRow.mjs';
import { tr } from '../reports/reportFormat.js';
import { statusLabel } from '../specialRequests/requestsModel.js';
import { formatCurrency } from '../staffCurrency.mjs';
import t from '../ui/table.module.css';
import { isReturn, measureOf } from './logModel.mjs';
import s from './dailyLog.module.css';

/** Some words with an arrow for what came in and what went out. */
export function Way({ way, inList, children }) {
  const Arrow = { in: ArrowDownLeft, out: ArrowUpRight }[way];
  return (
    <span className={s.kind} data-way={way ?? undefined}>
      {Arrow ? <Arrow size={16} strokeWidth={2} aria-hidden="true" /> : inList ? <span className={s.noArrow} /> : null}
      <bdi>{children}</bdi>
    </span>
  );
}

function Amount({ row, measure, english }) {
  if (measure === 'count') return <bdi>{statusLabel(row.status, english)}</bdi>;
  if (measure === 'pieces') return <bdi dir="ltr">{formatNum(row.quantity)}</bdi>;
  // What the courier got is no part of the sales, so it does not look like one of their amounts (#348).
  if (!row.counted) return row.courier_paid == null ? '—' : <span className={s.courier}><CourierPayment amount={row.courier_paid} t={tr(english)} /></span>;
  return isReturn(row.type) ? <bdi dir="ltr" className={s.returned}>{formatCurrency(-Number(row.amount))}</bdi> : <bdi dir="ltr">{formatCurrency(row.amount)}</bdi>;
}

/**
 * The entries of one section, the newest first. A row opens its entry beside the list.
 *
 * @param {Array<object>} rows — from logModel
 * @param {boolean} withPlace — the entries of more than one place
 * @param {string} [openId]
 * @param {function} onOpen — takes the row's id
 */
export default function EntriesTable({ section, rows, english, withPlace, openId, onOpen, label }) {
  const say = tr(english);
  const measure = measureOf(section);
  const place = withPlace && measure !== 'count';
  return (
    <div className={t.scroll}>
      <table className={`${t.table} ${t.sticky} ${t.opens} ${s.entries}`} aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{say('الوقت', 'Time')}</th>
            <th scope="col">{section === 'expenses' ? say('البيان', 'Description') : say('المنتج', 'Item')}</th>
            <th scope="col">{say('النوع', 'Type')}</th>
            {place ? <th scope="col">{say('الموقع', 'Location')}</th> : null}
            <th scope="col" className={measure === 'count' ? undefined : t.end}>
              {{ money: say('المبلغ', 'Amount'), pieces: say('الكمية', 'Units'), count: say('الحالة', 'Status') }[measure]}
            </th>
            <th scope="col">{say('المرجع', 'Reference')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-selected={openId === row.id || undefined} onClick={(event) => { if (pressedRow(event)) onOpen(row.id); }}>
              <td className={s.time}><time dateTime={row.occurred_at}><bdi>{row.time}</bdi></time></td>
              <td className={s.what}>
                <span className={s.name}>
                  <bdi>{row.summary?.first ?? row.detail}</bdi>
                  {row.summary ? <> <span className={s.others}><bdi dir="ltr">{row.summary.count}</bdi> {row.summary.label}</span></> : null}
                </span>
                {measure !== 'pieces' && row.quantity > 0 ? <small><bdi>{countWords('piece', row.quantity, english ? 'en' : 'ar')}</bdi></small> : null}
                {row.otherSite ? <small>{row.second ? say('إلى', 'To') : say('من', 'From')} <bdi>{row.otherSite}</bdi></small> : null}
              </td>
              <td className={s.kindCell}><Way way={row.way} inList={section === 'sales'}>{row.kindName}</Way></td>
              {place ? <td className={s.place}><bdi>{row.location}</bdi></td> : null}
              <td className={`${s.amount} ${measure === 'count' ? '' : t.end}`} data-way={row.way ?? undefined}><Amount row={row} measure={measure} english={english} /></td>
              <td className={s.reference}>
                <button type="button" className={t.open} data-entry={row.id} aria-haspopup="dialog" onClick={() => onOpen(row.id)}><bdi dir="ltr">{row.reference}</bdi></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
