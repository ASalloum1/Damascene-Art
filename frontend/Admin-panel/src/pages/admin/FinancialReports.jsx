import { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, WalletCards } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import Tabs from '../../components/ui/Tabs.jsx';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import {
  fetchFinancialReport,
  fetchStores,
  fetchTreasury,
  fetchTreasuryCount,
  fetchTreasuryCounts,
} from '../../api/adminApi.js';
import { treasuryDirectionLabel, treasuryMovementLabel, treasurySourceLabel } from '../../../../shared/treasuryMovementLabels.mjs';
import { formatCurrency, formatDate, formatTime } from '../../utils/formatters.js';
import styles from './FinancialReports.module.css';

const TABS = [
  { id: 'sales', label: 'المبيعات' },
  { id: 'returns', label: 'الإرجاعات' },
  { id: 'treasury', label: 'الخزائن' },
  { id: 'settlements', label: 'التسويات والمستحقات' },
];
const VALID_TABS = new Set(TABS.map(({ id }) => id));

function todayLocal() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function MoneyTable({ label, rows, columns, emptyText = 'لا توجد بيانات ضمن الفترة المحددة.' }) {
  return (
    <div className={styles.tableWrap} role="region" aria-label={label} tabIndex={0}>
      <table className={styles.table}>
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>{rows?.length ? rows.map((row) => (
            <tr key={`${row.kind ?? row.channel ?? row.type ?? 'row'}-${row.id ?? row.reference ?? row.counted_at ?? row.sold_at ?? row.posted_at}`}>
            {columns.map((column) => <td key={column.key}>{column.render ? column.render(row[column.key], row) : (row[column.key] ?? '—')}</td>)}
          </tr>
        )) : <tr><td colSpan={columns.length} className={styles.emptyCell}>{emptyText}</td></tr>}</tbody>
      </table>
    </div>
  );
}

