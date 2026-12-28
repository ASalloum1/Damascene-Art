import { pressedRow } from '../pressedRow.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';
import t from '../ui/table.module.css';
import { moneyOf, outMoneyOf } from './overviewModel.mjs';
import { formatDateTime, formatTime, tr } from './reportFormat.js';
import s from './SalesReport.module.css';

/**
 * Every sale and refund of some days, the latest first. An online sale opens its order, an in-store sale its day in the
 * daily log.
 *
 * @param {Array<object>} rows — from `reportRows`
 * @param {boolean} [withDate] — the rows are of more than one day
 * @param {boolean} [withStore] — of more than one store
 */
export default function SaleRows({ rows, role, english, timeZone, withDate = false, withStore = false, sticky = true, onOpen, label }) {
  const say = tr(english);
  const refunds = rows.some((row) => row.kind === 'refund');
  const kind = (row) => {
    if (row.kind === 'sale') return row.channel === 'online' ? say('بيع أونلاين', 'Online sale') : say('بيع حضوري', 'In-store sale');
    if (row.channel === 'in_store') return say('ردّ بيع حضوري', 'In-store refund');
    // A branch hands the money over for the online store: it is owed, not taken from its sales.
    return role === 'branch' ? say('ردّ أونلاين، لا يُخصم', 'Online refund, not deducted') : say('ردّ أونلاين', 'Online refund');
  };
  return (
    <div className={t.card}>
      <div className={t.scroll}>
        <table className={`${t.table} ${sticky ? t.sticky : ''} ${s.rows}`} aria-label={label}>
          <thead>
            <tr>
              <th scope="col">{withDate ? say('التاريخ والوقت', 'Date and time') : say('الوقت', 'Time')}</th>
              <th scope="col">{say('المرجع', 'Reference')}</th>
              <th scope="col">{say('النوع', 'Type')}</th>
              {withStore || (refunds && role !== 'branch') ? <th scope="col">{say('المتجر', 'Store')}</th> : null}
              {refunds ? <th scope="col">{say('سجّل الردّ', 'Refund recorded by')}</th> : null}
              <th scope="col" className={t.end}>{say('المبلغ', 'Amount')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const opens = onOpen && row.kind === 'sale';
              const reference = <bdi dir="ltr">{row.reference ?? '—'}</bdi>;
              return (
                <tr key={row.id} data-opens={opens || undefined} onClick={opens ? (event) => { if (pressedRow(event)) onOpen(row); } : undefined}>
                  <td className={s.time}><time dateTime={row.at}>{withDate ? formatDateTime(row.at, english, timeZone) : formatTime(row.at, english, timeZone)}</time></td>
                  <td>{opens ? <button type="button" className={t.open} onClick={() => onOpen(row)}>{reference}</button> : reference}</td>
                  <td>{kind(row)}</td>
                  {withStore || (refunds && role !== 'branch') ? <td><bdi>{storeDisplayName(row.store, english) || '—'}</bdi></td> : null}
                  {refunds ? <td>{row.kind === 'refund' ? <bdi>{row.recorded_by ?? '—'}</bdi> : null}</td> : null}
                  <td className={`${t.end} ${row.kind === 'refund' ? s.out : s.strong}`}><bdi dir="ltr">{row.kind === 'refund' ? outMoneyOf(row.amount) : moneyOf(row.amount)}</bdi></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
