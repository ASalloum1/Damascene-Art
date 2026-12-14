import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, RefreshCw, WalletCards } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Tabs from '../components/ui/Tabs.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { useStoreManager } from '../context/StoreManagerContext.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { formatCurrency, formatDate, formatTime } from '../utils/formatters.js';
import { treasuryDirectionLabel, treasuryMovementLabel, treasurySourceLabel } from '../../../shared/treasuryMovementLabels.mjs';
import styles from './FinancialReportsPage.module.css';

const TABS = [
  { id: 'sales', label: 'المبيعات' },
  { id: 'returns', label: 'الإرجاعات' },
  { id: 'treasury', label: 'كشف الخزينة' },
  { id: 'settlements', label: 'التسويات والمستحقات' },
];

const VALID_TABS = new Set(TABS.map(({ id }) => id));

function localDay() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function moneyCents(value) {
  const match = String(value || '').trim().match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const cents = Number(match[2]) * 100 + Number((match[3] || '').padEnd(2, '0'));
  return match[1] === '-' ? -cents : cents;
}

function formatTreasuryCurrency(value) {
  return formatCurrency(value);
}

function formatCents(cents) {
  if (cents === null) return '—';
  return formatTreasuryCurrency(`${Math.abs(cents) / 100 * (cents < 0 ? -1 : 1)}`);
}