function ReportFilters({ from, to, setFrom, setTo, stores, storeId, setStoreId }) {
  return (
    <div className={styles.filters}>
      <label>من تاريخ<input aria-label="من تاريخ" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label>إلى تاريخ<input aria-label="إلى تاريخ" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      <label>الموقع<select aria-label="الموقع" value={storeId} onChange={(event) => setStoreId(event.target.value)}>
        <option value="">كل المواقع</option>
        {stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
      </select></label>
    </div>
  );
}

function TreasurySite({ site }) {
  return (
    <section className={styles.site} aria-label={`خزينة ${site.store?.name}`}>
      <div className={styles.siteHeading}><div><h3><bdi>{site.store?.name}</bdi></h3><p>{site.date} · حتى {formatTime(site.as_of)}</p></div><strong>{formatCurrency(site.calculated_balance)}</strong></div>
      <dl className={styles.balanceLine}>
        <div><dt>رصيد بداية اليوم</dt><dd>{formatCurrency(site.opening_balance)}</dd></div>
        <div><dt>داخل</dt><dd>{formatCurrency(site.incoming_amount)}</dd></div>
        <div><dt>خارج</dt><dd>{formatCurrency(site.outgoing_amount)}</dd></div>
      </dl>
      {/* Movement and source names in Arabic, never the API's keys (#243). */}
      <MoneyTable label={`حركات خزينة ${site.store?.name}`} rows={site.movements} columns={[
        { key: 'type', label: 'نوع الحركة', render: (value) => treasuryMovementLabel(value, 'ar') },
        { key: 'direction', label: 'الاتجاه', render: (value) => treasuryDirectionLabel(value, 'ar') },
        { key: 'amount', label: 'المبلغ', render: formatCurrency },
        { key: 'source_type', label: 'المصدر', render: (value) => treasurySourceLabel(value, 'ar') },
        { key: 'posted_at', label: 'الوقت', render: (value) => `${formatDate(value)} · ${formatTime(value)}` },
        { key: 'recorded_by', label: 'سجّله', render: (value) => <bdi>{value ?? '—'}</bdi> },
      ]} />
    </section>
  );
}

export default function FinancialReportsPage({ navigationOptions, onFilterChange, embedded = false }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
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
  const [loadState, setLoadState] = useState({ key: '', status: 'loading', error: '' });
  const [revision, setRevision] = useState(0);

  const activeTab = VALID_TABS.has(navSection)
    ? navSection
    : (VALID_TABS.has(navTab) ? navTab : 'sales');
  const countId = navCountId;
  const activeCountDetail = countId && countDetail && String(countDetail.id) === countId ? countDetail : null;
  const defaultDay = todayLocal();
  const from = navFrom || navDate || defaultDay;
  const to = navTo || navDate || defaultDay;
  const treasuryDate = navDate || (activeCountDetail ? activeCountDetail.counted_at.slice(0, 10) : defaultDay);
  const storeId = navStoreId || (activeCountDetail ? String(activeCountDetail.store.id) : '');
  const isWaitingForCount = Boolean(countId) && resolvedCountId !== countId;
  const siteFilter = storeId ? Number(storeId) : undefined;
  const requestKey = activeTab === 'treasury'
    ? `treasury:${treasuryDate}:${storeId || 'all'}:${revision}`
    : `report:${activeTab}:${from}:${to}:${storeId || 'all'}:${revision}`;
  const isLoading = isWaitingForCount || loadState.key !== requestKey || loadState.status === 'loading';
  const error = loadState.key === requestKey && loadState.status === 'error' ? loadState.error : '';

  useEffect(() => {
    const controller = new AbortController();
    fetchStores({ signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setStores((result.stores || []).filter((store) => store.status === 'active'));
    }).catch((failure) => {
      if (!controller.signal.aborted) console.error('AdminFinancialReportsPage: failed to load sites', { status: failure?.status, message: failure?.message });
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (isWaitingForCount) return undefined;
    const controller = new AbortController();
    const load = activeTab === 'treasury'
      ? Promise.all([
        fetchTreasury({ date: treasuryDate, store_id: siteFilter, signal: controller.signal }),
        fetchTreasuryCounts({ from: treasuryDate, to: treasuryDate, store_id: siteFilter, signal: controller.signal }),
      ]).then(([treasuryResult, countResult]) => {
        if (controller.signal.aborted) return;
        setTreasury(treasuryResult);
        setCounts(countResult.counts || []);
      })
      : fetchFinancialReport({ from, to, store_id: siteFilter, signal: controller.signal }).then((result) => {
        if (!controller.signal.aborted) setReport(result);
      });
    load.then(() => {
      if (!controller.signal.aborted) setLoadState({ key: requestKey, status: 'ready', error: '' });
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      console.error('AdminFinancialReportsPage: failed to load financial data', { status: failure?.status, message: failure?.message });
      setLoadState({ key: requestKey, status: 'error', error: 'تعذر تحميل التقرير. تحقق من الفلاتر ثم أعد المحاولة.' });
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
    onFilterChange?.({ from: nextFrom || undefined, to: to || undefined, date: undefined });
  }

  function handleToChange(nextTo) {
    onFilterChange?.({ from: from || undefined, to: nextTo || undefined, date: undefined });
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
  const treasurySites = treasury?.sites || (treasury?.store ? [treasury] : []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.headerMark}><WalletCards size={22} aria-hidden="true" /></span>
        <div><h1>تقارير المبيعات والخزينة</h1><p>تفاصيل البيع الفعلي وردّ المبالغ، مع كشوف منفصلة لكل موقع.</p></div>
        <Button variant="outline" icon={RefreshCw} onClick={() => setRevision((value) => value + 1)}>تحديث</Button>
      </header>
      <div className={styles.filtersBar}>
        {!embedded ? <Tabs tabs={TABS} activeTab={activeTab} onChange={handleTabChange} variant="underline" /> : activeTab === 'sales' || activeTab === 'returns' ? <label>{english ? 'Record type' : 'نوع السجل'}<select aria-label={english ? 'Record type' : 'نوع السجل'} value={activeTab} onChange={(event) => handleTabChange(event.target.value)}>
          <option value="sales">{english ? 'Sales' : 'المبيعات'}</option><option value="returns">{english ? 'Returns' : 'الإرجاعات'}</option>
        </select></label> : null}
        {activeTab === 'treasury' ? <label className={styles.treasuryDate}>تاريخ الكشف<input aria-label="تاريخ كشف الخزينة" type="date" value={treasuryDate} onChange={(event) => handleTreasuryDateChange(event.target.value)} /></label> : null}
      </div>
      {activeTab !== 'treasury' ? <ReportFilters from={from} to={to} setFrom={handleFromChange} setTo={handleToChange} stores={stores} storeId={storeId} setStoreId={handleStoreIdChange} /> : (
        <label className={styles.siteFilter}>الموقع<select aria-label="الموقع" value={storeId} onChange={(event) => handleStoreIdChange(event.target.value)}>
          <option value="">كل المواقع</option>{stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
        </select></label>
      )}
      {isLoading ? <p className={styles.loading} role="status">جارٍ تحميل التقرير…</p> : null}
      {error ? <p className={styles.error} role="alert"><AlertTriangle size={18} aria-hidden="true" />{error}<button type="button" onClick={() => setRevision((value) => value + 1)}>إعادة المحاولة</button></p> : null}

      {activeTab === 'sales' && report ? <section className={styles.section}>
        <h2>ملخص المبيعات حسب القناة</h2>
        <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th scope="col">القناة</th><th scope="col">المبيعات</th><th scope="col">المبالغ المردودة</th><th scope="col">الصافي</th></tr></thead>
          <tbody>{[
            ['المتجر الإلكتروني', report.sales_by_channel.online],
            ['البيع الحضوري', report.sales_by_channel.in_store],
          ].map(([label, totals]) => <tr key={label}><th scope="row">{label}</th><td>{totals.sales_amount === null ? '—' : formatCurrency(totals.sales_amount)}</td><td>{formatCurrency(totals.refunds_amount)}</td><td><strong>{totals.net_amount === null ? '—' : formatCurrency(totals.net_amount)}</strong></td></tr>)}</tbody>
        </table></div>
        <h2>المبيعات المسجّلة بعد المفاصلة</h2>
        <MoneyTable label="تفاصيل المبيعات" rows={rows} columns={[
          { key: 'channel', label: 'القناة', render: (value) => value === 'online' ? 'أونلاين' : 'حضوري' },
          { key: 'reference', label: 'المرجع', render: (value) => <bdi dir="ltr">{value ?? '—'}</bdi> },
          { key: 'store', label: 'الموقع', render: (value) => <bdi>{value?.name || '—'}</bdi> },
          { key: 'amount', label: 'قيمة البيع', render: formatCurrency },
          { key: 'sold_at', label: 'تاريخ البيع', render: (value) => `${formatDate(value)} · ${formatTime(value)}` },
        ]} />
        <h2>المصاريف ودفعات التجار</h2>
        <p className={styles.inlineTotals}>مصاريف: {formatCurrency(report.expenses.expense_total)} · دفعات التجار: {formatCurrency(report.expenses.vendor_payment_total)}</p>
        <MoneyTable label="المصاريف ودفعات التجار" rows={report.expenses.items} columns={[
          { key: 'kind', label: 'النوع', render: (value) => value === 'expense' ? 'مصروف' : 'دفعة تاجر' },
          { key: 'store', label: 'الموقع', render: (value) => <bdi>{value?.name || '—'}</bdi> },
          { key: 'description', label: 'التفاصيل', render: (value) => <bdi>{value ?? '—'}</bdi> },
          { key: 'amount', label: 'المبلغ', render: formatCurrency },
          { key: 'paid_at', label: 'تاريخ الدفع', render: (value) => `${formatDate(value)} · ${formatTime(value)}` },
        ]} />
      </section> : null}

      {activeTab === 'returns' && report ? <section className={styles.section}>
        <h2>المبالغ المردودة في تاريخ دفعها</h2>
        <MoneyTable label="تفاصيل المبالغ المردودة" rows={report.returns} columns={[
          { key: 'order_number', label: 'رقم الطلب', render: (value) => <bdi dir="ltr">{value ?? '—'}</bdi> },
          { key: 'store', label: 'موقع ردّ المبلغ', render: (value) => <bdi>{value?.name || '—'}</bdi> },
          { key: 'amount', label: 'المبلغ المردود', render: formatCurrency },
          { key: 'refunded_at', label: 'تاريخ ردّ المبلغ', render: (value) => `${formatDate(value)} · ${formatTime(value)}` },
          { key: 'recorded_by', label: 'سجّله', render: (value) => <bdi>{value ?? '—'}</bdi> },
        ]} />
      </section> : null}

      {activeTab === 'treasury' ? <section className={styles.section}>
        <h2>كشف الخزائن اليومي</h2><p className={styles.caption}>رصيد اليوم الجاري حتى لحظة العرض. التاريخ السابق يعرض حركة اليوم كاملة.</p>
        {treasurySites.length ? treasurySites.map((site) => <TreasurySite key={site.store?.id} site={site} />) : <p className={styles.emptyText}>لا توجد مواقع نشطة لعرضها.</p>}
        <h2>سجل العدّ الفعلي</h2>
        {activeCountDetail ? <article className={styles.countDetail} aria-live="polite">
          <div><h3>تفاصيل العدّ رقم {activeCountDetail.id}</h3><p><bdi>{activeCountDetail.store.name}</bdi> · {formatDate(activeCountDetail.counted_at)} · {formatTime(activeCountDetail.counted_at)} · <bdi>{activeCountDetail.counted_by}</bdi></p></div>
          <dl><div><dt>النقد الفعلي</dt><dd>{formatCurrency(activeCountDetail.actual_amount)}</dd></div><div><dt>الرصيد المحسوب</dt><dd>{formatCurrency(activeCountDetail.calculated_amount)}</dd></div><div><dt>الفرق</dt><dd>{formatCurrency(activeCountDetail.variance_amount)}</dd></div></dl>
        </article> : null}
        <MoneyTable label="سجل العدّ الفعلي" rows={counts} columns={[
          { key: 'id', label: 'رقم العدّ', render: (value, row) => <button className={styles.detailLink} type="button" onClick={() => handleSelectCount(row.id)}>عرض #{value}</button> },
          { key: 'store', label: 'الموقع', render: (value) => <bdi>{value?.name}</bdi> },
          { key: 'counted_at', label: 'وقت العدّ', render: (value) => `${formatDate(value)} · ${formatTime(value)}` },
          { key: 'actual_amount', label: 'النقد الفعلي', render: formatCurrency },
          { key: 'calculated_amount', label: 'الرصيد المحسوب', render: formatCurrency },
          { key: 'variance_amount', label: 'الفرق', render: formatCurrency },
          { key: 'counted_by', label: 'الفاعل', render: (value) => <bdi>{value ?? '—'}</bdi> },
        ]} emptyText="لم يُسجّل عدّ فعلي للفترة المحددة." />
      </section> : null}

      {activeTab === 'settlements' && report ? <section className={styles.section}>
        <h2>مستحقات المواقع</h2>
        <p className={styles.caption}>الأرصدة وحالة التسويات الحالية حتى {formatDate(report.settlement_balances_as_of)} · {formatTime(report.settlement_balances_as_of)}. تشمل التفاصيل التسويات المرتبطة بالفترة المحددة.</p>
        <MoneyTable label="مستحقات الفروع" rows={report.receivables} columns={[
          { key: 'store', label: 'الفرع', render: (value) => <bdi>{value?.name}</bdi> },
          { key: 'accrued_amount', label: 'مستحق من الإرجاعات', render: formatCurrency },
          { key: 'received_amount', label: 'مقبوض', render: formatCurrency },
          { key: 'receivable_amount', label: 'المتبقي', render: formatCurrency },
          { key: 'in_transit_amount', label: 'بالطريق', render: formatCurrency },
          { key: 'under_review_amount', label: 'قيد التحقق', render: formatCurrency },
        ]} />
        <h2>تفاصيل التسويات</h2>
        {report.settlements.map((settlement) => <article className={styles.settlement} key={settlement.id}>
          <header><div><h3><bdi dir="ltr">{settlement.reference}</bdi> · <bdi>{settlement.branch?.name}</bdi></h3><p>أُرسل {formatCurrency(settlement.sent_amount)} · {formatDate(settlement.sent_at)}</p></div><span className={styles.status}>{settlement.status === 'in_transit' ? 'بالطريق' : settlement.status === 'under_review' ? 'قيد التحقق' : settlement.status === 'received' ? 'مستلم' : 'محسوم'}</span></header>
          <p>المقبوض {formatCurrency(settlement.received_amount)} · المتبقي {formatCurrency(settlement.outstanding_amount)}</p>
          <ol>{settlement.events.map((event) => <li key={event.id}>{event.type === 'receipt' ? 'استلام' : 'حسم فرق'} {formatCurrency(event.amount)} · {formatDate(event.at)} · <bdi>{event.recorded_by}</bdi></li>)}</ol>
        </article>)}
        {!report.settlements.length ? <p className={styles.emptyText}>لا توجد تسويات ضمن الفترة المحددة.</p> : null}
      </section> : null}
    </div>
  );
}
