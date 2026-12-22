import { createElement, useMemo, useState } from 'react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { expenseDescription } from '../../../shared/expenseDescription.mjs';
import '../../../shared/approvedRestockTheme.css';
import { Banknote, Boxes, CircleAlert, FilePlus2, ReceiptText, Search, WalletCards } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import InputField from '../components/ui/InputField.jsx';
import Modal from '../components/ui/Modal.jsx';
import SelectField from '../components/ui/SelectField.jsx';
import TextArea from '../components/ui/TextArea.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency, formatDate, formatTime, toLatinNum } from '../utils/formatters.js';
import styles from './ExpensesVendorsPage.module.css';

const SECTIONS = [
  { id: 'invoices', label: 'فواتير التجار', icon: ReceiptText },
  { id: 'expenses', label: 'المصروفات', icon: Banknote },
  { id: 'treasury', label: 'حركة الخزينة', icon: WalletCards },
  { id: 'vendors', label: 'سجل التجار', icon: Boxes },
];

const STATUS_LABELS = { open: 'جارية', on_hold: 'معلّقة', closed: 'مغلقة' };
const STATUS_CLASSES = { open: 'open', on_hold: 'hold', closed: 'closed' };
const CATEGORY_LABELS = {
  supplies: 'مستلزمات',
  staff: 'موظفون',
  transport: 'نقل',
  misc: 'متفرقات',
};
const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }));
// The expense category starts empty for the branch and the online manager alike (owner decision
// 16.13): the manager chooses one, so nothing is filed under «مستلزمات» by mistake.
const CATEGORY_REQUIRED = 'اختر تصنيف المصروف.';
const EMPTY_LIST = Object.freeze([]);

function dateLabel(value) {
  if (!value) return '—';
  return `${formatDate(value)} · ${formatTime(value)}`;
}

function newRequestKey() {
  return globalThis.crypto.randomUUID();
}

