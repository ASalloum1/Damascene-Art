// How the sales of a period did against the ones before it (#404): the result first, then where it came from, then the
// days and every sale behind them. The server works out all amounts and changes (SalesOverviewService).
import { useCallback, useState } from 'react';
import { Printer, ReceiptText } from 'lucide-react';
import { storeDisplayName } from '../storeDisplayName.mjs';
import Button from '../ui/Button.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import { TabActions } from '../ui/PageTabs.jsx';
import SelectField from '../ui/SelectField.jsx';
import DaySheet from './DaySheet.jsx';
import DaysTable from './DaysTable.jsx';
import { periodLabel, reportRows } from './overviewModel.mjs';
import PeriodBar from './PeriodBar.jsx';
import RefundsSheet from './RefundsSheet.jsx';
import { tr } from './reportFormat.js';
import { ErrorBlock, LoadingBlock } from './ReportParts.jsx';
import SaleRows from './SaleRows.jsx';
import SalesOverview from './SalesOverview.jsx';
import SalesPaper from './SalesPaper.jsx';
import SitesCompared from './SitesCompared.jsx';
import TopProducts from './TopProducts.jsx';
import { usePrintedPaper } from './usePrintedPaper.js';
import { useReportLoad } from './useReportLoad.js';
import { useSalesScope } from './useSalesScope.js';
import s from './SalesReport.module.css';

/**
 * @param {'admin'|'online'|'branch'} role
 * @param {string} [open] — what stands beside the page: the first day of a point, or `refunds`
 * @param {string} [section] — `returns` in an older link means the refunds
 * @param {function} onNavigate — (page, options); a sale opens its order or its day in the log
 */
export default function SalesReport({ role, english, api, filters, open, section, onFilterChange, onNavigate }) {
  const t = tr(english);
  const { from, to, storeId, stores, setPeriod, setStore, revision, refresh } = useSalesScope({ role, api, filters, onFilterChange });
  const [today, setToday] = useState();
  const fetchReport = useCallback(async (signal) => {
    const report = await api.report({ from, to, storeId, signal });
    if (!signal.aborted) setToday(report.period.today);
    return { report, storeId };
  }, [api, from, to, storeId]);
  const load = useReportLoad(fetchReport, `${role}:${from}:${to}:${storeId}:${revision}`, 'SalesReport');
  const [printing, print] = usePrintedPaper();

  // The old figures stay in their place, dimmed, until the new ones come: they name their own days.
  const shown = load.status === 'error' ? null : load.data ?? load.last;
  const report = shown?.report;
  const overview = report?.overview;
  const period = report?.period;
  const empty = report && !report.sales.length && !report.returns.length;
  const oneDay = overview?.step === 'hour';
  const site = shown?.storeId ? stores.data?.find((store) => String(store.id) === shown.storeId) : null;
  const allSites = role === 'admin' && !shown?.storeId;

  const beside = section === 'returns' ? 'refunds' : open;
  const show = (what) => onFilterChange({ open: what, section: undefined });
  const point = beside && beside !== 'refunds' ? overview?.points.find((item) => item.key === beside) : null;
  const openSale = (row) => (row.channel === 'online'
    ? onNavigate(role === 'admin' ? 'orders' : 'online-orders', { tab: role === 'admin' ? 'all-orders' : 'orders', open: row.recordId })
    : onNavigate('daily-log', { date: row.business_date, section: 'sales', ...(role === 'admin' ? { store_id: row.store?.id } : {}) }));
  const rows = { role, english, timeZone: period?.timezone, withStore: allSites, onOpen: openSale };

  return (
    <section className={s.page} aria-labelledby="report-sales-title" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
      <h2 id="report-sales-title" className="visually-hidden">{t('لوحة المبيعات', 'Sales overview')}</h2>
      <TabActions>
        <div className={s.bar} role="search" aria-label={t('ما يعرضه التقرير', 'What the report shows')}>
          <PeriodBar from={from ?? load.data?.report.period.from ?? ''} to={to ?? load.data?.report.period.to ?? ''} today={today} onChange={setPeriod} english={english} />
          {role === 'admin' && stores.data ? (
            <div className={s.site} data-used={storeId ? '' : undefined}>
              <SelectField ariaLabel={t('المتجر', 'Store')} value={storeId} placeholder={t('كل المتاجر', 'All stores')} onChange={(event) => setStore(event.target.value)}
                options={stores.data.map((store) => ({ value: String(store.id), label: `\u2068${storeDisplayName(store, english)}\u2069` }))} />
            </div>
          ) : null}
        </div>
        <Button variant="outline" icon={Printer} disabled={!load.data || empty} onClick={print}>{t('طباعة', 'Print')}</Button>
      </TabActions>
      {stores.status === 'error' ? <ErrorBlock compact error={stores.error} english={english} onRetry={refresh} /> : null}
      {load.status === 'error' ? <ErrorBlock error={load.error} english={english} onRetry={refresh} /> : null}
      {load.status === 'loading' && !report ? <LoadingBlock english={english} /> : null}
      {load.status === 'loading' && report ? <p role="status" className="visually-hidden">{t('جارٍ تحميل التقرير…', 'Loading the report…')}</p> : null}
      {report ? (
        <div className={s.body} aria-busy={load.status === 'loading'}>
          <SalesOverview report={report} role={role} english={english} empty={empty} onOpenDay={oneDay ? undefined : (item) => show(item.key)} onOpenRefunds={() => show('refunds')} onNavigate={onNavigate} />
          {empty ? (
            <EmptyState icon={ReceiptText} title={t('لا مبيعات ولا مبالغ مردودة في هذه الفترة', 'No sales or refunds in this period')}
              description={t('اختر فترة أطول من أزرار الفترة.', 'Pick a longer period with the period buttons.')} />
          ) : (
            <>
              {overview.sites ? (
                <div className={s.where}>
                  <SitesCompared overview={overview} to={period.to} english={english} onOpen={(store) => setStore(String(store.id), { step: true })} />
                  <TopProducts products={report.top_products} english={english} />
                </div>
              ) : report.top_products ? <TopProducts products={report.top_products} english={english} /> : null}
              {oneDay
                ? <SaleRows {...rows} rows={reportRows(report)} label={t('مبيعات اليوم', 'The day’s sales')} />
                : <DaysTable overview={overview} period={period} english={english} openKey={point?.key} onOpen={(item) => show(item.key)} />}
            </>
          )}
        </div>
      ) : null}
      {report && beside === 'refunds' ? (
        <RefundsSheet report={report} label={periodLabel(period, overview.before, english)} rows={reportRows(report, { refundsOnly: true })} {...rows} onClose={() => show(undefined)} />
      ) : null}
      {point ? <DaySheet report={report} point={point} {...rows} onSelect={(item) => show(item.key)} onClose={() => show(undefined)} /> : null}
      {printing && report ? <SalesPaper report={report} site={site} role={role} english={english} /> : null}
    </section>
  );
}
