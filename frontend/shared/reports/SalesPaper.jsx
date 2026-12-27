import { createPortal } from 'react-dom';
import PrintLogo from '../brand/PrintLogo.jsx';
import { isolateMoney } from '../inlineValue.jsx';
import { dateTimeText } from '../staffDateTime.mjs';
import { STORE_NAME } from '../storeBrand.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';
import table from '../ui/table.module.css';
import Change from './Change.jsx';
import DaysTable from './DaysTable.jsx';
import { columnNames, earlierLabel, moneyOf, outMoneyOf, periodLabel, rangeText, reportRows, resultOf } from './overviewModel.mjs';
import { tr } from './reportFormat.js';
import SaleRows from './SaleRows.jsx';
import { overviewLines } from './SalesOverview.jsx';
import TopProducts from './TopProducts.jsx';
import TrendChart, { TrendKeys } from './TrendChart.jsx';
import s from './SalesPaper.module.css';

const Money = ({ children }) => <bdi dir="ltr">{children}</bdi>;

/**
 * The report on A4: what the page shows, with every column of its tables and nothing to press. A day prints its sales; a
 * longer period prints its days and what was refunded.
 */
export default function SalesPaper({ report, site, role, english }) {
  const t = tr(english);
  const { overview, period } = report;
  const { before, points, step, sites } = overview;
  const now = periodLabel(period, before, english);
  const then = before ? earlierLabel(before, english) : null;
  const [nowColumn, thenColumn] = columnNames(period, before, english);
  const rows = { role, english, timeZone: period.timezone, withStore: Boolean(sites), sticky: false };
  const refunds = reportRows(report, { refundsOnly: true });
  const place = site ? storeDisplayName(site, english) : sites ? t('كل المتاجر', 'All stores') : null;
  return createPortal(
    <article className={s.paper} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'} data-testid="sales-paper">
      <header className={s.head}>
        <PrintLogo className={s.logo} aria-hidden="true" />
        <div>
          <p>{STORE_NAME}{place ? <> · <bdi>{place}</bdi></> : null}</p>
          <h1>{t('تقرير المبيعات', 'Sales report')}</h1>
        </div>
        <dl>
          <div><dt>{t('الفترة', 'Period')}</dt><dd>{rangeText(period.from, period.to, english)}</dd></div>
          <div><dt>{t('طُبع', 'Printed')}</dt><dd>{dateTimeText(new Date(), english)}</dd></div>
        </dl>
      </header>

      <section className={s.result}>
        <h2>{t('صافي المبيعات', 'Net sales')}</h2>
        <p className={s.net}><Money>{moneyOf(overview.net_amount)}</Money> <Change change={overview.change} english={english} empty={null} /></p>
        <p>{isolateMoney(resultOf(overview, english).text)}</p>
      </section>

      <div className={s.top}>
        <table className={s.lines}>
          <thead><tr><td /><th scope="col">{nowColumn}</th>{then ? <th scope="col">{thenColumn}</th> : null}</tr></thead>
          <tbody>
            {overviewLines({ report, role, english }).flatMap((line) => [
              <tr key={line.key}><th scope="row">{line.name}{line.note ? <small>{line.note}</small> : null}</th><td><Money>{line.now}</Money></td>{then ? <td>{line.then ? <Money>{line.then}</Money> : null}</td> : null}</tr>,
              ...(line.parts ?? []).map((part) => <tr key={part.key} data-part=""><th scope="row">{part.label}</th><td>{part.value}</td>{then ? <td /> : null}</tr>),
            ])}
          </tbody>
        </table>
        {points.length ? (
          <figure>
            <TrendKeys now={now} before={then} refunds={points.some((point) => Number(point.refunds_amount))} english={english} />
            <TrendChart points={points} step={step} to={period.to} english={english} fixed={{ width: 400, height: 210 }} />
          </figure>
        ) : null}
      </div>

      {sites ? (
        <section>
          <h2>{t('المتاجر', 'Stores')}</h2>
          <table className={table.table}>
            <thead>
              <tr>
                <th scope="col">{t('المتجر', 'Store')}</th>
                <th scope="col" className={table.end}>{t('المبيعات', 'Sales')}</th>
                <th scope="col" className={table.end}>{t('قيمة البيع', 'Sale value')}</th>
                <th scope="col" className={table.end}>{t('المردود', 'Refunded')}</th>
                <th scope="col" className={table.end}>{t('الصافي', 'Net')}</th>
                <th scope="col" className={table.end}>{t('الحصة', 'Share')}</th>
                {then ? <th scope="col" className={table.end}>{thenColumn}</th> : null}
                {then ? <th scope="col">{t('الفرق', 'Difference')}</th> : null}
              </tr>
            </thead>
            <tbody>
              {sites.map((row) => (
                <tr key={row.store.id}>
                  <th scope="row"><bdi>{storeDisplayName(row.store, english)}</bdi></th>
                  <td className={table.end}>{row.sales_count.toLocaleString('en-US')}</td>
                  <td className={table.end}><Money>{moneyOf(row.sales_amount)}</Money></td>
                  <td className={table.end}><Money>{Number(row.refunds_amount) ? outMoneyOf(row.refunds_amount) : '—'}</Money></td>
                  <td className={table.end}><Money>{moneyOf(row.net_amount)}</Money></td>
                  <td className={table.end}>{row.share_percent === null ? '—' : `${row.share_percent}%`}</td>
                  {then ? <td className={table.end}><Money>{moneyOf(row.before_net_amount)}</Money></td> : null}
                  {then ? <td><Change change={row.change} english={english} /></td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {report.top_products?.length ? <div className={s.products}><TopProducts products={report.top_products} english={english} all /></div> : null}

      {step === 'hour' ? (
        <section><h2>{t('المبيعات والمبالغ المردودة', 'Sales and refunds')}</h2><SaleRows {...rows} rows={reportRows(report)} label={t('المبيعات', 'Sales')} /></section>
      ) : (
        <>
          <section><h2>{step === 'week' ? t('أسابيع الفترة', 'The weeks of the period') : t('أيام الفترة', 'The days of the period')}</h2><DaysTable overview={overview} period={period} english={english} sticky={false} /></section>
          {refunds.length ? <section><h2>{t('المبالغ المردودة', 'Refunds')}</h2><SaleRows {...rows} rows={refunds} withDate label={t('المبالغ المردودة', 'Refunds')} /></section> : null}
        </>
      )}
    </article>,
    document.body,
  );
}
