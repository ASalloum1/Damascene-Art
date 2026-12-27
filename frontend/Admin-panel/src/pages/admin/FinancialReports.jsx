import { useEffect, useState } from 'react';
import Tabs from '../../components/ui/Tabs.jsx';
import { tr } from '../../../../shared/reports/reportFormat.js';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { expenseDescription } from '../../../../shared/expenseDescription.mjs';
import LoadFailure from '../../../../shared/LoadFailure.jsx';
import { pressedRow } from '../../../../shared/pressedRow.mjs';
import { dateTimeText, fullDateText } from '../../../../shared/staffDateTime.mjs';
import {
  describeApiError,
  fetchFinancialReport,
  fetchStores,
  fetchTreasury,
  fetchTreasuryCount,
  fetchTreasuryCounts,
} from '../../api/adminApi.js';
import { treasuryDirectionLabel, treasuryMovementLabel, treasurySourceLabel } from '../../../../shared/treasuryMovementLabels.mjs';
import { formatTreasuryTimestamp } from '../../../../shared/reports/siteTimestamp.js';
import { formatCurrency } from '../../utils/formatters.js';
import '../../../../shared/staffSurface.css';
import figures from '../../../../shared/ui/figures.module.css';
import look from '../../../../shared/ui/controls.module.css';
import DateField from '../../../../shared/ui/DateField.jsx';
import { siteToday } from '../../../../shared/ui/dayText.mjs';
import { TabActions } from '../../../../shared/ui/PageTabs.jsx';
import SelectField from '../../../../shared/ui/SelectField.jsx';
import table from '../../../../shared/ui/table.module.css';
import styles from './FinancialReports.module.css';

const TABS = [
  { id: 'sales', label: ['المبيعات', 'Sales'] },
  { id: 'returns', label: ['الإرجاعات', 'Returns'] },
  { id: 'treasury', label: ['الخزائن', 'Treasuries'] },
];
const VALID_TABS = new Set(TABS.map(({ id }) => id));

// Money and counts line up by their last digit (shared/ui/table.module.css).
const numberColumns = (columns) => columns.map(({ key }, index) => (/(amount|balance|quantity)$/.test(key) ? index + 1 : null)).filter(Boolean).join(' ') || undefined;

function MoneyTable({ label, rows, columns, emptyText, onOpen }) {
  const t = tr(useAuthPreferences().preferences.language === 'en');
  return (
    <div className={styles.tableWrap} role="region" aria-label={label} tabIndex={0}>
      <table className={`${styles.table} ${onOpen ? table.opens : ''}`} data-num={numberColumns(columns)}>
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>{rows?.length ? rows.map((row) => (
            <tr key={`${row.kind ?? row.channel ?? row.type ?? 'row'}-${row.id ?? row.reference ?? row.counted_at ?? row.sold_at ?? row.posted_at}`}
              onClick={onOpen ? (event) => { if (pressedRow(event)) onOpen(row); } : undefined}>
            {columns.map((column) => <td key={column.key}>{column.render ? column.render(row[column.key], row) : (row[column.key] ?? '—')}</td>)}
          </tr>
        )) : <tr><td colSpan={columns.length} className={styles.emptyCell}>{emptyText ?? t('لا توجد بيانات ضمن الفترة المحددة.', 'No records in the selected period.')}</td></tr>}</tbody>
      </table>
    </div>
  );
}

function ReportFilters({ from, to, setFrom, setTo, stores, storeId, setStoreId, english }) {
  const t = tr(english);
  return (
    <>
      <label>{t('من تاريخ', 'From')}<input className={look.field} aria-label={t('من تاريخ', 'From')} type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label>{t('إلى تاريخ', 'To')}<input className={look.field} aria-label={t('إلى تاريخ', 'To')} type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      <label>{t('المتجر', 'Store')}<select className={look.field} aria-label={t('المتجر', 'Store')} value={storeId} onChange={(event) => setStoreId(event.target.value)}>
        <option value="">{t('كل المتاجر', 'All stores')}</option>
        {stores.map((store) => <option key={store.id} value={store.id}>{storeDisplayName(store, english)}</option>)}
      </select></label>
    </>
  );
}

// A value that can be negative keeps its minus before the $ in the Arabic layout (ADR 0037, 0039).
const signedMoney = (value) => <bdi dir="ltr">{formatCurrency(value)}</bdi>;

