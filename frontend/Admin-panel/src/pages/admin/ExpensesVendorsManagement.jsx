import { isolateMoney, isolatedList } from '../../../../shared/inlineValue.jsx';
import { useEffect, useMemo, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { expenseDescription } from '../../../../shared/expenseDescription.mjs';
import { tr } from '../../../../shared/reports/reportFormat.js';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import '../../../../shared/approvedRestockTheme.css';
import { Banknote, Boxes, CircleAlert, ReceiptText, Search, WalletCards } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import InputField from '../../components/ui/InputField.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ExpenseCorrectionDialog from './ExpenseCorrectionDialog.jsx';
import TextArea from '../../components/ui/TextArea.jsx';
import { describeApiError, fetchExpenseVendorLedger, correctVendorNote, correctVendorPayment } from '../../api/adminApi.js';
import { formatCurrency, formatDate, formatTime, toLatinNum } from '../../utils/formatters.js';
import '../../../../shared/staffSurface.css';
import styles from './ExpensesVendorsManagement.module.css';

const SECTIONS = [
  { id: 'invoices', label: ['فواتير التجار', 'Vendor invoices'], icon: ReceiptText },
  { id: 'expenses', label: ['المصروفات', 'Expenses'], icon: Banknote },
  { id: 'treasury', label: ['حركة الخزينة', 'Treasury movements'], icon: WalletCards },
  { id: 'vendors', label: ['سجل التجار', 'Vendors'], icon: Boxes },
];

const STATUS_LABELS = { open: ['جارية', 'Open'], on_hold: ['معلّقة', 'On hold'], closed: ['مغلقة', 'Closed'] };
const CATEGORY_LABELS = {
  supplies: ['مستلزمات', 'Supplies'], staff: ['موظفون', 'Staff'], transport: ['نقل', 'Transport'], misc: ['متفرقات', 'Other'],
};
const EMPTY_LIST = Object.freeze([]);

function dateLabel(value, english) {
  if (!value) return '—';
  return `${formatDate(value)} · ${formatTime(value, english)}`;
}

const labelOf = (labels, key, english) => labels[key]?.[english ? 1 : 0] ?? key;

export default function ExpensesVendorsManagement() {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = tr(english);
  const [storeId, setStoreId] = useState('');
  const [section, setSection] = useState('invoices');
  const [search, setSearch] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(null);
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    fetchExpenseVendorLedger(storeId || null, { signal: controller.signal })
      .then((result) => {
        setData(result);
        setIsLoading(false);
      })
      .catch((loadError) => {
        if (loadError?.name === 'AbortError') return;
        console.error('ExpensesVendorsManagement.load: ledger request failed', {
          storeId: storeId || null,
          status: loadError?.status,
          message: loadError?.message,
        });
        setError(loadError);
        setIsLoading(false);
      });
    return () => controller.abort();
  }, [storeId, refreshVersion]);

  const invoices = data?.invoices ?? EMPTY_LIST;
  const expenses = useMemo(() => (data?.expenses ?? EMPTY_LIST).map(expense => ({
    ...expense, displayDescription: expenseDescription(expense, english),
  })), [data?.expenses, english]);
  const movements = data?.treasury_movements ?? EMPTY_LIST;
  const vendors = data?.vendors ?? EMPTY_LIST;
  const storeById = useMemo(() => new Map((data?.stores ?? EMPTY_LIST).map((store) => [store.id, store])), [data?.stores]);
  const expenseById = useMemo(() => new Map(expenses.map((expense) => [expense.id, expense])), [expenses]);
  const invoiceByPaymentId = useMemo(() => {
    const index = new Map();
    for (const invoice of invoices) {
      for (const payment of invoice.payments ?? EMPTY_LIST) index.set(payment.id, invoice);
    }
    return index;
  }, [invoices]);
  const needle = search.trim().toLocaleLowerCase();
  const filteredInvoices = useMemo(() => invoices.filter((invoice) =>
    !needle || `${invoice.invoice_number} ${invoice.vendor.name} ${storeDisplayName(invoice.store, english)}`.toLocaleLowerCase().includes(needle)), [invoices, needle, english]);
  const filteredExpenses = useMemo(() => expenses.filter((expense) =>
    !needle || `${expense.expense_number} ${expense.displayDescription} ${storeDisplayName(expense.store, english)}`.toLocaleLowerCase().includes(needle)), [expenses, needle, english]);
  const filteredVendors = useMemo(() => vendors.filter((vendor) =>
    !needle || vendor.name.toLocaleLowerCase().includes(needle)), [vendors, needle]);
  const selectedInvoice = filteredInvoices.find((invoice) => invoice.id === selectedInvoiceId) || filteredInvoices[0] || null;

  function openDialog(kind, record) {
    setNotice(null);
    setFormError('');
    setDialog({ kind, record });
    if (kind === 'payment') setForm({ amount: record.amount, note: record.note || '', reason: '' });
    else if (kind === 'note') setForm({ body: record.body, reason: '' });
  }

  function closeDialog() {
    if (isSaving) return;
    setDialog(null);
    setForm({});
    setFormError('');
  }

  function setField(name, value) {
    setForm((previous) => ({ ...previous, [name]: value }));
    setFormError('');
  }

  async function submitCorrection(event) {
    event.preventDefault();
    if (!dialog || isSaving) return;
    setIsSaving(true);
    setFormError('');

    try {
      if (dialog.kind === 'payment') {
        await correctVendorPayment(dialog.record.id, {
          amount: Number(form.amount),
          note: form.note.trim() || null,
          reason: form.reason.trim(),
        });
      } else if (dialog.kind === 'note') {
        await correctVendorNote(dialog.record.id, {
          body: form.body.trim(),
          reason: form.reason.trim(),
        });
      }
      setDialog(null);
      setForm({});
      setNotice(['سُجل التصحيح مع حفظ القيم السابقة وتاريخ الحركة الأصلي.', 'Correction saved. The previous values and the original date are kept.']);
      setRefreshVersion((version) => version + 1);
    } catch (saveError) {
      console.error('ExpensesVendorsManagement.submitCorrection: correction failed', {
        kind: dialog.kind,
        entryId: dialog.record.id,
        status: saveError?.status,
        message: saveError?.message,
      });
      setFormError(describeApiError(saveError, t('تعذر حفظ التصحيح. راجع الحقول ثم أعد المحاولة.', 'The correction could not be saved. Review the fields and try again.')));
    } finally {
      setIsSaving(false);
    }
  }

  const pageLabel = section === 'expenses' ? t('المصروفات المسجلة', 'Recorded expenses')
    : t(...SECTIONS.find(({ id }) => id === section).label);

  return (
    <div className={`${styles.page} staff-surface`}>
      <header className={styles.pageHeader} data-approved-theme="">
        <div className={styles.titleBlock}>
          <span className={styles.titleIcon}><ReceiptText size={24} aria-hidden="true" /></span>
          <div>
            <h1>{t('مراجعة المصروفات والتجار', 'Expenses and vendors')}</h1>
            <p>{t('راجع التزامات كل فرع وصحح القيود مع سبب واضح وسجل دائم.', 'Review what each branch owes and correct entries with a clear reason and a permanent record.')}</p>
          </div>
        </div>
        <label className={styles.storeFilter}>
          <span>{t('الفرع', 'Branch')}</span>
          <select name="store_id" aria-label={t('الفرع', 'Branch')} value={storeId} onChange={(event) => setStoreId(event.target.value)}>
            <option value="">{t('كل الفروع', 'All branches')}</option>
            {(data?.stores || []).map((store) => <option key={store.id} value={store.id}>{storeDisplayName(store, english)}</option>)}
          </select>
        </label>
      </header>

      <div className={styles.scopeNotice} data-approved-theme="">
        <CircleAlert size={17} aria-hidden="true" />
        <span>{t(
          'تظهر القيود عبر الفروع. التصحيح يسجل الفاعل والسبب والقيم قبل وبعد. إلغاء مصروف المندوب يعكس الخصم من الخزينة.',
          'Corrections record who made the change, why, and the previous and new values. Voiding a courier expense reverses the treasury debit.',
        )}</span>
      </div>

      {notice ? <div className={styles.notice} role="status">{t(...notice)}</div> : null}
      {error ? (
        <div className={styles.errorBox} role="alert">
          <span>{describeApiError(error, t('تعذر تحميل سجل المصروفات وفواتير التجار.', 'Expenses and vendor invoices could not be loaded.'), preferences.language)}</span>
          <Button variant="outline" size="sm" onClick={() => setRefreshVersion((version) => version + 1)}>{t('إعادة المحاولة', 'Try again')}</Button>
        </div>
      ) : null}

      <section className={styles.metrics} data-approved-theme="" aria-label={t('ملخص فواتير التجار والمصروفات', 'Vendor invoice and expense summary')}>
        <Metric label={t('مستحق عبر الفروع', 'Due across branches')} value={data?.totals?.vendor_outstanding} note={t('الرصيد المتبقي على الفواتير', 'Remaining invoice balance')} tone="gold" />
        <Metric label={t('مدفوع للتجار', 'Paid to vendors')} value={data?.totals?.vendor_paid} note={t('إجمالي النقد المدفوع', 'Total cash paid')} />
        <Metric label={t('مصروفات الفروع', 'Branch expenses')} value={data?.totals?.expenses_paid} note={t('المبالغ المدفوعة من الصناديق', 'Amounts paid from the tills')} />
        <div className={styles.metricCard}>
          <span>{t('نطاق العرض', 'Showing')}</span>
          <strong>{storeId ? <bdi>{storeDisplayName(storeById.get(Number(storeId)), english)}</bdi> : t('كل الفروع', 'All branches')}</strong>
          <small>{t(`${toLatinNum(data?.stores?.length || 0)} فروع في السجل`, `Branches on record: ${data?.stores?.length || 0}`)}</small>
        </div>
      </section>

      <nav className={styles.sectionTabs} role="tablist" aria-label={t('أقسام سجل المصروفات والتجار', 'Expense and vendor sections')}>
        {SECTIONS.map(({ id, label, icon: Icon }) => {
          const count = id === 'invoices' ? invoices.length : id === 'expenses' ? expenses.length : id === 'vendors' ? vendors.length : null;
          return (
            <button key={id} type="button" role="tab" aria-selected={section === id} className={section === id ? styles.activeTab : ''} onClick={() => setSection(id)}>
              <Icon size={17} aria-hidden="true" />
              <span>{t(...label)}</span>
              {count !== null ? <small>{toLatinNum(count)}</small> : null}
            </button>
          );
        })}
      </nav>

      <section className={styles.workspace} role="tabpanel" aria-label={pageLabel}
        data-approved-theme={section === 'expenses' || section === 'treasury' ? '' : undefined}>
        <div className={styles.workspaceHeader}>
          <div>
            <h2>{pageLabel}</h2>
            <p>{section === 'invoices'
              ? t('تظهر الالتزامات والدفعات والملاحظات لكل فرع.', 'What each branch owes, with its payments and notes.')
              : section === 'treasury'
                ? t('تصحيحات المبالغ تحدث الحركة الأصلية وتحافظ على تاريخ الدفع.', 'Amount corrections update the original movement and keep its payment date.')
                : t('استخدم البحث للوصول إلى السجل المطلوب.', 'Use search to find a record.')}</p>
          </div>
          <label className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <span className={styles.srOnly}>{t('بحث في السجلات', 'Search records')}</span>
            <input name="search" autoComplete="off" dir="auto" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('ابحث باسم التاجر أو الفرع أو رقم القيد…', 'Search by vendor, branch or entry number…')} />
          </label>
        </div>

        {isLoading && !data ? <LoadingState english={english} /> : null}
        {section === 'invoices' && !isLoading ? filteredInvoices.length ? (
          <div className={styles.splitView}>
            <div className={styles.invoiceList} aria-label={t('قائمة فواتير التجار', 'Vendor invoice list')}>
              <div className={styles.listHeading}>{t('الفواتير', 'Invoices')} <span>{toLatinNum(filteredInvoices.length)}</span></div>
              {filteredInvoices.map((invoice) => (
                <button key={invoice.id} type="button" aria-label={t(`فتح فاتورة ${invoice.vendor.name} ${invoice.store.name}`, `Open invoice from ${invoice.vendor.name}, ${storeDisplayName(invoice.store, true)}`)} aria-pressed={selectedInvoice?.id === invoice.id} className={selectedInvoice?.id === invoice.id ? styles.selectedInvoice : ''} onClick={() => setSelectedInvoiceId(invoice.id)}>
                  <span className={`${styles.status} ${styles[invoice.status]}`}>{labelOf(STATUS_LABELS, invoice.status, english)}</span>
                  <b><bdi>{invoice.vendor.name}</bdi></b>
                  <small><bdi dir="ltr">{invoice.invoice_number}</bdi> · <bdi>{storeDisplayName(invoice.store, english)}</bdi></small>
                  <strong>{formatCurrency(invoice.remaining_amount)}</strong>
                </button>
              ))}
            </div>
            <InvoiceDetails invoice={selectedInvoice} onCorrect={openDialog} english={english} />
          </div>
        ) : <EmptyState title={t('لا توجد فواتير مطابقة', 'No matching invoices')} description={t('غيّر البحث أو اختر كل الفروع.', 'Change the search or choose all branches.')} /> : null}

        {section === 'expenses' && !isLoading ? filteredExpenses.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>{t('تفاصيل المصروف', 'Expense')}</th><th>{t('الفرع', 'Branch')}</th><th>{t('تاريخ الدفع', 'Paid on')}</th><th>{t('المبلغ المدفوع', 'Amount paid')}</th><th>{t('التصحيح', 'Correction')}</th></tr></thead>
              <tbody>{filteredExpenses.map((expense) => (
                <tr key={expense.id}>
                  <td><b><bdi>{expense.displayDescription}</bdi></b><small><bdi dir="ltr">{expense.expense_number}</bdi> · {labelOf(CATEGORY_LABELS, expense.category, english)}</small><AuditTrail entries={expense.corrections} type="expense" orderNumber={expense.order_number} /></td>
                  <td><bdi>{storeDisplayName(expense.store, english)}</bdi></td>
                  <td><bdi>{dateLabel(expense.paid_at, english)}</bdi></td>
                  <td className={styles.moneyCell}>{formatCurrency(expense.amount)}</td>
                  <td><Button size="sm" variant="outline" aria-label={t('تصحيح المصروف', 'Correct expense')} onClick={() => openDialog('expense', expense)}>{t('تصحيح', 'Correct')}</Button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState title={t('لا توجد مصروفات مطابقة', 'No matching expenses')} description={t('غيّر البحث أو اختر كل الفروع.', 'Change the search or choose all branches.')} /> : null}

        {section === 'treasury' && !isLoading ? movements.length ? (
          <div className={styles.treasurySection}>
            <div className={styles.treasurySummary}><WalletCards size={20} /><div><span>{t('إجمالي الخروج النقدي الظاهر', 'Total cash out shown')}</span><strong>{formatCurrency(movements.reduce((total, movement) => total + Math.abs(Number(movement.signed_amount)), 0))}</strong><small>{t('1 حركة فقط لكل قيد، وتاريخ الدفع محفوظ بعد التصحيح.', 'One movement per entry. The payment date is kept after a correction.')}</small></div></div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>{t('الحركة', 'Movement')}</th><th>{t('الفرع', 'Branch')}</th><th>{t('التاريخ الفعلي', 'Date')}</th><th>{t('المبلغ الخارج', 'Cash out')}</th></tr></thead>
                <tbody>{movements.map((movement) => {
                  const expense = movement.source_type === 'store_expense' ? expenseById.get(movement.source_id) : null;
                  const paymentInvoice = movement.source_type === 'vendor_invoice_payment' ? invoiceByPaymentId.get(movement.source_id) : null;
                  return (
                    <tr key={movement.id}>
                      <td><b>{expense ? t('مصروف', 'Expense') : t('دفعة تاجر', 'Vendor payment')}</b><small>{expense?.description ? <bdi>{expense.displayDescription}</bdi> : <><bdi dir="ltr">{paymentInvoice?.invoice_number || '—'}</bdi> · <bdi>{paymentInvoice?.vendor?.name || t('تاجر', 'Vendor')}</bdi></>}</small></td>
                      <td><bdi>{storeDisplayName(storeById.get(movement.store_id), english) || '—'}</bdi></td>
                      <td><bdi>{dateLabel(movement.posted_at, english)}</bdi></td>
                      <td className={styles.moneyCell}>{formatCurrency(Math.abs(movement.signed_amount))}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          </div>
        ) : <EmptyState title={t('لا توجد حركات خروج نقدي', 'No cash out')} description={t('تظهر دفعات التجار والمصروفات المدفوعة فقط.', 'Only vendor payments and paid expenses appear here.')} /> : null}

        {section === 'vendors' && !isLoading ? filteredVendors.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>{t('التاجر', 'Vendor')}</th><th>{t('الفواتير', 'Invoices')}</th><th>{t('الفروع المرتبطة', 'Branches')}</th><th>{t('مدفوع', 'Paid')}</th><th>{t('مستحق', 'Due')}</th></tr></thead>
              <tbody>{filteredVendors.map((vendor) => (
                <tr key={vendor.id}>
                  <td><b><bdi>{vendor.name}</bdi></b></td>
                  <td>{toLatinNum(vendor.invoice_count)}</td>
                  <td>{isolatedList((vendor.store_ids || []).map((id) => storeDisplayName(storeById.get(id), english) || '—'), t('، ', ', '))}</td>
                  <td>{formatCurrency(vendor.paid_amount)}</td>
                  <td className={styles.moneyCell}>{formatCurrency(vendor.outstanding_amount)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState title={t('لا يوجد سجل للتجار', 'No vendors yet')} description={t('لا توجد فواتير ضمن النطاق الحالي.', 'There are no invoices in the current view.')} /> : null}
      </section>

      {dialog?.kind === 'expense' ? (
        <ExpenseCorrectionDialog expense={dialog.record} onClose={closeDialog}
          categories={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label: t(...label) }))}
          onSaved={() => {
            closeDialog();
            setNotice(['سُجل تصحيح المصروف.', 'Expense correction saved.']);
            setRefreshVersion(version => version + 1);
          }} />
      ) : (
        <CorrectionDialog dialog={dialog} form={form} formError={formError} isSaving={isSaving} onClose={closeDialog} onSubmit={submitCorrection} onChange={setField} english={english} />
      )}
    </div>
  );
}

function Metric({ label, value, note, tone }) {
  return <div className={`${styles.metricCard} ${tone === 'gold' ? styles.metricAccent : ''}`}><span>{label}</span><strong>{formatCurrency(value ?? 0)}</strong><small>{note}</small></div>;
}

function InvoiceDetails({ invoice, onCorrect, english }) {
  const t = tr(english);
  if (!invoice) return <EmptyState title={t('اختر فاتورة', 'Choose an invoice')} description={t('حدد فاتورة لمراجعة قيودها وتصحيحها.', 'Select an invoice to review and correct its entries.')} />;
  const entries = [
    ...(invoice.payments || []).map((entry) => ({ ...entry, kind: 'payment', date: entry.created_at || entry.paid_at })),
    ...(invoice.notes || []).map((entry) => ({ ...entry, kind: 'note', date: entry.created_at })),
    ...(invoice.discounts || []).map((entry) => ({ ...entry, kind: 'discount', date: entry.created_at })),
  ].sort((left, right) => new Date(right.date || 0) - new Date(left.date || 0));

  return (
    <article className={styles.invoiceDetails}>
      <header className={styles.invoiceHeader}>
        <div><span><bdi dir="ltr">{invoice.invoice_number}</bdi> · <bdi>{storeDisplayName(invoice.store, english)}</bdi></span><h3><bdi>{invoice.vendor.name}</bdi></h3><small>{t('استلام البضاعة:', 'Goods received:')} <bdi>{dateLabel(invoice.received_at, english)}</bdi></small></div>
        <span className={`${styles.status} ${styles[invoice.status]}`}>{labelOf(STATUS_LABELS, invoice.status, english)}</span>
      </header>
      {invoice.hold_reason ? <div className={styles.holdReason}>{t('سبب التعليق:', 'Hold reason:')} <bdi>{invoice.hold_reason}</bdi></div> : null}
      <div className={styles.balanceGrid}>
        <div className={styles.balancePrimary}><span>{t('المتبقي للتاجر', 'Still due')}</span><strong>{formatCurrency(invoice.remaining_amount)}</strong></div>
        <div><span>{t('إجمالي الفاتورة', 'Invoice total')}</span><strong>{formatCurrency(invoice.total_amount)}</strong></div>
        <div><span>{t('مدفوع للتاجر', 'Paid to vendor')}</span><strong>{formatCurrency(invoice.paid_amount)}</strong></div>
        <div><span>{t('الحسم', 'Discount')}</span><strong>{formatCurrency(invoice.discount_amount)}</strong></div>
      </div>
      <div className={styles.ledgerHeading}><div><h4>{t('الدفعات والملاحظات', 'Payments and notes')}</h4><span>{t('تاريخ الدفع والإضافة الأصلي محفوظ.', 'The original payment and entry dates are kept.')}</span></div><span>{toLatinNum(entries.length)}</span></div>
      {entries.length ? <ol className={styles.ledgerList}>{entries.map((entry) => (
        <li key={`${entry.kind}-${entry.id}`}>
          <span className={`${styles.entryDot} ${styles[`${entry.kind}Dot`]}`} aria-hidden="true" />
          <div>
            <b>{entry.kind === 'payment' ? isolateMoney(`${t('دفعة للتاجر', 'Vendor payment')} · ${formatCurrency(entry.amount)}`) : entry.kind === 'discount' ? isolateMoney(`${t('حسم', 'Discount')} · ${formatCurrency(entry.amount)}`) : t('ملاحظة استلام', 'Receipt note')}</b>
            <small><bdi>{dateLabel(entry.date, english)}</bdi>{entry.kind === 'payment' && entry.note ? <> · <bdi>{entry.note}</bdi></> : ''}</small>
            {entry.kind === 'note' ? <p dir="auto">{entry.body}</p> : null}
            {entry.corrections?.length ? <AuditTrail entries={entry.corrections} type={entry.kind} /> : null}
            {entry.kind === 'payment' ? <Button size="sm" variant="outline" onClick={() => onCorrect('payment', entry)}>{t('تصحيح دفعة', 'Correct payment')}</Button> : null}
            {entry.kind === 'note' ? <Button size="sm" variant="outline" onClick={() => onCorrect('note', entry)}>{t('تصحيح ملاحظة', 'Correct note')}</Button> : null}
          </div>
        </li>
      ))}</ol> : <EmptyState title={t('لا توجد دفعات أو ملاحظات', 'No payments or notes')} description={t('لا توجد قيود مرتبطة بالفاتورة بعد.', 'This invoice has no entries yet.')} />}
      <p className={styles.ruleNote}>{t('التصحيح يغيّر القيد الأصلي ويسجل السبب والفاعل والقيم السابقة. لا ينشئ حركة نقدية إضافية.', 'A correction changes the original entry and records the reason, the person and the previous values. It creates no extra cash movement.')}</p>
    </article>
  );
}

function AuditTrail({ entries = EMPTY_LIST, type, orderNumber }) {
  const english = useAuthPreferences().preferences.language === 'en';
  const t = tr(english);
  if (!entries.length) return null;
  const label = (description) => expenseDescription({ order_number: orderNumber, description }, english) || '—';
  const after = t('بعد:', 'after:');
  return <div className={styles.auditTrail} aria-label={t('سجل التصحيحات', 'Correction history')}>
    {entries.map((entry) => (
      <small key={entry.id}>
        <span>{t('تصحيح بواسطة', 'Corrected by')} <bdi>{entry.corrected_by_name || t('مستخدم غير معروف', 'an unknown user')}</bdi> · {t('السبب:', 'Reason:')} <bdi>{entry.reason}</bdi></span>
        {type === 'payment' ? <span className={styles.auditChanges}>
          {t('المبلغ قبل:', 'Amount before:')} <bdi dir="ltr">{formatCurrency(entry.amount_before)}</bdi> · {after} <bdi dir="ltr">{formatCurrency(entry.amount_after)}</bdi>
          {' · '}{t('الملاحظة قبل:', 'Note before:')} <bdi>{entry.note_before || '—'}</bdi> · {after} <bdi>{entry.note_after || '—'}</bdi>
        </span> : null}
        {type === 'note' ? <span className={styles.auditChanges}>
          {t('النص قبل:', 'Text before:')} <bdi>{entry.body_before || '—'}</bdi> · {after} <bdi>{entry.body_after || '—'}</bdi>
        </span> : null}
        {type === 'expense' ? <span className={styles.auditChanges}>
          {t('الوصف قبل:', 'Description before:')} <bdi>{label(entry.description_before)}</bdi> · {after} <bdi>{label(entry.description_after)}</bdi>
          {' · '}{t('التصنيف قبل:', 'Category before:')} {labelOf(CATEGORY_LABELS, entry.category_before, english)} · {after} {labelOf(CATEGORY_LABELS, entry.category_after, english)}
          {' · '}{t('المبلغ قبل:', 'Amount before:')} <bdi dir="ltr">{formatCurrency(entry.amount_before)}</bdi> · {after} <bdi dir="ltr">{formatCurrency(entry.amount_after)}</bdi>
        </span> : null}
        <span className={styles.auditChanges}>{dateLabel(entry.corrected_at, english)}</span>
      </small>
    ))}
  </div>;
}

function CorrectionDialog({ dialog, form, formError, isSaving, onClose, onSubmit, onChange, english }) {
  const t = tr(english);
  const kind = dialog?.kind;
  const title = kind === 'payment' ? t('تصحيح دفعة تاجر', 'Correct vendor payment') : kind === 'note' ? t('تصحيح ملاحظة الفاتورة', 'Correct invoice note') : '';
  const set = (name) => (event) => onChange(name, event.target.value);
  return (
    <Modal
      isOpen={Boolean(dialog)}
      onClose={onClose}
      title={title}
      closeLabel={t('إغلاق', 'Close')}
      size="md"
      closeOnBackdrop={!isSaving}
      footer={dialog ? (
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>{t('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="expense-vendor-correction" loading={isSaving}>{t('حفظ التصحيح', 'Save correction')}</Button>
        </>
      ) : null}
    >
      {dialog ? <form id="expense-vendor-correction" className={styles.form} onSubmit={onSubmit}>
        {kind === 'payment' ? <>
          <InputField label={t('المبلغ المصحح', 'Corrected amount')} type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} required />
          <TextArea label={t('ملاحظة الدفعة المصححة', 'Corrected payment note')} rows={3} maxLength={10000} value={form.note || ''} onChange={set('note')} />
        </> : null}
        {kind === 'note' ? <TextArea label={t('نص الملاحظة المصحح', 'Corrected note')} rows={4} maxLength={10000} value={form.body || ''} onChange={set('body')} required /> : null}
        <TextArea name="reason" label={t('سبب التصحيح', 'Reason for correction')} rows={3} maxLength={10000} value={form.reason || ''} onChange={set('reason')} required />
        <p className={styles.formHint}>{t('سيبقى تاريخ الإدخال أو الدفع الأصلي كما هو، وسيتضمن سجل التدقيق اسم الفاعل والسبب.', 'The original date stays the same. The audit log records your name and reason.')}</p>
        {formError ? <p className={styles.formError} role="alert">{formError}</p> : null}
      </form> : null}
    </Modal>
  );
}

function LoadingState({ english }) {
  return <div className={styles.loading} role="status">{english ? 'Loading records…' : 'جارٍ تحميل السجل…'}</div>;
}