export default function ExpensesVendorsPage() {
  const { request } = useStoreManager();
  const { data, error, isLoading, refresh } = useStoreResource('expensesVendors');
  const { showToast } = useToast();
  const [section, setSection] = useState('invoices');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  const invoices = data?.invoices ?? EMPTY_LIST;
  const { preferences } = useAuthPreferences();
  const expenses = useMemo(() => (data?.expenses ?? EMPTY_LIST).map(expense => ({
    ...expense, displayDescription: expenseDescription(expense, preferences.language === 'en'),
  })), [data?.expenses, preferences.language]);
  const movements = data?.treasury_movements ?? EMPTY_LIST;
  const treasuryTotal = movements.reduce((total, movement) => total + Math.abs(Number(movement.signed_amount)), 0);
  const vendors = data?.vendors ?? EMPTY_LIST;
  const expenseById = useMemo(() => new Map(expenses.map((expense) => [expense.id, expense])), [expenses]);
  const paymentById = useMemo(() => new Map(
    invoices.flatMap((invoice) => invoice.payments.map((payment) => [payment.id, { payment, invoice }])),
  ), [invoices]);
  const filteredInvoices = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return invoices.filter((invoice) => {
      const matchesStatus = statusFilter === 'all' || invoice.status === statusFilter;
      const matchesSearch = !needle || `${invoice.invoice_number} ${invoice.vendor.name}`.toLocaleLowerCase().includes(needle);
      return matchesStatus && matchesSearch;
    });
  }, [invoices, search, statusFilter]);
  const selectedInvoice = filteredInvoices.find((invoice) => invoice.id === selectedInvoiceId) || filteredInvoices[0] || null;
  const filteredExpenses = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return expenses.filter((expense) => !needle || `${expense.displayDescription} ${expense.expense_number} ${expense.category}`.toLocaleLowerCase().includes(needle));
  }, [expenses, search]);
  const visibleVendors = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return vendors.filter((vendor) => !needle || vendor.name.toLocaleLowerCase().includes(needle));
  }, [vendors, search]);

  function openDialog(kind, defaults = {}) {
    setDialog(kind);
    setForm(defaults);
    setFormError('');
    setFieldErrors({});
  }

  function closeDialog() {
    if (isSaving) return;
    setDialog(null);
    setForm({});
    setFormError('');
    setFieldErrors({});
  }

  function setField(name, value) {
    setForm((previous) => ({ ...previous, [name]: value }));
    setFormError('');
    setFieldErrors((previous) => (previous[name] ? { ...previous, [name]: '' } : previous));
  }

  // The browser's own check would block the save with its bubble; the field says why under itself instead.
  function markInvalidField(event) {
    if (event.target.name !== 'category') return;
    event.preventDefault();
    setFieldErrors((previous) => ({ ...previous, category: CATEGORY_REQUIRED }));
  }

  async function saveDialog(event) {
    event.preventDefault();
    if (!dialog || isSaving) return;
    if (dialog === 'expense' && !form.category) {
      setFieldErrors((previous) => ({ ...previous, category: CATEGORY_REQUIRED }));
      return;
    }
    setIsSaving(true);
    setFormError('');

    try {
      if (dialog === 'invoice') {
        const result = await request('createVendorInvoice', {
          request_key: newRequestKey(),
          vendor_name: form.vendor_name.trim(),
          total_amount: Number(form.total_amount),
          received_note: form.received_note?.trim() || null,
        });
        setSelectedInvoiceId(result.invoice.id);
        setSection('invoices');
        showToast({ message: 'سُجلت الفاتورة عند استلام البضاعة.', type: 'success' });
      } else if (dialog === 'expense') {
        await request('createExpense', {
          request_key: newRequestKey(),
          description: form.description.trim(),
          category: form.category,
          amount: Number(form.amount),
        });
        setSection('expenses');
        showToast({ message: 'سُجل المصروف وخروجه النقدي في الخزينة.', type: 'success' });
      } else if (dialog === 'payment' && selectedInvoice) {
        await request('createVendorPayment', selectedInvoice.id, {
          request_key: newRequestKey(),
          amount: Number(form.amount),
          note: form.note?.trim() || null,
        });
        showToast({ message: 'سُجلت الدفعة وحركة الخزينة مرة واحدة.', type: 'success' });
      } else if (dialog === 'note' && selectedInvoice) {
        await request('createVendorNote', selectedInvoice.id, {
          request_key: newRequestKey(),
          body: form.body.trim(),
        });
        showToast({ message: 'أُضيفت الملاحظة إلى الفاتورة.', type: 'success' });
      } else if (dialog === 'discount' && selectedInvoice) {
        await request('createVendorDiscount', selectedInvoice.id, {
          request_key: newRequestKey(),
          amount: Number(form.amount),
          reason: form.reason.trim(),
        });
        showToast({ message: 'خُفّض المستحق من دون حركة نقدية.', type: 'success' });
      } else if (dialog === 'status' && selectedInvoice) {
        await request('updateVendorInvoiceStatus', selectedInvoice.id, {
          status: form.status,
          hold_reason: form.status === 'on_hold' ? form.hold_reason.trim() : null,
        });
        showToast({ message: 'حُدّثت حالة الفاتورة.', type: 'success' });
      }

      setDialog(null);
      setForm({});
      refresh();
    } catch (saveError) {
      console.error('ExpensesVendorsPage.saveDialog: ledger write failed', {
        action: dialog,
        invoiceId: selectedInvoice?.id,
        status: saveError?.status,
        message: saveError?.message,
      });
      setFormError(saveError?.status === 422
        ? 'راجع الحقول المطلوبة والمبالغ ثم أعد المحاولة.'
        : saveError?.status === 409
          ? 'لا يمكن تعديل الفاتورة المغلقة. أعد فتحها أولاً.'
          : 'تعذر حفظ التغيير. أعد المحاولة.');
    } finally {
      setIsSaving(false);
    }
  }

  const headline = section === 'invoices' ? 'فواتير التجار'
    : section === 'expenses' ? 'المصروفات المسجلة'
      : section === 'treasury' ? 'حركة الخزينة'
        : 'سجل التجار';

  return (
    <div className={styles.page} dir="rtl">
      <header className={styles.pageHeader} data-approved-theme="">
        <div className={styles.titleBlock}>
          <span className={styles.titleIcon}><ReceiptText size={24} aria-hidden="true" /></span>
          <div>
            <h1>المصاريف وفواتير التجار</h1>
            <p>تابع مشتريات الفرع ومستحقات التجار وحركات الخزينة.</p>
          </div>
        </div>
        <div className={styles.primaryActions}>
          <Button variant="outline" icon={Banknote} onClick={() => openDialog('expense')}>
            تسجيل مصروف
          </Button>
          <Button icon={FilePlus2} onClick={() => openDialog('invoice')}>
            فاتورة تاجر جديدة
          </Button>
        </div>
      </header>

      <div className={styles.scopeNotice} data-approved-theme="">
        <CircleAlert size={17} aria-hidden="true" />
        <span>تعرض هذه الصفحة مصروفات وفواتير الفرع المرتبط بحسابك فقط. تصحيح القيود السابقة متاح لمدير المتاجر.</span>
      </div>

      {error ? (
        <div className={styles.errorBox} role="alert">
          <span>تعذر تحميل سجل المصروفات وفواتير التجار.</span>
          <Button variant="outline" size="sm" onClick={refresh}>إعادة المحاولة</Button>
        </div>
      ) : null}

      <section className={styles.metrics} data-approved-theme="" aria-label="ملخص المصروفات والتجار">
        <Metric label="مستحق للتجار" value={data?.totals?.vendor_outstanding} note="الرصيد المتبقي على الفواتير" tone="gold" />
        <Metric label="مدفوع للتجار" value={data?.totals?.vendor_paid} note="إجمالي الدفعات الفعلية" />
        <Metric label="مصروفات الفرع" value={data?.totals?.expenses_paid} note="المبالغ المدفوعة من الصندوق" />
        <div className={styles.metricCard}>
          <span>نطاق العرض</span>
          <strong>{data?.stores?.[0]?.name ? <bdi>{data.stores[0].name}</bdi> : 'فرعي'}</strong>
          <small>بيانات المتجر المرتبط بحسابك</small>
        </div>
      </section>

      <nav className={styles.sectionTabs} role="tablist" aria-label="أقسام المصروفات والتجار">
        {SECTIONS.map(({ id, label, icon }) => {
          const count = id === 'invoices' ? invoices.length : id === 'expenses' ? expenses.length : id === 'vendors' ? vendors.length : null;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              onClick={() => setSection(id)}
              className={section === id ? styles.activeTab : ''}
            >
              {createElement(icon, { size: 17, 'aria-hidden': true })}
              <span>{label}</span>
              {count !== null ? <small>{toLatinNum(count)}</small> : null}
            </button>
          );
        })}
      </nav>

      <section className={styles.workspace} role="tabpanel" aria-label={headline}
        data-approved-theme={section === 'expenses' || section === 'treasury' ? '' : undefined}>
        <div className={styles.workspaceHeader}>
          <div>
            <h2>{headline}</h2>
            <p>{section === 'invoices' ? 'تُسجّل الفاتورة عند استلام البضاعة، والرصيد لا يحدد حالة الإغلاق.' : section === 'treasury' ? 'تظهر الدفعات والمصروفات النقدية الفعلية مرة واحدة.' : 'استخدم البحث للوصول إلى سجل الفرع.'}</p>
          </div>
          <label className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <span className={styles.srOnly}>بحث في السجلات</span>
            <input name="search" autoComplete="off" dir="auto" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={section === 'invoices' ? 'ابحث باسم التاجر أو رقم الفاتورة…' : 'ابحث في السجلات…'} />
          </label>
        </div>

        {section === 'invoices' ? (
          <>
            <div className={styles.statusFilters} aria-label="تصفية حسب الحالة">
              {[['all', 'الكل'], ['open', 'جارية'], ['on_hold', 'معلّقة'], ['closed', 'مغلقة']].map(([value, label]) => (
                <button key={value} type="button" className={statusFilter === value ? styles.chosenFilter : ''} onClick={() => setStatusFilter(value)}>
                  {label} <span>{toLatinNum(value === 'all' ? invoices.length : invoices.filter((invoice) => invoice.status === value).length)}</span>
                </button>
              ))}
            </div>
            {isLoading && !data ? <LoadingState /> : filteredInvoices.length ? (
              <div className={styles.splitView}>
                <div className={styles.invoiceList} aria-label="قائمة الفواتير">
                  <div className={styles.listHeading}>الفواتير <span>{toLatinNum(filteredInvoices.length)}</span></div>
                  {filteredInvoices.map((invoice) => (
                    <button
                      type="button"
                      key={invoice.id}
                      aria-label={`فتح فاتورة ${invoice.vendor.name} ${invoice.invoice_number}`}
                      aria-pressed={selectedInvoice?.id === invoice.id}
                      className={selectedInvoice?.id === invoice.id ? styles.selectedInvoice : ''}
                      onClick={() => setSelectedInvoiceId(invoice.id)}
                    >
                      <span className={`${styles.status} ${styles[STATUS_CLASSES[invoice.status]]}`}>{STATUS_LABELS[invoice.status] || invoice.status}</span>
                      <b><bdi>{invoice.vendor.name}</bdi></b>
                      <small><bdi dir="ltr">{invoice.invoice_number}</bdi> · {formatDate(invoice.received_at)}</small>
                      <strong>{formatCurrency(invoice.remaining_amount)}</strong>
                    </button>
                  ))}
                </div>
                <InvoiceDetails invoice={selectedInvoice} onAction={openDialog} />
              </div>
            ) : <EmptyState title="لا توجد فواتير مطابقة" description="سجّل الفاتورة عند استلام البضاعة أو غيّر البحث." />}
          </>
        ) : null}

        {section === 'expenses' ? (
          isLoading && !data ? <LoadingState /> : filteredExpenses.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>تفاصيل المشتريات</th><th>التصنيف</th><th>تاريخ الدفع</th><th>المبلغ المدفوع</th></tr></thead>
                <tbody>{filteredExpenses.map((expense) => (
                  <tr key={expense.id}>
                    <td><b><bdi>{expense.displayDescription}</bdi></b><small><bdi dir="ltr">{expense.expense_number}</bdi></small>{expense.corrections?.map((correction) => <small key={correction.id} className={styles.auditNote}>تصحيح: <bdi>{correction.reason}</bdi></small>)}</td>
                    <td>{CATEGORY_LABELS[expense.category] || expense.category}</td>
                    <td><bdi>{dateLabel(expense.paid_at)}</bdi></td>
                    <td className={styles.moneyCell}>{formatCurrency(expense.amount)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <EmptyState title="لا توجد مصروفات مسجلة" description="سجّل المبلغ المدفوع وتفاصيل المشتريات في الفرع." />
        ) : null}

        {section === 'treasury' ? (
          <>
            <div className={styles.treasurySummary}>
              <div className={`${styles.metricCard} ${styles.metricAccent}`}>
                <span>إجمالي الخروج النقدي الظاهر</span>
                <strong>{formatCurrency(treasuryTotal)}</strong>
                <small>{toLatinNum(movements.length)} حركة مسجلة</small>
              </div>
            </div>
            {isLoading && !data ? <LoadingState /> : movements.length ? (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th>الحركة</th><th>المرجع</th><th>تاريخ الدفع</th><th>المبلغ الخارج</th></tr></thead>
                  <tbody>{movements.map((movement) => {
                    const expense = movement.source_type === 'store_expense' ? expenseById.get(movement.source_id) : null;
                    const payment = movement.source_type === 'vendor_invoice_payment' ? paymentById.get(movement.source_id) : null;
                    const isExpense = movement.source_type === 'store_expense';
                    return (
                      <tr key={movement.id}>
                        <td><span className={`${styles.movementType} ${isExpense ? styles.expenseType : ''}`}>{isExpense ? 'مصروف' : 'دفعة تاجر'}</span></td>
                        <td>{expense?.description ? <bdi>{expense.displayDescription}</bdi> : <><bdi dir="ltr">{payment?.invoice?.invoice_number || '—'}</bdi> · <bdi>{payment?.invoice?.vendor?.name || 'تاجر'}</bdi></>}</td>
                        <td><bdi>{dateLabel(movement.posted_at)}</bdi></td>
                        <td className={styles.moneyCell}>{formatCurrency(Math.abs(movement.signed_amount))}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            ) : <EmptyState title="لا توجد حركات خروج نقدي" description="تُسجّل الخزينة الدفعات والمصروفات المدفوعة فقط." />}
          </>
        ) : null}

        {section === 'vendors' ? (
          isLoading && !data ? <LoadingState /> : visibleVendors.length ? (
            <div className={styles.vendorGroups}>
              {visibleVendors.map((vendor) => (
                <section className={styles.vendorGroup} key={vendor.id} aria-label={`فواتير ${vendor.name}`}>
                  <div className={styles.vendorHeader}>
                    <h3><bdi>{vendor.name}</bdi></h3>
                    <span>{toLatinNum(vendor.invoice_count)} فاتورة · مدفوع {formatCurrency(vendor.paid_amount)} · مستحق {formatCurrency(vendor.outstanding_amount)}</span>
                  </div>
                  <div className={styles.invoiceList}>
                    {invoices.filter((invoice) => invoice.vendor.id === vendor.id).map((invoice) => (
                      <button type="button" key={invoice.id} aria-label={`فتح فاتورة ${vendor.name} ${invoice.invoice_number}`} onClick={() => {
                        setSearch('');
                        setStatusFilter('all');
                        setSelectedInvoiceId(invoice.id);
                        setSection('invoices');
                      }}>
                        <b><bdi dir="ltr">{invoice.invoice_number}</bdi></b>
                        <span className={`${styles.status} ${styles[STATUS_CLASSES[invoice.status]]}`}>{STATUS_LABELS[invoice.status] || invoice.status}</span>
                        <small>{formatDate(invoice.received_at)} · الإجمالي {formatCurrency(invoice.total_amount)} · المدفوع {formatCurrency(invoice.paid_amount)}</small>
                        <strong>المتبقي {formatCurrency(invoice.remaining_amount)}</strong>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : <EmptyState title="لا يوجد سجل للتجار" description="يظهر التاجر هنا بعد تسجيل أول فاتورة له." />
        ) : null}
      </section>

      <LedgerDialog
        dialog={dialog}
        form={form}
        formError={formError}
        fieldErrors={fieldErrors}
        onInvalidField={markInvalidField}
        isSaving={isSaving}
        onClose={closeDialog}
        onSave={saveDialog}
        onChange={setField}
      />
    </div>
  );
}

function Metric({ label, value, note, tone }) {
  return (
    <div className={`${styles.metricCard} ${tone === 'gold' ? styles.metricAccent : ''}`}>
      <span>{label}</span>
      <strong>{formatCurrency(value ?? 0)}</strong>
      <small>{note}</small>
    </div>
  );
}

function InvoiceDetails({ invoice, onAction }) {
  if (!invoice) return <EmptyState title="اختر فاتورة" description="حدد فاتورة من القائمة لعرض تفاصيلها." />;
  const isClosed = invoice.status === 'closed';
  const entries = [
    ...(invoice.payments || []).map((entry) => ({ ...entry, kind: 'payment', date: entry.created_at || entry.paid_at })),
    ...(invoice.discounts || []).map((entry) => ({ ...entry, kind: 'discount', date: entry.created_at })),
    ...(invoice.notes || []).map((entry) => ({ ...entry, kind: 'note', date: entry.created_at })),
  ].sort((left, right) => new Date(right.date || 0) - new Date(left.date || 0));

  return (
    <article className={styles.invoiceDetails}>
      <header className={styles.invoiceHeader}>
        <div>
          <span><bdi dir="ltr">{invoice.invoice_number}</bdi> · استلام {formatDate(invoice.received_at)}</span>
          <h3><bdi>{invoice.vendor.name}</bdi></h3>
          <small>تاريخ إدخال الفاتورة: <bdi>{dateLabel(invoice.created_at)}</bdi></small>
        </div>
        <span className={`${styles.status} ${styles[STATUS_CLASSES[invoice.status]]}`}>{STATUS_LABELS[invoice.status] || invoice.status}</span>
      </header>
      {invoice.hold_reason ? <div className={styles.holdReason}><CircleAlert size={16} />سبب التعليق: <bdi>{invoice.hold_reason}</bdi></div> : null}
      <div className={styles.balanceGrid}>
        <div className={styles.balancePrimary} role="group" aria-label="المتبقي للتاجر"><span>المتبقي للتاجر</span><strong>{formatCurrency(invoice.remaining_amount)}</strong></div>
        <div role="group" aria-label="إجمالي الفاتورة"><span>إجمالي الفاتورة</span><strong>{formatCurrency(invoice.total_amount)}</strong></div>
        <div role="group" aria-label="مدفوع للتاجر"><span>مدفوع للتاجر</span><strong>{formatCurrency(invoice.paid_amount)}</strong></div>
        <div role="group" aria-label="الحسم"><span>الحسم</span><strong>{formatCurrency(invoice.discount_amount)}</strong></div>
      </div>
      <div className={styles.invoiceActions}>
        <Button size="sm" icon={Banknote} disabled={isClosed} onClick={() => onAction('payment', { amount: '', note: '' })}>تسجيل دفعة</Button>
        <Button size="sm" variant="outline" disabled={isClosed} onClick={() => onAction('note', { body: '' })}>إضافة ملاحظة</Button>
        <Button size="sm" variant="outline" disabled={isClosed} onClick={() => onAction('discount', { amount: '', reason: '' })}>تسجيل حسم</Button>
        {isClosed ? (
          <Button size="sm" variant="success" onClick={() => onAction('status', { status: 'open' })}>إعادة فتح الفاتورة</Button>
        ) : invoice.status === 'on_hold' ? (
          <Button size="sm" variant="outline" onClick={() => onAction('status', { status: 'open' })}>متابعة الفاتورة</Button>
        ) : (
          <>
            <Button size="sm" variant="outline" onClick={() => onAction('status', { status: 'on_hold', hold_reason: '' })}>تعليق الفاتورة</Button>
            <Button size="sm" variant="ghost" onClick={() => onAction('status', { status: 'closed' })}>إغلاق الفاتورة</Button>
          </>
        )}
      </div>
      <div className={styles.ledgerHeading}>
        <div><h4>الدفعات والملاحظات</h4><span>يظهر تاريخ إضافة كل قيد، مع حفظ يوم الدفع الفعلي.</span></div>
        <span>{toLatinNum(entries.length)}</span>
      </div>
      {entries.length ? (
        <ol className={styles.ledgerList}>
          {entries.map((entry) => (
            <li key={`${entry.kind}-${entry.id}`}>
              <span className={`${styles.entryDot} ${styles[`${entry.kind}Dot`]}`} aria-hidden="true" />
              <div>
                <b>{entry.kind === 'payment' ? `دفعة للتاجر · ${formatCurrency(entry.amount)}` : entry.kind === 'discount' ? `حسم · ${formatCurrency(entry.amount)}` : 'ملاحظة استلام'}</b>
                <small><bdi>{dateLabel(entry.date)}</bdi>{entry.kind === 'discount' ? <> · <bdi>{entry.reason}</bdi></> : entry.kind === 'payment' && entry.note ? <> · <bdi>{entry.note}</bdi></> : ''}</small>
                {entry.kind === 'note' ? <p dir="auto">{entry.body}</p> : null}
                {entry.corrections?.map((correction) => (
                  <small className={styles.auditNote} key={correction.id}>تصحيح بواسطة مدير المتاجر: <bdi>{correction.reason}</bdi> · {formatCurrency(correction.amount_before)} ← {formatCurrency(correction.amount_after)}</small>
                ))}
              </div>
            </li>
          ))}
        </ol>
      ) : <p className={styles.emptyLedger}>لم تُسجّل دفعات أو ملاحظات لهذه الفاتورة بعد.</p>}
      <p className={styles.ruleNote}>الدفعة فقط تُخرج نقداً من الخزينة. الحسم يخفض المستحق ولا يضيف حركة نقدية. السداد الكامل لا يغلق الفاتورة تلقائياً.</p>
    </article>
  );
}

function LedgerDialog({ dialog, form, formError, fieldErrors, isSaving, onClose, onSave, onChange, onInvalidField }) {
  const title = {
    invoice: 'فاتورة تاجر جديدة',
    expense: 'تسجيل مصروف',
    payment: 'تسجيل دفعة للتاجر',
    note: 'إضافة ملاحظة استلام',
    discount: 'تسجيل حسم',
    status: form.status === 'on_hold' ? 'تعليق الفاتورة' : form.status === 'closed' ? 'إغلاق الفاتورة' : 'إعادة فتح الفاتورة',
  }[dialog];
  const isOpen = Boolean(dialog);
  const set = (name) => (event) => onChange(name, event.target.value);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title || ''}
      size="md"
      closeOnBackdrop={!isSaving}
      footer={dialog ? (
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>إلغاء</Button>
          <Button type="submit" form="expenses-vendors-form" loading={isSaving}>
            {dialog === 'invoice' ? 'حفظ الفاتورة' : dialog === 'expense' ? 'حفظ المصروف' : dialog === 'payment' ? 'حفظ الدفعة' : dialog === 'note' ? 'حفظ الملاحظة' : dialog === 'discount' ? 'حفظ الحسم' : 'تأكيد الحالة'}
          </Button>
        </>
      ) : null}
    >
      {dialog ? (
        <form id="expenses-vendors-form" className={styles.form} onSubmit={onSave} onInvalid={onInvalidField}>
          {dialog === 'invoice' ? <>
            <InputField label="اسم التاجر" value={form.vendor_name || ''} onChange={set('vendor_name')} required maxLength={255} />
            <InputField label="إجمالي الفاتورة" type="number" min="0.01" step="0.01" value={form.total_amount || ''} onChange={set('total_amount')} required />
            <TextArea label="ملاحظة الاستلام" rows={3} maxLength={10000} value={form.received_note || ''} onChange={set('received_note')} />
            <p className={styles.formHint}>سجّل الفاتورة عند استلام البضاعة، حتى لو لم تُدفع أي دفعة بعد.</p>
          </> : null}
          {dialog === 'expense' ? <>
            <InputField label="وصف المصروف" value={form.description || ''} onChange={set('description')} required maxLength={255} />
            <SelectField label="التصنيف" name="category" placeholder="اختر التصنيف" value={form.category || ''} onChange={set('category')} options={CATEGORY_OPTIONS} error={fieldErrors.category} required />
            <InputField label="المبلغ المدفوع" type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} required />
          </> : null}
          {dialog === 'payment' ? <>
            <InputField label="مبلغ الدفعة" type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} required />
            <TextArea label="ملاحظة الدفعة" rows={3} maxLength={10000} value={form.note || ''} onChange={set('note')} />
            <p className={styles.formHint}>تُسجّل كل دفعة نقدية حتى إذا تجاوز مجموعها المستحق. يظهر الرصيد المتبقي بحد أدنى صفر.</p>
          </> : null}
          {dialog === 'note' ? <TextArea label="ملاحظة الفاتورة" rows={4} maxLength={10000} value={form.body || ''} onChange={set('body')} required hint="يمكن تسجيل استلام جزء من البضاعة هنا دون أثر مالي." /> : null}
          {dialog === 'discount' ? <>
            <InputField label="مبلغ الحسم" type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} required />
            <TextArea label="سبب الحسم" rows={3} maxLength={10000} value={form.reason || ''} onChange={set('reason')} required />
            <p className={styles.formHint}>الحسم يخفض الرصيد المستحق ولا يضيف خروجاً نقدياً.</p>
          </> : null}
          {dialog === 'status' ? (
            form.status === 'on_hold' ? <TextArea label="سبب التعليق" rows={3} maxLength={10000} value={form.hold_reason || ''} onChange={set('hold_reason')} required />
              : <p className={styles.formHint}>{form.status === 'closed' ? 'إغلاق الفاتورة قرار يدوي، ويمكن إعادة فتحها لاحقاً.' : 'أعد فتح الفاتورة لمتابعة الدفعات أو الملاحظات أو الحسومات.'}</p>
          ) : null}
          {formError ? <p className={styles.formError} role="alert">{formError}</p> : null}
        </form>
      ) : null}
    </Modal>
  );
}

function LoadingState() {
  return <div className={styles.loading} role="status">جارٍ تحميل السجل…</div>;
}