function TreasurySite({ site, language }) {
  const english = language === 'en';
  const t = tr(english);
  const name = storeDisplayName(site.store ?? {}, english);
  return (
    <section className={styles.site} aria-label={t(`خزينة ${name}`, `${name} treasury`)}>
      <div className={styles.siteHeading}><div><h3><bdi>{name}</bdi></h3><p><bdi dir="ltr">{fullDateText(site.date)}</bdi> · {t('حتى', 'as of')} {formatTreasuryTimestamp(site.as_of, site.timezone, { timeOnly: true, english })}</p></div><strong><bdi dir="ltr">{formatCurrency(site.calculated_balance)}</bdi></strong></div>
      <dl className={styles.balanceLine}>
        <div className={figures.figure}><dt>{t('رصيد بداية اليوم', 'Opening balance')}</dt><dd><bdi dir="ltr">{formatCurrency(site.opening_balance)}</bdi></dd></div>
        <div className={figures.figure}><dt>{t('داخل', 'In')}</dt><dd>{formatCurrency(site.incoming_amount)}</dd></div>
        <div className={figures.figure}><dt>{t('خارج', 'Out')}</dt><dd>{formatCurrency(site.outgoing_amount)}</dd></div>
      </dl>
      <MoneyTable label={t(`حركات خزينة ${name}`, `${name} treasury movements`)} rows={site.movements} columns={[
        { key: 'type', label: t('نوع الحركة', 'Movement'), render: (value) => treasuryMovementLabel(value, language) },
        { key: 'direction', label: t('الاتجاه', 'Direction'), render: (value) => treasuryDirectionLabel(value, language) },
        { key: 'amount', label: t('المبلغ', 'Amount'), render: (value, row) => row.type === 'pos_return_refund'
          ? <bdi dir="ltr">{formatCurrency(row.signed_amount)}</bdi> : formatCurrency(value) },
        { key: 'source_type', label: t('المصدر', 'Source'), render: (value) => treasurySourceLabel(value, language) },
        { key: 'posted_at', label: t('الوقت', 'Recorded at'), render: (value) => formatTreasuryTimestamp(value, site.timezone, { english }) },
        { key: 'recorded_by', label: t('سجّله', 'Recorded by'), render: (value) => <bdi>{value ?? '—'}</bdi> },
      ]} />
    </section>
  );
}

