import { isolateMoney } from '../inlineValue.jsx';
import PageLink from '../staffShell/PageLink.jsx';
import Peek from '../ui/Peek.jsx';
import Change from './Change.jsx';
import { columnNames, earlierLabel, moneyOf, outMoneyOf, periodLabel, pointName, resultOf } from './overviewModel.mjs';
import { tr } from './reportFormat.js';
import TrendChart, { TrendKeys } from './TrendChart.jsx';
import s from './SalesReport.module.css';

const Money = ({ children }) => <bdi dir="ltr">{children}</bdi>;

/** The lines under the net: each with the same amount of the days before. `before` is left out where the server gives none. */
export function overviewLines({ report, role, english }) {
  const t = tr(english);
  const { overview, sales_by_channel: channels, expenses } = report;
  const { before } = overview;
  const branch = role === 'branch' || channels.online.sales_amount === null;
  const line = (key, name, now, then, more) => ({ key, name, now, then, ...more });
  return [
    line('sales', branch ? t('المبيعات الحضورية بعد المفاصلة', 'In-store sales after bargaining') : t('قيمة البيع بعد المفاصلة', 'Sales after bargaining'),
      moneyOf(overview.sales_amount), before && moneyOf(before.sales_amount), channels.online.sales_amount !== null && channels.in_store.sales_amount !== null
        ? { parts: [{ key: 'online', label: t('الأونلاين', 'Online'), value: <Money>{moneyOf(channels.online.sales_amount)}</Money> }, { key: 'store', label: t('الحضوري', 'In store'), value: <Money>{moneyOf(channels.in_store.sales_amount)}</Money> }] }
        : null),
    line('refunds', branch ? t('ردّ بيع الفرع', 'In-store sale refunds') : t('المبالغ المردودة بتاريخ ردّها', 'Refunds, by refund date'),
      outMoneyOf(overview.refunds_amount), before && outMoneyOf(before.refunds_amount), { out: Number(overview.refunds_amount) > 0, percent: overview.refund_percent }),
    line('count', t('عدد المبيعات', 'Number of sales'), overview.sales_count.toLocaleString('en-US'), before && before.sales_count.toLocaleString('en-US')),
    line('average', t('متوسط قيمة البيع', 'Average sale'), moneyOf(overview.average_amount), before && moneyOf(before.average_amount)),
    branch ? line('owed', t('دفعه الفرع عن مرتجعات أونلاين', 'Branch paid for online returns'), moneyOf(channels.online.refunds_amount), null, { note: t('مستحق على الأونلاين، لا يُخصم', 'Owed back by online, not deducted') }) : null,
    line('expenses', t('إجمالي المصاريف', 'Total expenses'), moneyOf(expenses.expense_total), null, { page: 'expenses-vendors' }),
    line('vendors', t('إجمالي دفعات التجّار', 'Total vendor payments'), moneyOf(expenses.vendor_payment_total), null, { page: 'expenses-vendors' }),
  ].filter(Boolean);
}

/** The net of the period, what became of it since the days before, and both drawn day by day. */
export default function SalesOverview({ report, role, english, empty, onOpenDay, onOpenRefunds, onNavigate }) {
  const t = tr(english);
  const { overview, period } = report;
  const { before, points, step } = overview;
  const result = resultOf(overview, english);
  const now = periodLabel(period, before, english);
  const then = before ? earlierLabel(before, english) : null;
  const [nowColumn, thenColumn] = columnNames(period, before, english);
  const lines = overviewLines({ report, role, english });
  const amount = ({ key, now: value, parts, out, name, percent, page }) => {
    if (parts) return <Peek name={t(`${name}: ${value}. الأونلاين والحضوري`, `${name}: ${value}. Online and in store`)} parts={parts}><Money>{value}</Money></Peek>;
    if (key === 'refunds' && out) {
      return (
        <button type="button" className={s.figure} aria-haspopup="dialog" aria-label={`${name}: ${value}`} onClick={onOpenRefunds} title={percent === null ? undefined : t(`${percent}% من المبيعات`, `${percent}% of the sales`)}>
          <Money>{value}</Money>
        </button>
      );
    }
    if (page) {
      return <PageLink page={page} className={s.figure} navigate={onNavigate} title={t('المصاريف والدفعات', 'Expenses & Payments')}><Money>{value}</Money></PageLink>;
    }
    return <Money>{value}</Money>;
  };
  return (
    <section className={s.overview} aria-label={t('ملخص الفترة', 'Period summary')}>
      <div className={s.result}>
        <div className={s.lead}>
          <h3>{t('صافي المبيعات', 'Net sales')}</h3>
          <p className={s.net}><Money>{moneyOf(overview.net_amount)}</Money><Change change={overview.change} english={english} empty={null} /></p>
          <p className={s.sentence}>{isolateMoney(result.text)}</p>
        </div>
        <table className={s.lines}>
          <caption className="visually-hidden">{t('أرقام الفترة وما قبلها', 'The period and the one before it')}</caption>
          <thead>
            <tr><td /><th scope="col">{nowColumn}</th>{then ? <th scope="col">{thenColumn}</th> : null}</tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.key} data-line={line.key} data-out={line.out || undefined}>
                <th scope="row">{line.name}{line.note ? <small>{line.note}</small> : null}</th>
                <td>{amount(line)}</td>
                {then ? <td>{line.then ? <Money>{line.then}</Money> : null}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!empty && points.length ? (
        <figure className={s.trend} aria-label={t(`مبيعات ${now}${then ? ` وبجانبها ${then}` : ''}`, `Sales of ${now}${then ? ` beside ${then}` : ''}`)}>
          <TrendKeys now={now} before={then} refunds={points.some((point) => Number(point.refunds_amount))} english={english} />
          <div className={s.plot}>
            <TrendChart points={points} step={step} to={period.to} english={english} onOpen={onOpenDay}
              name={t('المبيعات بالأعمدة. السهمان يمين ويسار ينقلان بين النقاط.', 'Sales as bars. The left and right arrows move between the points.')} />
          </div>
          {step === 'hour' ? <HoursTable points={points} now={now} then={then} english={english} /> : null}
        </figure>
      ) : null}
    </section>
  );
}

/** A day's hours for who cannot see the chart; for a longer period the table of days on the page has the same. */
function HoursTable({ points, now, then, english }) {
  const t = tr(english);
  return (
    <table className="visually-hidden">
      <caption>{t('المبيعات ساعة ساعة', 'Sales hour by hour')}</caption>
      <thead><tr><th scope="col">{t('الساعة', 'Hour')}</th><th scope="col">{now}</th>{then ? <th scope="col">{then}</th> : null}</tr></thead>
      <tbody>
        {points.map((point) => (
          <tr key={point.key ?? point.before_key}>
            <th scope="row">{pointName('hour', point.key ?? point.before_key, '', english)}</th>
            <td>{moneyOf(point.sales_amount)}</td>{then ? <td>{moneyOf(point.before_sales_amount)}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
