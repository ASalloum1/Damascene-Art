import { withDollarSign } from '../../../shared/staffCurrency.mjs';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, RefreshCw, WalletCards } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Tabs from '../components/ui/Tabs.jsx';
import { tr } from '../../../shared/reports/reportFormat.js';
import { storeDisplayName } from '../../../shared/storeDisplayName.mjs';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { expenseDescription } from '../../../shared/expenseDescription.mjs';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { formatTreasuryTimestamp } from '../../../shared/reports/siteTimestamp.js';
import { formatCurrency, formatDate, formatTime } from '../utils/formatters.js';
import { treasuryDirectionLabel, treasuryMovementLabel, treasurySourceLabel } from '../../../shared/treasuryMovementLabels.mjs';
import '../../../shared/staffSurface.css';
import styles from './FinancialReportsPage.module.css';

const TABS = [
  { id: 'sales', label: ['المبيعات', 'Sales'] },
  { id: 'returns', label: ['الإرجاعات', 'Returns'] },
  { id: 'treasury', label: ['كشف الخزينة', 'Treasury statement'] },
];

const VALID_TABS = new Set(TABS.map(({ id }) => id));

function moneyCents(value) {
  const match = String(value || '').trim().match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const cents = Number(match[2]) * 100 + Number((match[3] || '').padEnd(2, '0'));
  return match[1] === '-' ? -cents : cents;
}

function formatTreasuryCurrency(value) {
  return formatCurrency(value);
}

// A value that can be negative keeps its minus before the $ in the Arabic layout (ADR 0037, 0039).
const signedTreasuryMoney = (value) => <bdi dir="ltr">{formatTreasuryCurrency(value)}</bdi>;

function formatCents(cents) {
  if (cents === null) return '—';
  return formatTreasuryCurrency(`${Math.abs(cents) / 100 * (cents < 0 ? -1 : 1)}`);
}

function formatWithdrawalCurrency(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return withDollarSign(amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}

function movementTypeLabel(type, english) {
  return treasuryMovementLabel(type, english ? 'en' : 'ar');
}

// Site legs of management operations; they appear only in the management movements section.
const MANAGEMENT_LEG_TYPES = new Set(['treasury_withdrawal', 'site_cash_funding', 'treasury_variance_adjustment', 'treasury_movement_reversal']);

function formatManagementTimestamp(value, english, timeZone) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(english ? 'en-US-u-nu-latn' : 'ar-u-nu-latn', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
    numberingSystem: 'latn',
  }).format(new Date(value));
}

