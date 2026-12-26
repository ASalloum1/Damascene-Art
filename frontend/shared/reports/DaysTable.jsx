import { pressedRow } from '../pressedRow.mjs';
import t from '../ui/table.module.css';
import Change from './Change.jsx';
import { beforePointName, earlierLabel, moneyOf, outMoneyOf, periodLabel, pointName } from './overviewModel.mjs';
import { formatDay, tr } from './reportFormat.js';
import s from './SalesReport.module.css';

const Money = ({ children }) => <bdi dir="ltr">{children}</bdi>;

/** The heading of a point: the weekday and its date, or the days of its week. */
export const pointHeading = (step, key, to, english) => (step === 'day' ? formatDay(key, english) : pointName(step, key, to, english));

/**
 * The table behind the chart, the latest day first: each with what was sold, what was refunded and the day it stands
 * beside. A day opens its sales.
 *
 * @param {function} [onOpen] — takes the point; on paper there is nothing to open
 */
export default function DaysTable({ overview, period, english, openKey, onOpen, sticky = true }) {
  const say = tr(english);
  const { points, step, before } = overview;
  const then = before ? earlierLabel(before, english) : null;
  const weeks = step === 'week';
  const days = points.toReversed();
  if (!points.length) return null;
  return (
    <div className={t.card}>
      <div className={t.scroll}>
        <table className={`${t.table} ${sticky ? t.sticky : ''} ${onOpen ? t.opens : ''} ${s.days}`} aria-label={weeks ? say('أسابيع الفترة', 'The weeks of the period') : say('أيام الفترة', 'The days of the period')}>
          <thead>
            <tr>
              <th scope="col">{weeks ? say('الأسبوع', 'Week') : say('اليوم', 'Day')}</th>
              <th scope="col" className={t.end}>{say('المبيعات', 'Sales')}</th>
              <th scope="col" className={t.end}>{say('قيمة البيع', 'Sale value')}</th>
              <th scope="col" className={t.end}>{say('المردود', 'Refunded')}</th>
              <th scope="col" className={t.end}>{say('الصافي', 'Net')}</th>
              {then ? <th scope="col" className={t.end}>{weeks ? say('يقابله', 'Compared week') : say('اليوم المقابل', 'Compared day')}</th> : null}
              {then ? <th scope="col" className={t.end}>{say('صافيه', 'Net then')}</th> : null}
              {then ? <th scope="col">{say('الفرق', 'Difference')}</th> : null}
            </tr>
          </thead>
          <tbody>
            {days.map((point) => {
              const quiet = !point.sales_count && !Number(point.refunds_amount);
              const heading = point.key ? pointHeading(step, point.key, period.to, english) : null;
              return (
                <tr key={point.key ?? point.before_key} data-selected={(openKey && point.key === openKey) || undefined} data-quiet={quiet || undefined}
                  onClick={onOpen && !quiet ? (event) => { if (pressedRow(event)) onOpen(point); } : undefined}>
                  <th scope="row">
                    {!heading ? <span className={s.muted}>{say('لا يوم مقابل', 'No such day')}</span>
                      : onOpen && !quiet ? <button type="button" className={t.open} data-day={point.key} aria-haspopup="dialog" onClick={() => onOpen(point)}>{heading}</button>
                        : heading}
                  </th>
                  <td className={t.end}>{point.key ? point.sales_count.toLocaleString('en-US') : '—'}</td>
                  <td className={t.end}><Money>{moneyOf(point.sales_amount)}</Money></td>
                  <td className={`${t.end} ${Number(point.refunds_amount) ? s.out : s.muted}`}><Money>{Number(point.refunds_amount) ? outMoneyOf(point.refunds_amount) : '—'}</Money></td>
                  <td className={`${t.end} ${s.strong}`}><Money>{moneyOf(point.net_amount)}</Money></td>
                  {then ? <td className={`${t.end} ${s.muted}`}>{point.before_key ? beforePointName(step, point, before, english) : '—'}</td> : null}
                  {then ? <td className={`${t.end} ${s.muted}`}><Money>{moneyOf(point.before_net_amount)}</Money></td> : null}
                  {then ? <td><Change change={point.change} english={english} /></td> : null}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{periodLabel(period, before, english)}</th>
              <td className={t.end}>{overview.sales_count.toLocaleString('en-US')}</td>
              <td className={t.end}><Money>{moneyOf(overview.sales_amount)}</Money></td>
              <td className={t.end}><Money>{Number(overview.refunds_amount) ? outMoneyOf(overview.refunds_amount) : '—'}</Money></td>
              <td className={t.end}><Money>{moneyOf(overview.net_amount)}</Money></td>
              {then ? <td className={t.end}>{then}</td> : null}
              {then ? <td className={t.end}><Money>{moneyOf(before.net_amount)}</Money></td> : null}
              {then ? <td><Change change={overview.change} english={english} /></td> : null}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