function formatWithdrawalCurrency(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)} $`;
}

function formatTreasuryDateTime(value) {
  return `${formatDate(value)} · ${formatTime(value)}`;
}

function movementTypeLabel(type, english) {
  return treasuryMovementLabel(type, english ? 'en' : 'ar');
}

// Site legs of management operations; they appear only in the management movements section.
const MANAGEMENT_LEG_TYPES = new Set(['treasury_withdrawal', 'site_cash_funding', 'treasury_variance_adjustment', 'treasury_movement_reversal']);

function formatManagementTimestamp(value, english) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(english ? 'en-US-u-nu-latn' : 'ar-u-nu-latn', {
    dateStyle: 'medium',
    timeStyle: 'short',
    numberingSystem: 'latn',
  }).format(new Date(value));
}

function MoneyTable({ label, rows, columns, emptyText = 'لا توجد حركات ضمن الفترة المحددة.' }) {
  return (
    <div className={styles.tableWrap} role="region" aria-label={label} tabIndex={0}>
      <table className={styles.table}>
        <thead><tr>{columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>
          {rows?.length ? rows.map((row) => (
            <tr key={`${row.channel ?? row.kind ?? row.type ?? 'row'}-${row.id ?? row.reference ?? row.counted_at ?? row.sold_at ?? row.posted_at}`}>
              {columns.map((column) => <td key={column.key}>{column.render ? column.render(row[column.key], row) : (row[column.key] ?? '—')}</td>)}
            </tr>
          )) : <tr><td colSpan={columns.length} className={styles.emptyCell}>{emptyText}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function PeriodFields({ from, to, onChange }) {
  return (
    <div className={styles.filters}>
      <label>من تاريخ<input aria-label="من تاريخ" type="date" value={from} onChange={(event) => onChange('from', event.target.value)} /></label>
      <label>إلى تاريخ<input aria-label="إلى تاريخ" type="date" value={to} onChange={(event) => onChange('to', event.target.value)} /></label>
    </div>
  );
}

function ChannelSummary({ totals }) {
  const rows = [
    { id: 'online', channel: 'المتجر الإلكتروني', ...totals?.online },
    { id: 'in_store', channel: 'البيع الحضوري', ...totals?.in_store },
  ];
  return (
    <div className={styles.tableWrap} role="region" aria-label="ملخص المبيعات حسب القناة" tabIndex={0}>
      <table className={styles.table}>
        <thead><tr><th scope="col">القناة</th><th scope="col">المبيعات</th><th scope="col">المبالغ المردودة</th><th scope="col">الصافي</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          <th scope="row">{row.channel}</th>
          <td>{row.sales_amount === null ? '—' : formatCurrency(row.sales_amount)}</td>
          <td>{formatCurrency(row.refunds_amount)}</td>
          <td><strong>{row.net_amount === null ? '—' : formatCurrency(row.net_amount)}</strong></td>
        </tr>)}</tbody>
      </table>
    </div>
  );
}

export default function FinancialReportsPage({ navigationOptions, onFilterChange, embedded = false }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const { user } = useAuth();
  const { request } = useStoreManager();
  const { showToast } = useToast();
  const isOnlineManager = user?.role === 'online-manager';
  const navTab = navigationOptions?.tab;
  const navSection = navigationOptions?.section;
  const navDate = navigationOptions?.filters?.date || '';
  const navFrom = navigationOptions?.filters?.from || '';
  const navTo = navigationOptions?.filters?.to || '';

  const activeTab = VALID_TABS.has(navSection)
    ? navSection
    : (VALID_TABS.has(navTab) ? navTab : 'sales');
  const defaultDay = localDay();
  const from = navFrom || navDate || defaultDay;
  const to = navTo || navDate || defaultDay;
  const treasuryDate = navDate || defaultDay;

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
      setError(failure?.status === 403 ? 'ليس لديك صلاحية لعرض هذا التقرير.' : 'تعذر تحميل التقرير. حدّث الصفحة للمحاولة مجدداً.');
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
    const nextFrom = field === 'from' ? value : from;
    const nextTo = field === 'to' ? value : to;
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
      showToast({ message: result.notification_created ? 'تم حفظ العدّ وإشعار مدير المتاجر بالفرق.' : 'تم حفظ العدّ المطابق.', type: 'success' });
      setRevision((value) => value + 1);
    } catch (failure) {
      console.error('FinancialReportsPage.saveCount: failed to record count', { status: failure?.status, message: failure?.message });
      if (failure?.status === 409) {
        showToast({ message: 'تغير رصيد الخزينة. حدّثنا الكشف، راجع الفرق ثم أعد الحفظ.', type: 'error' });
        setRevision((value) => value + 1);
      } else {
        showToast({ message: 'تعذر حفظ العدّ. تحقق من المبلغ وحاول مجدداً.', type: 'error' });
      }
    } finally {
      setIsSavingCount(false);
    }
  }

  const reportSales = report?.sales || [];
  const managementMovements = treasury?.management_movements || [];
  const siteMovements = (treasury?.movements || []).filter((movement) => !MANAGEMENT_LEG_TYPES.has(movement.type));
  const returnColumns = [
    { key: 'order_number', label: 'رقم الطلب', render: (value) => <bdi dir="ltr">{value ?? '—'}</bdi> },
    { key: 'store', label: 'موقع ردّ المبلغ', render: (value) => <bdi>{value?.name || '—'}</bdi> },
    { key: 'amount', label: 'المبلغ المردود', render: formatCurrency },
    { key: 'refunded_at', label: 'تاريخ ردّ المبلغ', render: (value) => `${formatDate(value)} · ${formatTime(value)}` },
    { key: 'recorded_by', label: 'سجّله', render: (value) => <bdi>{value ?? '—'}</bdi> },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.headerMark}><WalletCards size={22} aria-hidden="true" /></span>
        <div><h1>تقارير المبيعات والخزينة</h1><p>تابع البيع الفعلي، المبالغ المردودة، وحركة النقد في الموقع. تظهر التسويات في سجل مستقل عن المبيعات.</p></div>
        <Button variant="outline" icon={RefreshCw} onClick={() => setRevision((value) => value + 1)}>تحديث</Button>
      </header>

      {!embedded ? <div className={styles.tabRow}>
        <Tabs tabs={TABS} activeTab={activeTab} onChange={handleTabChange} variant="underline" />
      </div> : activeTab === 'sales' || activeTab === 'returns' ? <div className={styles.filters}>
        <label>{english ? 'Record type' : 'نوع السجل'}<select aria-label={english ? 'Record type' : 'نوع السجل'} value={activeTab} onChange={(event) => handleTabChange(event.target.value)}>
          <option value="sales">{english ? 'Sales' : 'المبيعات'}</option><option value="returns">{english ? 'Returns' : 'الإرجاعات'}</option>
        </select></label>
      </div> : null}

      {activeTab === 'treasury' ? (
          <section className={styles.section} aria-labelledby="treasury-title" data-treasury-theme={preferences.theme} lang={english ? 'en' : 'ar'} dir={english ? 'ltr' : 'rtl'}>
          <div className={styles.sectionHeader}>
            <div><h2 id="treasury-title">كشف الخزينة اليومي</h2><p>الرصيد الجاري حتى وقت العرض، أو رصيد اليوم السابق عند نهاية يومه.</p></div>
            <label className={styles.dateField}>التاريخ<input aria-label="تاريخ كشف الخزينة" lang="en" dir="ltr" type="date" value={treasuryDate} onChange={(event) => handleTreasuryDateChange(event.target.value)} /></label>
          </div>
          {isLoading ? <p className={styles.loading} role="status">جارٍ تحميل كشف الخزينة…</p> : null}
          {error ? <p className={styles.error} role="alert"><AlertTriangle size={18} aria-hidden="true" />{error}<button type="button" onClick={() => setRevision((value) => value + 1)}>إعادة المحاولة</button></p> : null}
          {treasury ? <>
            <dl className={styles.balanceLine}>
              <div><dt>رصيد بداية اليوم</dt><dd>{formatTreasuryCurrency(treasury.opening_balance)}</dd></div>
              <div><dt><ArrowDownLeft size={16} aria-hidden="true" /> داخل</dt><dd>{formatTreasuryCurrency(treasury.incoming_amount)}</dd></div>
              <div><dt><ArrowUpRight size={16} aria-hidden="true" /> خارج</dt><dd>{formatTreasuryCurrency(treasury.outgoing_amount)}</dd></div>
              <div className={styles.calculated}><dt>الرصيد المحسوب</dt><dd>{formatTreasuryCurrency(treasury.calculated_balance)}</dd></div>
            </dl>
            <form className={styles.countForm} onSubmit={saveCount}>
              <div><h3>عدّ نقد الخزينة</h3><p>أدخل المبلغ الفعلي. سيظهر الفرق قبل الحفظ، ويمكنك إعادة العدّ في أي وقت.</p></div>
              <label>المبلغ الفعلي<input aria-label="المبلغ الفعلي" lang="en" dir="ltr" type="number" min="0" step="0.01" inputMode="decimal" value={countDraft} onChange={(event) => setCountDraft(event.target.value)} /></label>
              <p className={variance === null ? styles.varianceHint : (variance === 0 ? styles.varianceMatch : styles.varianceMismatch)} aria-live="polite">
                {variance === null ? 'أدخل المبلغ لمقارنة العدّ بالرصيد المحسوب.' : `الفرق المتوقع: ${formatCents(variance)}`}
              </p>
              <Button type="submit" loading={isSavingCount} disabled={!countDraft || variance === null}>حفظ العدّ</Button>
            </form>
            <div className={styles.sectionHeader}><div><h3>حركات الموقع</h3><p><bdi>{treasury.store?.name}</bdi> · {treasury.date}</p></div></div>
            <MoneyTable label={english ? 'Store treasury movements' : 'حركات الخزينة'} rows={siteMovements} columns={[
              { key: 'type', label: english ? 'Movement' : 'نوع الحركة', render: (value) => movementTypeLabel(value, english) },
              { key: 'direction', label: english ? 'Direction' : 'الاتجاه', render: (value) => treasuryDirectionLabel(value, english ? 'en' : 'ar') },
              { key: 'amount', label: english ? 'Amount' : 'المبلغ', render: (value, row) => row.type === 'treasury_withdrawal' ? formatWithdrawalCurrency(value) : formatTreasuryCurrency(value) },
              { key: 'source_type', label: english ? 'Source' : 'المصدر', render: (value) => treasurySourceLabel(value, english ? 'en' : 'ar') },
              { key: 'posted_at', label: english ? 'Recorded at' : 'الوقت', render: formatTreasuryDateTime },
              { key: 'recorded_by', label: english ? 'Recorded by' : 'سجّله', render: (value) => <bdi>{value ?? '—'}</bdi> },
            ]} emptyText={english ? 'No movements in the selected period.' : undefined} />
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
                { key: 'signed_amount', label: english ? 'Amount' : 'المبلغ', render: formatWithdrawalCurrency },
                { key: 'posted_at', label: english ? 'Recorded at' : 'الوقت', render: (value) => formatManagementTimestamp(value, english) },
                { key: 'recorded_by', label: english ? 'Recorded by' : 'سجّله', render: (value) => <bdi>{value ?? '—'}</bdi> },
                { key: 'note', label: english ? 'Note' : 'الملاحظة', render: (value) => <bdi>{value ?? '—'}</bdi> },
              ]} />
            </section> : null}
            <div className={styles.sectionHeader}><div><h3>سجل العدّ الفعلي</h3><p>تُحفظ كل إعادة عدّ مع وقتها والرصيد الذي تمت مقارنته به.</p></div></div>
            <MoneyTable label="سجل العدّ الفعلي" rows={treasury.counts} columns={[
              { key: 'counted_at', label: 'وقت العدّ', render: formatTreasuryDateTime },
              { key: 'actual_amount', label: 'النقد الفعلي', render: formatTreasuryCurrency },
              { key: 'calculated_amount', label: 'الرصيد المحسوب', render: formatTreasuryCurrency },
              { key: 'variance_amount', label: 'الفرق', render: formatTreasuryCurrency },
              { key: 'counted_by', label: 'الفاعل', render: (value) => <bdi>{value ?? '—'}</bdi> },
            ]} emptyText="لم يُسجّل عدّ فعلي لهذا اليوم." />
          </> : null}
        </section>
      ) : (
        <>
          <section className={styles.section} aria-label="تصفية التقرير">
            <div className={styles.sectionHeader}><div><h2>{activeTab === 'settlements' ? 'المستحقات والتسويات' : activeTab === 'returns' ? 'سجل المبالغ المردودة' : 'ملخص المبيعات'}</h2><p>{activeTab === 'settlements' && report?.settlement_balances_as_of ? `الأرصدة وحالة التسويات الحالية حتى ${formatDate(report.settlement_balances_as_of)} · ${formatTime(report.settlement_balances_as_of)}. تشمل التفاصيل التسويات المرتبطة بالفترة المحددة.` : `تُحسب التواريخ وفق المنطقة الزمنية ${report?.period?.timezone || 'المعتمدة للمشروع'}.`}</p></div><PeriodFields from={from} to={to} onChange={changeRange} /></div>
            {isLoading ? <p className={styles.loading} role="status">جارٍ تحميل التقرير…</p> : null}
            {error ? <p className={styles.error} role="alert"><AlertTriangle size={18} aria-hidden="true" />{error}<button type="button" onClick={() => setRevision((value) => value + 1)}>إعادة المحاولة</button></p> : null}
            {report && activeTab === 'sales' ? <>
              <ChannelSummary totals={report.sales_by_channel} />
              <h3>المبيعات المسجّلة بعد المفاصلة</h3>
              <MoneyTable label="تفاصيل المبيعات" rows={reportSales} columns={[
                { key: 'channel', label: 'القناة', render: (value) => value === 'online' ? 'أونلاين' : 'حضوري' },
                { key: 'reference', label: 'المرجع', render: (value) => <bdi dir="ltr">{value ?? '—'}</bdi> },
                { key: 'store', label: 'الموقع', render: (value) => <bdi>{value?.name || '—'}</bdi> },
                { key: 'amount', label: 'قيمة البيع', render: formatCurrency },
                { key: 'sold_at', label: 'تاريخ البيع', render: (value) => `${formatDate(value)} · ${formatTime(value)}` },
              ]} emptyText="لا توجد مبيعات ضمن الفترة المحددة." />
              <h3>المصاريف ودفعات التجار</h3>
              <p className={styles.inlineTotals}>مصاريف: {formatCurrency(report.expenses?.expense_total)} · دفعات التجار: {formatCurrency(report.expenses?.vendor_payment_total)}</p>
              <MoneyTable label="المصاريف ودفعات التجار" rows={report.expenses?.items} columns={[
                { key: 'kind', label: 'النوع', render: (value) => value === 'expense' ? 'مصروف' : 'دفعة تاجر' },
                { key: 'store', label: 'الموقع', render: (value) => <bdi>{value?.name || '—'}</bdi> },
                { key: 'description', label: 'التفاصيل', render: (value) => <bdi>{value ?? '—'}</bdi> },
                { key: 'amount', label: 'المبلغ', render: formatCurrency },
                { key: 'paid_at', label: 'تاريخ الدفع', render: (value) => `${formatDate(value)} · ${formatTime(value)}` },
              ]} />
            </> : null}
            {report && activeTab === 'returns' ? <MoneyTable label="تفاصيل المبالغ المردودة" rows={report.returns} columns={returnColumns} /> : null}
            {report && activeTab === 'settlements' ? <>
              {isOnlineManager ? <MoneyTable label="مستحقات الفروع" rows={report.receivables} columns={[
                { key: 'store', label: 'الفرع', render: (value) => <bdi>{value?.name}</bdi> },
                { key: 'accrued_amount', label: 'مستحق من الإرجاعات', render: formatCurrency },
                { key: 'received_amount', label: 'مقبوض', render: formatCurrency },
                { key: 'receivable_amount', label: 'المتبقي', render: formatCurrency },
                { key: 'in_transit_amount', label: 'بالطريق', render: formatCurrency },
                { key: 'under_review_amount', label: 'قيد التحقق', render: formatCurrency },
              ]} emptyText="لا توجد مستحقات للفروع." /> : <MoneyTable label="مستحقات الفرع" rows={report.receivables} columns={[
                { key: 'store', label: 'الموقع', render: (value) => <bdi>{value?.name}</bdi> },
                { key: 'accrued_amount', label: 'المستحق من الإرجاعات', render: formatCurrency },
                { key: 'received_amount', label: 'المقبوض بتسويات موثقة', render: formatCurrency },
                { key: 'receivable_amount', label: 'الرصيد المستحق', render: formatCurrency },
                { key: 'in_transit_amount', label: 'بالطريق', render: formatCurrency },
                { key: 'under_review_amount', label: 'قيد التحقق', render: formatCurrency },
              ]} />}
              <MoneyTable label="تفاصيل دفعات التسوية" rows={report.settlements} columns={[
                { key: 'reference', label: 'مرجع التسوية', render: (value) => <bdi dir="ltr">{value ?? '—'}</bdi> },
                { key: 'branch', label: 'الفرع', render: (value) => <bdi>{value?.name}</bdi> },
                { key: 'sent_amount', label: 'أُرسل', render: formatCurrency },
                { key: 'received_amount', label: 'استلمه الفرع', render: formatCurrency },
                { key: 'outstanding_amount', label: 'بالطريق أو قيد التحقق', render: formatCurrency },
                { key: 'status', label: 'الحالة', render: (value) => value === 'under_review' ? 'قيد التحقق' : value === 'in_transit' ? 'بالطريق' : value === 'received' ? 'مستلم' : 'محسوم' },
              ]} emptyText="لا توجد تسويات ضمن الفترة المحددة." />
            </> : null}
          </section>
        </>
      )}
    </div>
  );
}