export default function FinancialReportsPage({ navigationOptions, onFilterChange, embedded = false }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = tr(english);
  const navTab = navigationOptions?.tab;
  const navSection = navigationOptions?.section;
  const navDate = navigationOptions?.filters?.date || '';
  const navFrom = navigationOptions?.filters?.from || '';
  const navTo = navigationOptions?.filters?.to || '';
  const navStoreId = navigationOptions?.filters?.storeId ? String(navigationOptions.filters.storeId) : '';
  const navCountId = navigationOptions?.filters?.countId ? String(navigationOptions.filters.countId) : '';

  const [stores, setStores] = useState([]);
  const [report, setReport] = useState(null);
  const [treasury, setTreasury] = useState(null);
  const [counts, setCounts] = useState([]);
  const [countDetail, setCountDetail] = useState(null);
  const [resolvedCountId, setResolvedCountId] = useState('');
  const [loadState, setLoadState] = useState({ key: '', status: 'loading' });
  const [revision, setRevision] = useState(0);

  const activeTab = VALID_TABS.has(navSection)
    ? navSection
    : (VALID_TABS.has(navTab) ? navTab : 'sales');
  const countId = navCountId;
  const activeCountDetail = countId && countDetail && String(countDetail.id) === countId ? countDetail : null;
  const from = navFrom || navDate || navTo;
  const to = navTo || navDate || navFrom;
  const treasuryDate = navDate || activeCountDetail?.business_date;
  const storeId = navStoreId || (activeCountDetail ? String(activeCountDetail.store.id) : '');
  const isWaitingForCount = Boolean(countId) && resolvedCountId !== countId;
  const siteFilter = storeId ? Number(storeId) : undefined;
  const requestKey = activeTab === 'treasury'
    ? `treasury:${treasuryDate}:${storeId || 'all'}:${revision}`
    : `report:${activeTab}:${from}:${to}:${storeId || 'all'}:${revision}`;
  const isLoading = isWaitingForCount || loadState.key !== requestKey || loadState.status === 'loading';
  const failure = loadState.key === requestKey && loadState.status === 'error' ? loadState.error : null;

  useEffect(() => {
    const controller = new AbortController();
    fetchStores({ signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setStores((result.stores || []).filter((store) => store.status === 'active' && store.kind !== 'warehouse'));
    }).catch((failure) => {
      if (!controller.signal.aborted) console.error('AdminFinancialReportsPage: failed to load sites', { status: failure?.status, message: failure?.message });
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (isWaitingForCount) return undefined;
    const controller = new AbortController();
    async function loadTreasury() {
      const statement = fetchTreasury({ date: treasuryDate, store_id: siteFilter, signal: controller.signal });
      // With no explicit date, the statement resolves which day's counts to request.
      const date = treasuryDate || (await statement).date;
      if (controller.signal.aborted) return;
      const [treasuryResult, countResult] = await Promise.all([
        statement,
        fetchTreasuryCounts({ from: date, to: date, store_id: siteFilter, signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      setTreasury(treasuryResult);
      setCounts(countResult.counts || []);
    }
    const load = activeTab === 'treasury'
      ? loadTreasury()
      : fetchFinancialReport({ from, to, store_id: siteFilter, signal: controller.signal }).then((result) => {
        if (!controller.signal.aborted) setReport(result);
      });
    load.then(() => {
      if (!controller.signal.aborted) setLoadState({ key: requestKey, status: 'ready' });
    }).catch((error) => {
      if (controller.signal.aborted) return;
      console.error('AdminFinancialReportsPage: failed to load financial data', { status: error?.status, message: error?.message });
      setLoadState({ key: requestKey, status: 'error', error });
    });
    return () => controller.abort();
  }, [activeTab, from, to, treasuryDate, storeId, requestKey, siteFilter, isWaitingForCount]);

  useEffect(() => {
    if (!countId) return undefined;
    const controller = new AbortController();
    fetchTreasuryCount(countId, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setCountDetail(result.count);
      setResolvedCountId(countId);
    }).catch((failure) => {
      if (!controller.signal.aborted) {
        console.error('AdminFinancialReportsPage: failed to load count detail', { countId, status: failure?.status, message: failure?.message });
        setCountDetail(null);
        setResolvedCountId(countId);
      }
    });
    return () => controller.abort();
  }, [countId]);

  function handleTabChange(nextTab) {
    if (nextTab === 'treasury') {
      onFilterChange?.({ tab: 'treasury', section: undefined });
      return;
    }
    if (nextTab === 'sales') {
      onFilterChange?.({ tab: 'sales', section: undefined, countId: undefined });
      return;
    }
    onFilterChange?.({ tab: 'sales', section: nextTab, countId: undefined });
  }

  function handleFromChange(nextFrom) {
    onFilterChange?.({ from: nextFrom || undefined, to: to || report?.period?.to, date: undefined });
  }

  function handleToChange(nextTo) {
    onFilterChange?.({ from: from || report?.period?.from, to: nextTo || undefined, date: undefined });
  }

  function handleTreasuryDateChange(nextDate) {
    onFilterChange?.({ tab: 'treasury', section: undefined, date: nextDate || undefined, countId: undefined });
  }

  function handleStoreIdChange(nextStoreId) {
    if (activeTab === 'treasury') {
      onFilterChange?.({ storeId: nextStoreId || undefined, countId: undefined });
      return;
    }
    onFilterChange?.({ storeId: nextStoreId || undefined });
  }

  function handleSelectCount(nextCountId) {
    onFilterChange?.({ tab: 'treasury', section: undefined, countId: String(nextCountId) });
  }

  const rows = report?.sales || [];
  // The central warehouse holds goods and no cash.
  const treasurySites = (treasury?.sites || (treasury?.store ? [treasury] : [])).filter((site) => site.store?.kind !== 'warehouse');
  const treasuryTimezone = treasury?.timezone ?? treasurySites[0]?.timezone;

  return (
    <div className={`${styles.page} staff-surface`}>
      {embedded && activeTab === 'treasury' ? null : (
        <div className={styles.filters}>
          {!embedded ? <Tabs tabs={TABS.map(({ id, label }) => ({ id, label: t(...label) }))} activeTab={activeTab} onChange={handleTabChange} small label={t('أقسام التقرير', 'Report sections')} /> : activeTab === 'sales' || activeTab === 'returns' ? <label>{english ? 'Record type' : 'نوع السجل'}<select className={look.field} aria-label={english ? 'Record type' : 'نوع السجل'} value={activeTab} onChange={(event) => handleTabChange(event.target.value)}>
            <option value="sales">{english ? 'Sales' : 'المبيعات'}</option><option value="returns">{english ? 'Returns' : 'الإرجاعات'}</option>
          </select></label> : null}
          {activeTab !== 'treasury' ? <ReportFilters from={from || report?.period?.from || ''} to={to || report?.period?.to || ''} setFrom={handleFromChange} setTo={handleToChange} stores={stores} storeId={storeId} setStoreId={handleStoreIdChange} english={english} /> : null}
        </div>
      )}
      {activeTab === 'treasury' ? (
        <TabActions>
          <DateField name="date" label={t('تاريخ كشف الخزينة', 'Treasury statement date')} value={treasuryDate || treasury?.date || ''} max={siteToday()} onChange={handleTreasuryDateChange} />
          <div className={styles.place}>
            <SelectField ariaLabel={t('المتجر', 'Store')} value={storeId} placeholder={t('كل المتاجر', 'All stores')} onChange={(event) => handleStoreIdChange(event.target.value)}
              options={stores.map((store) => ({ value: String(store.id), label: `\u2068${storeDisplayName(store, english)}\u2069` }))} />
          </div>
        </TabActions>
      ) : null}
      {isLoading ? <p className={styles.loading} role="status">{t('جارٍ تحميل التقرير…', 'Loading report…')}</p> : null}
      {failure ? <LoadFailure title={t('تعذّر تحميل التقرير', 'The report could not be loaded')} cause={describeApiError(failure, undefined, preferences.language)} onRetry={() => setRevision((value) => value + 1)} /> : null}

      {activeTab === 'sales' && report && !failure ? <section className={styles.section}>
        <h2>{t('ملخص المبيعات حسب القناة', 'Sales by channel')}</h2>
        <div className={styles.tableWrap}><table className={styles.table} data-num="2 3 4">
          <thead><tr><th scope="col">{t('القناة', 'Channel')}</th><th scope="col">{t('المبيعات', 'Sales')}</th><th scope="col">{t('المبالغ المردودة', 'Refunds')}</th><th scope="col">{t('الصافي', 'Net')}</th></tr></thead>
          <tbody>{[
            [t('المتجر الإلكتروني', 'Online store'), report.sales_by_channel.online],
            [t('البيع الحضوري', 'In-store sales'), report.sales_by_channel.in_store],
          ].map(([label, totals]) => <tr key={label}><th scope="row">{label}</th><td>{totals.sales_amount === null ? '—' : formatCurrency(totals.sales_amount)}</td><td>{formatCurrency(totals.refunds_amount)}</td><td><strong>{totals.net_amount === null ? '—' : <bdi dir="ltr">{formatCurrency(totals.net_amount)}</bdi>}</strong></td></tr>)}</tbody>
        </table></div>
        <h2>{t('المبيعات المسجّلة بعد المفاصلة', 'Recorded sales at the agreed price')}</h2>
        <MoneyTable label={t('تفاصيل المبيعات', 'Sales details')} rows={rows} columns={[
          { key: 'channel', label: t('القناة', 'Channel'), render: (value) => value === 'online' ? t('أونلاين', 'Online') : t('حضوري', 'In store') },
          { key: 'reference', label: t('المرجع', 'Reference'), render: (value) => <bdi dir="ltr">{value ?? '—'}</bdi> },
          { key: 'store', label: t('المتجر', 'Store'), render: (value) => <bdi>{value ? storeDisplayName(value, english) : '—'}</bdi> },
          { key: 'amount', label: t('قيمة البيع', 'Sale amount'), render: formatCurrency },
          { key: 'sold_at', label: t('تاريخ البيع', 'Sold on'), render: (value) => dateTimeText(value, english) },
        ]} />
        <h2>{t('المصاريف ودفعات التجار', 'Expenses and vendor payments')}</h2>
        <p className={styles.inlineTotals}>{t('مصاريف:', 'Expenses:')} <bdi dir="ltr">{formatCurrency(report.expenses.expense_total)}</bdi> · {t('دفعات التجار:', 'Vendor payments:')} <bdi dir="ltr">{formatCurrency(report.expenses.vendor_payment_total)}</bdi></p>
        <MoneyTable label={t('المصاريف ودفعات التجار', 'Expenses and vendor payments')} rows={report.expenses.items} columns={[
          { key: 'kind', label: t('النوع', 'Type'), render: (value) => value === 'expense' ? t('مصروف', 'Expense') : t('دفعة تاجر', 'Vendor payment') },
          { key: 'store', label: t('المتجر', 'Store'), render: (value) => <bdi>{value ? storeDisplayName(value, english) : '—'}</bdi> },
          { key: 'description', label: t('التفاصيل', 'Details'), render: (_, item) => <bdi>{expenseDescription(item, english) ?? '—'}</bdi> },
          { key: 'amount', label: t('المبلغ', 'Amount'), render: formatCurrency },
          { key: 'paid_at', label: t('تاريخ الدفع', 'Paid on'), render: (value) => dateTimeText(value, english) },
        ]} />
      </section> : null}

      {activeTab === 'returns' && report && !failure ? <section className={styles.section}>
        <h2>{t('المبالغ المردودة في تاريخ دفعها', 'Refunds by payment date')}</h2>
        <MoneyTable label={t('تفاصيل المبالغ المردودة', 'Refund details')} rows={report.returns} columns={[
          { key: 'reference', label: t('المرجع', 'Reference'), render: (value, row) => <bdi dir="ltr">{value ?? row.order_number ?? '—'}</bdi> },
          { key: 'store', label: t('موقع ردّ المبلغ', 'Refunded at'), render: (value) => <bdi>{value ? storeDisplayName(value, english) : '—'}</bdi> },
          { key: 'amount', label: t('المبلغ المردود', 'Refund amount'), render: formatCurrency },
          { key: 'refunded_at', label: t('تاريخ ردّ المبلغ', 'Refunded on'), render: (value) => dateTimeText(value, english) },
          { key: 'recorded_by', label: t('سجّله', 'Recorded by'), render: (value) => <bdi>{value ?? '—'}</bdi> },
        ]} />
      </section> : null}

      {/* Nothing is drawn before the statement arrives: empty tables would push the page down when it does. */}
      {activeTab === 'treasury' && treasury && !failure ? <section className={styles.section}>
        <h2>{t('كشف الخزائن اليومي', 'Daily treasury statement')}</h2><p className={styles.caption}>{t('رصيد اليوم الجاري حتى لحظة العرض. التاريخ السابق يعرض حركة اليوم كاملة.', 'Today’s balance is up to now. An earlier date shows the whole day.')}</p>
        {treasurySites.length ? treasurySites.map((site) => <TreasurySite key={site.store?.id} site={site} language={preferences.language} />) : <p className={styles.emptyText}>{t('لا توجد متاجر نشطة لعرضها.', 'There are no active stores to show.')}</p>}
        <h2>{t('سجل العدّ الفعلي', 'Cash count log')}</h2>
        {activeCountDetail ? <article className={styles.countDetail} aria-live="polite">
          <div><h3>{t('تفاصيل العدّ رقم', 'Details of count')} {activeCountDetail.id}</h3><p><bdi>{storeDisplayName(activeCountDetail.store, english)}</bdi> · {formatTreasuryTimestamp(activeCountDetail.counted_at, treasuryTimezone, { english })} · <bdi>{activeCountDetail.counted_by}</bdi></p></div>
          <dl><div><dt>{t('النقد الفعلي', 'Actual cash')}</dt><dd>{formatCurrency(activeCountDetail.actual_amount)}</dd></div><div><dt>{t('الرصيد المحسوب', 'Calculated balance')}</dt><dd><bdi dir="ltr">{formatCurrency(activeCountDetail.calculated_amount)}</bdi></dd></div><div><dt>{t('الفرق', 'Difference')}</dt><dd><bdi dir="ltr">{formatCurrency(activeCountDetail.variance_amount)}</bdi></dd></div></dl>
        </article> : null}
        <MoneyTable label={t('سجل العدّ الفعلي', 'Cash count log')} rows={counts} onOpen={(row) => handleSelectCount(row.id)} columns={[
          { key: 'id', label: t('رقم العدّ', 'Count'), render: (value, row) => <button className={styles.detailLink} type="button" onClick={() => handleSelectCount(row.id)}>{t('عرض', 'View')} #{value}</button> },
          { key: 'store', label: t('المتجر', 'Store'), render: (value) => <bdi>{storeDisplayName(value ?? {}, english)}</bdi> },
          { key: 'counted_at', label: t('وقت العدّ', 'Counted at'), render: (value) => formatTreasuryTimestamp(value, treasuryTimezone, { english }) },
          { key: 'actual_amount', label: t('النقد الفعلي', 'Actual cash'), render: formatCurrency },
          { key: 'calculated_amount', label: t('الرصيد المحسوب', 'Calculated balance'), render: signedMoney },
          { key: 'variance_amount', label: t('الفرق', 'Difference'), render: signedMoney },
          { key: 'counted_by', label: t('الفاعل', 'Counted by'), render: (value) => <bdi>{value ?? '—'}</bdi> },
        ]} emptyText={t('لم يُسجّل عدّ فعلي للفترة المحددة.', 'No cash count was recorded in the selected period.')} />
      </section> : null}
    </div>
  );
}