function MoneyTable({ label, rows, columns, emptyText }) {
  const t = tr(useAuthPreferences().preferences.language === 'en');
  return (
    <div className={styles.tableWrap} role="region" aria-label={label} tabIndex={0}>
      <table className={styles.table}>
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>
          {rows?.length ? rows.map((row) => (
            <tr key={`${row.channel ?? row.kind ?? row.type ?? 'row'}-${row.id ?? row.reference ?? row.counted_at ?? row.sold_at ?? row.posted_at}`}>
              {columns.map((column) => <td key={column.key}>{column.render ? column.render(row[column.key], row) : (row[column.key] ?? '—')}</td>)}
            </tr>
          )) : <tr><td colSpan={columns.length} className={styles.emptyCell}>{emptyText ?? t('لا توجد حركات ضمن الفترة المحددة.', 'No movements in the selected period.')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function PeriodFields({ from, to, onChange, english }) {
  const t = tr(english);
  return (
    <div className={styles.filters}>
      <label>{t('من تاريخ', 'From')}<input aria-label={t('من تاريخ', 'From')} type="date" value={from} onChange={(event) => onChange('from', event.target.value)} /></label>
      <label>{t('إلى تاريخ', 'To')}<input aria-label={t('إلى تاريخ', 'To')} type="date" value={to} onChange={(event) => onChange('to', event.target.value)} /></label>
    </div>
  );
}

function ChannelSummary({ totals, english }) {
  const t = tr(english);
  const rows = [
    { id: 'online', channel: t('المتجر الإلكتروني', 'Online store'), ...totals?.online },
    { id: 'in_store', channel: t('البيع الحضوري', 'In-store sales'), ...totals?.in_store },
  ];
  return (
    <div className={styles.tableWrap} role="region" aria-label={t('ملخص المبيعات حسب القناة', 'Sales by channel')} tabIndex={0}>
      <table className={styles.table}>
        <thead><tr><th scope="col">{t('القناة', 'Channel')}</th><th scope="col">{t('المبيعات', 'Sales')}</th><th scope="col">{t('المبالغ المردودة', 'Refunds')}</th><th scope="col">{t('الصافي', 'Net')}</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          <th scope="row">{row.channel}</th>
          <td>{row.sales_amount === null ? '—' : formatCurrency(row.sales_amount)}</td>
          <td>{formatCurrency(row.refunds_amount)}</td>
          <td><strong>{row.net_amount === null ? '—' : <bdi dir="ltr">{formatCurrency(row.net_amount)}</bdi>}</strong></td>
        </tr>)}</tbody>
      </table>
    </div>
  );
}

export default function FinancialReportsPage({ navigationOptions, onFilterChange, embedded = false }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = tr(english);
  const { request } = useStoreManager();
  const { showToast } = useToast();
  const navTab = navigationOptions?.tab;
  const navSection = navigationOptions?.section;
  const navDate = navigationOptions?.filters?.date || '';
  const navFrom = navigationOptions?.filters?.from || '';
  const navTo = navigationOptions?.filters?.to || '';

  const activeTab = VALID_TABS.has(navSection)
    ? navSection
    : (VALID_TABS.has(navTab) ? navTab : 'sales');
  const from = navFrom || navDate || navTo;
  const to = navTo || navDate || navFrom;
  const treasuryDate = navDate;

  const [report, setReport] = useState(null);
  const [treasury, setTreasury] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [countDraft, setCountDraft] = useState('');
  const [isSavingCount, setIsSavingCount] = useState(false);
  const [revision, setRevision] = useState(0);
  const variance = useMemo(() => {
    const actual = moneyCents(countDraft);
    const calculated = moneyCents(treasury?.calculated_balance);
    return actual === null || calculated === null ? null : actual - calculated;
  }, [countDraft, treasury?.calculated_balance]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError('');
    const load = activeTab === 'treasury'
      ? request('treasuryReport', { date: treasuryDate }, controller.signal).then((result) => {
        if (!controller.signal.aborted) setTreasury(result);
      })
      : request('financialReport', { from, to }, controller.signal).then((result) => {
        if (!controller.signal.aborted) setReport(result);
      });
    load.catch((failure) => {
      if (controller.signal.aborted) return;
      console.error('FinancialReportsPage: failed to load financial data', { status: failure?.status, message: failure?.message });
      setError(failure?.status === 403 ? 'forbidden' : 'failed');
    }).finally(() => {
      if (!controller.signal.aborted) setIsLoading(false);
    });
    return () => controller.abort();
  }, [activeTab, from, to, treasuryDate, request, revision]);

  function handleTabChange(nextTab) {
    if (nextTab === 'treasury') {
      onFilterChange?.({ tab: 'treasury', section: undefined });
      return;
    }
    if (nextTab === 'sales') {
      onFilterChange?.({ tab: 'sales', section: undefined });
      return;
    }
    onFilterChange?.({ tab: 'sales', section: nextTab });
  }

  function changeRange(field, value) {
    const nextFrom = field === 'from' ? value : from || report?.period?.from;
    const nextTo = field === 'to' ? value : to || report?.period?.to;
    onFilterChange?.({ from: nextFrom || undefined, to: nextTo || undefined, date: undefined });
  }

  function handleTreasuryDateChange(nextDate) {
    onFilterChange?.({ tab: 'treasury', section: undefined, date: nextDate || undefined });
  }

  async function saveCount(event) {
    event.preventDefault();
    if (!countDraft || variance === null || !treasury) return;
    setIsSavingCount(true);
    try {
      const result = await request('recordTreasuryCount', {
        actual_amount: countDraft,
        expected_balance: treasury.calculated_balance,
      });
      setCountDraft('');
      showToast({ message: result.notification_created ? t('تم حفظ العدّ وإشعار مدير المتاجر بالفرق.', 'Count saved. The Stores Manager was notified of the difference.') : t('تم حفظ العدّ المطابق.', 'Count saved. It matches the balance.'), type: 'success' });
      setRevision((value) => value + 1);
    } catch (failure) {
      console.error('FinancialReportsPage.saveCount: failed to record count', { status: failure?.status, message: failure?.message });
      if (failure?.status === 409) {
        showToast({ message: t('تغير رصيد الخزينة. حدّثنا الكشف، راجع الفرق ثم أعد الحفظ.', 'The treasury balance changed. The statement is refreshed: review the difference, then save again.'), type: 'error' });
        setRevision((value) => value + 1);
      } else {
        showToast({ message: t('تعذر حفظ العدّ. تحقق من المبلغ وحاول مجدداً.', 'The count could not be saved. Check the amount and try again.'), type: 'error' });
      }
    } finally {
      setIsSavingCount(false);
    }
  }

  const errorText = error === 'forbidden'
    ? t('ليس لديك صلاحية لعرض هذا التقرير.', 'You do not have permission to view this report.')
    : t('تعذر تحميل التقرير. حدّث الصفحة للمحاولة مجدداً.', 'The report could not be loaded. Refresh the page to try again.');
  const reportSales = report?.sales || [];
  const managementMovements = treasury?.management_movements || [];
  const siteMovements = (treasury?.movements || []).filter((movement) => !MANAGEMENT_LEG_TYPES.has(movement.type));
  const returnColumns = [
    { key: 'reference', label: t('المرجع', 'Reference'), render: (value, row) => <bdi dir="ltr">{value ?? row.order_number ?? '—'}</bdi> },
    { key: 'store', label: t('موقع ردّ المبلغ', 'Refunded at'), render: (value) => <bdi>{value ? storeDisplayName(value, english) : '—'}</bdi> },
    { key: 'amount', label: t('المبلغ المردود', 'Refund amount'), render: formatCurrency },
    { key: 'refunded_at', label: t('تاريخ ردّ المبلغ', 'Refunded on'), render: (value) => `${formatDate(value)} · ${formatTime(value, english)}` },
    { key: 'recorded_by', label: t('سجّله', 'Recorded by'), render: (value) => <bdi>{value ?? '—'}</bdi> },
  ];

  return (
    <div className={`${styles.page} staff-surface`}>
      <header className={styles.header}>
        <span className={styles.headerMark}><WalletCards size={22} aria-hidden="true" /></span>
        <div><h1>{t('تقارير المبيعات والخزينة', 'Sales and treasury reports')}</h1><p>{t('تابع البيع الفعلي، المبالغ المردودة، وحركة النقد في الموقع. تظهر التسويات في سجل مستقل عن المبيعات.', 'Follow actual sales, refunds and cash at your location. Settlements have their own log, apart from sales.')}</p></div>
        <Button variant="outline" icon={RefreshCw} onClick={() => setRevision((value) => value + 1)}>{t('تحديث', 'Refresh')}</Button>
      </header>

      {!embedded ? <div className={styles.tabRow}>
        <Tabs tabs={TABS.map(({ id, label }) => ({ id, label: t(...label) }))} activeTab={activeTab} onChange={handleTabChange} variant="underline" />
      </div> : activeTab === 'sales' || activeTab === 'returns' ? <div className={styles.filters}>
        <label>{english ? 'Record type' : 'نوع السجل'}<select aria-label={english ? 'Record type' : 'نوع السجل'} value={activeTab} onChange={(event) => handleTabChange(event.target.value)}>
          <option value="sales">{english ? 'Sales' : 'المبيعات'}</option><option value="returns">{english ? 'Returns' : 'الإرجاعات'}</option>
        </select></label>
      </div> : null}

      {activeTab === 'treasury' ? (
          <section className={styles.section} aria-labelledby="treasury-title" lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
          <div className={styles.sectionHeader}>
            <div><h2 id="treasury-title">{t('كشف الخزينة اليومي', 'Daily treasury statement')}</h2><p>{t('الرصيد الجاري حتى وقت العرض، أو رصيد اليوم السابق عند نهاية يومه.', 'Today’s balance up to now, or an earlier day’s closing balance.')}</p></div>
            <label className={styles.dateField}>{t('التاريخ', 'Date')}<input aria-label={t('تاريخ كشف الخزينة', 'Treasury statement date')} lang="en" dir="ltr" type="date" value={treasuryDate || treasury?.date || ''} onChange={(event) => handleTreasuryDateChange(event.target.value)} /></label>
          </div>
          {isLoading ? <p className={styles.loading} role="status">{t('جارٍ تحميل كشف الخزينة…', 'Loading treasury statement…')}</p> : null}
          {error ? <p className={styles.error} role="alert"><AlertTriangle size={18} aria-hidden="true" />{errorText}<button type="button" onClick={() => setRevision((value) => value + 1)}>{t('إعادة المحاولة', 'Try again')}</button></p> : null}
          {treasury ? <>
            <dl className={styles.balanceLine}>
              <div><dt>{t('رصيد بداية اليوم', 'Opening balance')}</dt><dd><bdi dir="ltr">{formatTreasuryCurrency(treasury.opening_balance)}</bdi></dd></div>
              <div><dt><ArrowDownLeft size={16} aria-hidden="true" /> {t('داخل', 'In')}</dt><dd>{formatTreasuryCurrency(treasury.incoming_amount)}</dd></div>
              <div><dt><ArrowUpRight size={16} aria-hidden="true" /> {t('خارج', 'Out')}</dt><dd>{formatTreasuryCurrency(treasury.outgoing_amount)}</dd></div>
              <div className={styles.calculated}><dt>{t('الرصيد المحسوب', 'Calculated balance')}</dt><dd><bdi dir="ltr">{formatTreasuryCurrency(treasury.calculated_balance)}</bdi></dd></div>
            </dl>
            <form className={styles.countForm} onSubmit={saveCount}>
              <div><h3>{t('عدّ نقد الخزينة', 'Count treasury cash')}</h3><p>{t('أدخل المبلغ الفعلي. سيظهر الفرق قبل الحفظ، ويمكنك إعادة العدّ في أي وقت.', 'Enter the actual amount. The difference shows before you save, and you can count again at any time.')}</p></div>
              <label>{t('المبلغ الفعلي', 'Actual amount')}<input aria-label={t('المبلغ الفعلي', 'Actual amount')} lang="en" dir="ltr" type="number" min="0" step="0.01" inputMode="decimal" value={countDraft} onChange={(event) => setCountDraft(event.target.value)} /></label>
              <p className={variance === null ? styles.varianceHint : (variance === 0 ? styles.varianceMatch : styles.varianceMismatch)} aria-live="polite">
                {variance === null ? t('أدخل المبلغ لمقارنة العدّ بالرصيد المحسوب.', 'Enter the amount to compare the count with the calculated balance.') : <>{t('الفرق المتوقع:', 'Expected difference:')} <bdi dir="ltr">{formatCents(variance)}</bdi></>}
              </p>
              <Button type="submit" loading={isSavingCount} disabled={!countDraft || variance === null}>{t('حفظ العدّ', 'Save count')}</Button>
            </form>
            <div className={styles.sectionHeader}><div><h3>{t('حركات الموقع', 'Location movements')}</h3><p><bdi>{storeDisplayName(treasury.store ?? {}, english)}</bdi> · {treasury.date}</p></div></div>
            <MoneyTable label={english ? 'Store treasury movements' : 'حركات الخزينة'} rows={siteMovements} columns={[
              { key: 'type', label: english ? 'Movement' : 'نوع الحركة', render: (value) => movementTypeLabel(value, english) },
              { key: 'direction', label: english ? 'Direction' : 'الاتجاه', render: (value) => treasuryDirectionLabel(value, english ? 'en' : 'ar') },
              { key: 'amount', label: english ? 'Amount' : 'المبلغ', render: (value, row) => row.type === 'pos_return_refund'
                ? <bdi dir="ltr">{formatTreasuryCurrency(row.signed_amount)}</bdi>
                : row.type === 'treasury_withdrawal' ? formatWithdrawalCurrency(value) : formatTreasuryCurrency(value) },
              { key: 'source_type', label: english ? 'Source' : 'المصدر', render: (value) => treasurySourceLabel(value, english ? 'en' : 'ar') },
              { key: 'posted_at', label: english ? 'Recorded at' : 'الوقت', render: (value) => formatTreasuryTimestamp(value, treasury.timezone, { english }) },
              { key: 'recorded_by', label: english ? 'Recorded by' : 'سجّله', render: (value) => <bdi>{value ?? '—'}</bdi> },
            ]} />
            {managementMovements.length ? <section className={styles.managementMovements} aria-label={english ? 'Administration treasury movements' : 'حركات إدارية على الخزينة'} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
              <div className={styles.sectionHeader}>
                <div>
                  <h3>{english ? 'Administration treasury movements' : 'حركات إدارية على الخزينة'}</h3>
                  <p>{english ? 'Cash transfers recorded by store administration for this site and date.' : 'الحركات النقدية التي سجلتها الإدارة لهذا الموقع في التاريخ المحدد.'}</p>
                </div>
              </div>
              <MoneyTable label={english ? 'Administration treasury movements' : 'حركات إدارية على الخزينة'} rows={managementMovements} columns={[
                { key: 'type', label: english ? 'Movement' : 'نوع الحركة', render: (value, row) => <>
                  {movementTypeLabel(value, english)}
                  {row.reverses_reference ? <span className={styles.movementLink}> · {english ? 'Reverses' : 'يعكس'} <bdi dir="ltr">{row.reverses_reference}</bdi></span> : null}
                  {row.reversed_by ? <span className={styles.reversedBadge}>{english ? 'Reversed' : 'معكوسة'} (<bdi>{row.reversed_by}</bdi>)</span> : null}
                </> },
                { key: 'direction', label: english ? 'Direction' : 'الاتجاه', render: (value) => treasuryDirectionLabel(value, english ? 'en' : 'ar') },
                { key: 'reference', label: english ? 'Reference' : 'المرجع', render: (value) => <bdi dir="ltr">{value || '—'}</bdi> },
                { key: 'signed_amount', label: english ? 'Amount' : 'المبلغ', render: (value) => <bdi dir="ltr">{formatWithdrawalCurrency(value)}</bdi> },
                { key: 'posted_at', label: english ? 'Recorded at' : 'الوقت', render: (value) => formatManagementTimestamp(value, english, treasury.timezone) },
                { key: 'recorded_by', label: english ? 'Recorded by' : 'سجّله', render: (value) => <bdi>{value ?? '—'}</bdi> },
                { key: 'note', label: english ? 'Note' : 'الملاحظة', render: (value) => <bdi>{value ?? '—'}</bdi> },
              ]} />
            </section> : null}
            <div className={styles.sectionHeader}><div><h3>{t('سجل العدّ الفعلي', 'Cash count log')}</h3><p>{t('تُحفظ كل إعادة عدّ مع وقتها والرصيد الذي تمت مقارنته به.', 'Every count is kept with its time and the balance it was compared with.')}</p></div></div>
            <MoneyTable label={t('سجل العدّ الفعلي', 'Cash count log')} rows={treasury.counts} columns={[
              { key: 'counted_at', label: t('وقت العدّ', 'Counted at'), render: (value) => formatTreasuryTimestamp(value, treasury.timezone, { english }) },
              { key: 'actual_amount', label: t('النقد الفعلي', 'Actual cash'), render: formatTreasuryCurrency },
              { key: 'calculated_amount', label: t('الرصيد المحسوب', 'Calculated balance'), render: signedTreasuryMoney },
              { key: 'variance_amount', label: t('الفرق', 'Difference'), render: signedTreasuryMoney },
              { key: 'counted_by', label: t('الفاعل', 'Counted by'), render: (value) => <bdi>{value ?? '—'}</bdi> },
            ]} emptyText={t('لم يُسجّل عدّ فعلي لهذا اليوم.', 'No cash count was recorded on this day.')} />
          </> : null}
        </section>
      ) : (
        <>
          <section className={styles.section} aria-label={t('تصفية التقرير', 'Report filters')}>
            <div className={styles.sectionHeader}><div><h2>{activeTab === 'returns' ? t('سجل المبالغ المردودة', 'Refund log') : t('ملخص المبيعات', 'Sales summary')}</h2><p>{t(`تُحسب التواريخ وفق المنطقة الزمنية ${report?.period?.timezone || 'المعتمدة للمشروع'}.`, `Dates follow the ${report?.period?.timezone || 'project'} time zone.`)}</p></div><PeriodFields from={from || report?.period?.from || ''} to={to || report?.period?.to || ''} onChange={changeRange} english={english} /></div>
            {isLoading ? <p className={styles.loading} role="status">{t('جارٍ تحميل التقرير…', 'Loading report…')}</p> : null}
            {error ? <p className={styles.error} role="alert"><AlertTriangle size={18} aria-hidden="true" />{errorText}<button type="button" onClick={() => setRevision((value) => value + 1)}>{t('إعادة المحاولة', 'Try again')}</button></p> : null}
            {report && activeTab === 'sales' ? <>
              <ChannelSummary totals={report.sales_by_channel} english={english} />
              <h3>{t('المبيعات المسجّلة بعد المفاصلة', 'Recorded sales at the agreed price')}</h3>
              <MoneyTable label={t('تفاصيل المبيعات', 'Sales details')} rows={reportSales} columns={[
                { key: 'channel', label: t('القناة', 'Channel'), render: (value) => value === 'online' ? t('أونلاين', 'Online') : t('حضوري', 'In store') },
                { key: 'reference', label: t('المرجع', 'Reference'), render: (value) => <bdi dir="ltr">{value ?? '—'}</bdi> },
                { key: 'store', label: t('الموقع', 'Location'), render: (value) => <bdi>{value ? storeDisplayName(value, english) : '—'}</bdi> },
                { key: 'amount', label: t('قيمة البيع', 'Sale amount'), render: formatCurrency },
                { key: 'sold_at', label: t('تاريخ البيع', 'Sold on'), render: (value) => `${formatDate(value)} · ${formatTime(value, english)}` },
              ]} emptyText={t('لا توجد مبيعات ضمن الفترة المحددة.', 'No sales in the selected period.')} />
              <h3>{t('المصاريف ودفعات التجار', 'Expenses and vendor payments')}</h3>
              <p className={styles.inlineTotals}>{t('مصاريف:', 'Expenses:')} <bdi dir="ltr">{formatCurrency(report.expenses?.expense_total)}</bdi> · {t('دفعات التجار:', 'Vendor payments:')} <bdi dir="ltr">{formatCurrency(report.expenses?.vendor_payment_total)}</bdi></p>
              <MoneyTable label={t('المصاريف ودفعات التجار', 'Expenses and vendor payments')} rows={report.expenses?.items} columns={[
                { key: 'kind', label: t('النوع', 'Type'), render: (value) => value === 'expense' ? t('مصروف', 'Expense') : t('دفعة تاجر', 'Vendor payment') },
                { key: 'store', label: t('الموقع', 'Location'), render: (value) => <bdi>{value ? storeDisplayName(value, english) : '—'}</bdi> },
                { key: 'description', label: t('التفاصيل', 'Details'), render: (_, item) => <bdi>{expenseDescription(item, english) ?? '—'}</bdi> },
                { key: 'amount', label: t('المبلغ', 'Amount'), render: formatCurrency },
                { key: 'paid_at', label: t('تاريخ الدفع', 'Paid on'), render: (value) => `${formatDate(value)} · ${formatTime(value, english)}` },
              ]} />
            </> : null}
            {report && activeTab === 'returns' ? <MoneyTable label={t('تفاصيل المبالغ المردودة', 'Refund details')} rows={report.returns} columns={returnColumns} /> : null}
          </section>
        </>
      )}
    </div>
  );
}
