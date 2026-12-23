import { createElement, useMemo, useRef, useState } from 'react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { isolateMoney } from '../../../shared/inlineValue.jsx';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { countWords } from '../../../shared/countWords.mjs';
import { expenseDescription } from '../../../shared/expenseDescription.mjs';
import { focusFirstInvalid } from '../../../shared/focusFirstInvalid.mjs';
import LoadFailure from '../../../shared/LoadFailure.jsx';
import { isMoneyAmount, moneyAmountMessage } from '../../../shared/moneyAmount.mjs';
import { tr } from '../../../shared/reports/reportFormat.js';
import { dateTimeText } from '../../../shared/staffDateTime.mjs';
import { storeDisplayName } from '../../../shared/storeDisplayName.mjs';
import look from '../../../shared/tabLook.module.css';
import { useUnsavedChanges } from '../../../shared/unsavedChanges.js';
import { useTabKeys } from '../../../shared/useTabKeys.js';
import { discountAboveDueMessage, isAboveDue, paymentReasonMessage, stillDueHint } from '../../../shared/vendorInvoiceDue.mjs';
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
import { formatCurrency, formatDate, toLatinNum } from '../utils/formatters.js';
import '../../../shared/staffSurface.css';
import styles from './ExpensesVendorsPage.module.css';
import { draftChanged } from '../../../shared/draftChanged.mjs';

const SECTIONS = [
  { id: 'invoices', label: ['فواتير التجار', 'Vendor invoices'], icon: ReceiptText },
  { id: 'expenses', label: ['المصاريف', 'Expenses'], icon: Banknote },
  { id: 'treasury', label: ['حركة الخزينة', 'Treasury movements'], icon: WalletCards },
  { id: 'vendors', label: ['سجل التجار', 'Vendors'], icon: Boxes },
];

const STATUS_LABELS = { open: ['جارية', 'Open'], on_hold: ['معلّقة', 'On hold'], closed: ['مغلقة', 'Closed'] };
const STATUS_CLASSES = { open: 'open', on_hold: 'hold', closed: 'closed' };
const CATEGORY_LABELS = {
  supplies: ['مستلزمات', 'Supplies'],
  staff: ['موظفون', 'Staff'],
  transport: ['نقل', 'Transport'],
  misc: ['متفرقات', 'Other'],
};
// The fields each dialog needs. The expense category starts empty for the branch and the online
// manager alike (owner decision 16.13): the manager chooses one, so nothing is filed under
// «مستلزمات» by mistake.
const REQUIRED_FIELDS = {
  invoice: ['vendor_name', 'total_amount'],
  expense: ['description', 'category', 'amount'],
  payment: ['amount'],
  note: ['body'],
  discount: ['amount', 'reason'],
  on_hold: ['hold_reason'],
};
const AMOUNTS = ['amount', 'total_amount'];
const REQUIRED_MESSAGES = {
  vendor_name: ['أدخل اسم التاجر.', 'Enter the vendor name.'],
  description: ['أدخل وصف المصروف.', 'Enter the expense description.'],
  category: ['اختر تصنيف المصروف.', 'Select an expense category.'],
  body: ['أدخل نص الملاحظة.', 'Enter the note.'],
  reason: ['أدخل سبب الحسم.', 'Enter the discount reason.'],
  hold_reason: ['أدخل سبب التعليق.', 'Enter the hold reason.'],
};
const STATUS_FILTERS = { all: ['الكل', 'All'], ...STATUS_LABELS };
const EMPTY_LIST = Object.freeze([]);
const panelId = (id) => `expenses-panel-${id}`;

const labelOf = (labels, key, english) => labels[key]?.[english ? 1 : 0] ?? key;

function newRequestKey() {
  return globalThis.crypto.randomUUID();
}

export default function ExpensesVendorsPage({ navigationOptions, onFilterChange }) {
  const { request } = useStoreManager();
  const { data: loaded, error, refresh } = useStoreResource('expensesVendors');
  // Null until the records are known: the page then shows dashes, not zeros.
  const data = error ? null : loaded;
  const { showToast } = useToast();
  const english = useAuthPreferences().preferences.language === 'en';
  const t = tr(english);
  // An unknown section or status in the address opens the first one.
  const section = SECTIONS.some(({ id }) => id === navigationOptions.section) ? navigationOptions.section : SECTIONS[0].id;
  const statusFilter = Object.hasOwn(STATUS_LABELS, navigationOptions.status ?? '') ? navigationOptions.status : 'all';
  const { listProps, tabProps } = useTabKeys({
    active: section,
    onSelect: (id) => onFilterChange({ section: id === SECTIONS[0].id ? undefined : id }),
    panelId,
  });
  const search = navigationOptions.q ?? '';
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [openedForm, setOpenedForm] = useState({});
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const [wrongFields, setWrongFields] = useState(EMPTY_LIST);
  const [isSaving, setIsSaving] = useState(false);
  // The balance the server refused an amount against: someone else recorded an entry since this page loaded.
  const [refusedDue, setRefusedDue] = useState(null);
  const formRef = useRef(null);
  const edited = draftChanged(form, openedForm);
  const { requestClose, closeSaved } = useUnsavedChanges(edited, closeDialog);

  const invoices = data?.invoices ?? EMPTY_LIST;
  const expenses = useMemo(() => (data?.expenses ?? EMPTY_LIST).map(expense => ({
    ...expense, displayDescription: expenseDescription(expense, english),
  })), [data?.expenses, english]);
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
  const due = refusedDue ?? selectedInvoice?.remaining_amount ?? 0;
  const needsReason = dialog === 'payment' && isAboveDue(form.amount, due);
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
    setOpenedForm(defaults);
    setForm(defaults);
  }

  function closeDialog() {
    setDialog(null);
    setForm({});
    setFormError('');
    setWrongFields(EMPTY_LIST);
    if (refusedDue !== null) {
      setRefusedDue(null);
      refresh();
    }
  }

  function markWrong(names) {
    setWrongFields(names);
    focusFirstInvalid(formRef);
  }

  function setField(name, value) {
    setForm((previous) => ({ ...previous, [name]: value }));
    setFormError('');
    setWrongFields((previous) => previous.filter((wrong) => wrong !== name));
  }

  async function saveDialog(event) {
    event.preventDefault();
    if (!dialog || isSaving) return;
    const required = needsReason ? [...REQUIRED_FIELDS.payment, 'note'] : REQUIRED_FIELDS[form.status ?? dialog] ?? EMPTY_LIST;
    const limits = dialog === 'discount' ? { max: due } : undefined;
    const wrong = required.filter((name) => (AMOUNTS.includes(name) ? !isMoneyAmount(form[name], limits) : !form[name]?.trim()));
    if (wrong.length) {
      markWrong(wrong);
      return;
    }
    setIsSaving(true);
    setFormError('');

    try {
      let savedSection = section;
      if (dialog === 'invoice') {
        const result = await request('createVendorInvoice', {
          request_key: newRequestKey(),
          vendor_name: form.vendor_name.trim(),
          total_amount: Number(form.total_amount),
          received_note: form.received_note?.trim() || null,
        });
        setSelectedInvoiceId(result.invoice.id);
        savedSection = 'invoices';
        showToast({ message: t('سُجلت الفاتورة عند استلام البضاعة.', 'Invoice recorded on receipt of the goods.'), type: 'success' });
      } else if (dialog === 'expense') {
        await request('createExpense', {
          request_key: newRequestKey(),
          description: form.description.trim(),
          category: form.category,
          amount: Number(form.amount),
        });
        savedSection = 'expenses';
        showToast({ message: t('سُجل المصروف وخروجه النقدي في الخزينة.', 'Expense and its cash out recorded in the treasury.'), type: 'success' });
      } else if (dialog === 'payment' && selectedInvoice) {
        await request('createVendorPayment', selectedInvoice.id, {
          request_key: newRequestKey(),
          amount: Number(form.amount),
          note: form.note?.trim() || null,
        });
        showToast({ message: t('سُجلت الدفعة وحركة الخزينة مرة واحدة.', 'Payment and its treasury movement recorded.'), type: 'success' });
      } else if (dialog === 'note' && selectedInvoice) {
        await request('createVendorNote', selectedInvoice.id, {
          request_key: newRequestKey(),
          body: form.body.trim(),
        });
        showToast({ message: t('أُضيفت الملاحظة إلى الفاتورة.', 'Note added to the invoice.'), type: 'success' });
      } else if (dialog === 'discount' && selectedInvoice) {
        await request('createVendorDiscount', selectedInvoice.id, {
          request_key: newRequestKey(),
          amount: Number(form.amount),
          reason: form.reason.trim(),
        });
        showToast({ message: t('خُفّض المستحق من دون حركة نقدية.', 'Balance reduced with no cash movement.'), type: 'success' });
      } else if (dialog === 'status' && selectedInvoice) {
        await request('updateVendorInvoiceStatus', selectedInvoice.id, {
          status: form.status,
          hold_reason: form.status === 'on_hold' ? form.hold_reason.trim() : null,
        });
        showToast({ message: t('حُدّثت حالة الفاتورة.', 'Invoice status updated.'), type: 'success' });
      }

      closeSaved();
      if (savedSection !== section) onFilterChange({ section: savedSection === SECTIONS[0].id ? undefined : savedSection });
      // Closing after a refused amount has already refreshed.
      if (refusedDue === null) refresh();
    } catch (saveError) {
      console.error('ExpensesVendorsPage.saveDialog: ledger write failed', {
        action: dialog,
        invoiceId: selectedInvoice?.id,
        status: saveError?.status,
        message: saveError?.message,
      });
      const refusal = saveError?.status === 422 ? saveError.body : null;
      const rejected = required.filter((name) => refusal?.errors?.[name]);
      if (refusal?.amount_due !== undefined) {
        setRefusedDue(refusal.amount_due);
        // The note was optional until this refusal, so `required` may lack it.
        if (refusal.errors.note && !rejected.includes('note')) rejected.push('note');
      }
      if (rejected.length) markWrong(rejected);
      else setFormError(saveError?.status === 422
        ? t('راجع الحقول المطلوبة والمبالغ ثم أعد المحاولة.', 'Review the required fields and amounts, then try again.')
        : saveError?.status === 409
          ? t('لا يمكن تعديل الفاتورة المغلقة. أعد فتحها أولاً.', 'A closed invoice cannot be changed. Reopen it first.')
          : t('تعذّر حفظ التغيير. أعد المحاولة.', 'The change could not be saved. Try again.'));
    } finally {
      setIsSaving(false);
    }
  }

  const headline = section === 'expenses' ? t('المصاريف المسجلة', 'Recorded expenses')
    : t(...SECTIONS.find(({ id }) => id === section).label);

  return (
    <div className={`${styles.page} staff-surface`}>
      <header className={styles.pageHeader} data-approved-theme="">
        <div className={styles.titleBlock}>
          <span className={styles.titleIcon}><ReceiptText size={24} aria-hidden="true" /></span>
          <div>
            <h1>{t('المصاريف وفواتير التجار', 'Expenses and vendor invoices')}</h1>
            <p>{t('تابع مشتريات الفرع ومستحقات التجار وحركات الخزينة.', 'Follow branch purchases, vendor balances and treasury movements.')}</p>
          </div>
        </div>
        <div className={styles.primaryActions}>
          <Button variant="outline" icon={Banknote} onClick={() => openDialog('expense')}>
            {t('تسجيل مصروف', 'Record expense')}
          </Button>
          <Button icon={FilePlus2} onClick={() => openDialog('invoice')}>
            {t('فاتورة تاجر جديدة', 'New vendor invoice')}
          </Button>
        </div>
      </header>

      <div className={styles.scopeNotice} data-approved-theme="">
        <CircleAlert size={17} aria-hidden="true" />
        <span>{t('تعرض هذه الصفحة مصاريف وفواتير الفرع المرتبط بحسابك فقط. تصحيح القيود السابقة متاح لمدير المتاجر.', 'This page shows only the expenses and invoices of your own store. The Stores Manager can correct earlier entries.')}</span>
      </div>

      <section className={styles.metrics} data-approved-theme="" aria-label={t('ملخص المصاريف والتجار', 'Expense and vendor summary')}>
        <Metric label={t('مستحق للتجار', 'Due to vendors')} value={data?.totals?.vendor_outstanding} note={t('الرصيد المتبقي على الفواتير', 'Remaining invoice balance')} tone="gold" />
        <Metric label={t('مدفوع للتجار', 'Paid to vendors')} value={data?.totals?.vendor_paid} note={t('إجمالي الدفعات الفعلية', 'Total of actual payments')} />
        <Metric label={t('مصاريف الفرع', 'Store expenses')} value={data?.totals?.expenses_paid} note={t('المبالغ المدفوعة من الصندوق', 'Amounts paid from the till')} />
        <div className={styles.metricCard}>
          <span>{t('نطاق العرض', 'Showing')}</span>
          <strong>{data?.stores?.[0]?.name ? <bdi>{storeDisplayName(data.stores[0], english)}</bdi> : t('فرعي', 'My store')}</strong>
          <small>{t('بيانات المتجر المرتبط بحسابك', 'The store linked to your account')}</small>
        </div>
      </section>

      <div {...listProps} className={styles.sectionTabs} aria-label={t('أقسام المصاريف والتجار', 'Expense and vendor sections')}>
        {SECTIONS.map(({ id, label, icon }) => {
          const count = id === 'invoices' ? invoices.length : id === 'expenses' ? expenses.length : id === 'vendors' ? vendors.length : null;
          return (
            <button key={id} {...tabProps(id)} className={`${look.sectionTab} ${styles.sectionTab}`}>
              {createElement(icon, { size: 17, 'aria-hidden': true })}
              <span>{t(...label)}</span>
              {count !== null ? <span className={`${look.count} ${styles.tabCount}`}>{data ? toLatinNum(count) : '—'}</span> : null}
            </button>
          );
        })}
      </div>

      <section id={panelId(section)} className={styles.workspace} role="tabpanel" aria-label={headline}
        data-approved-theme={section === 'expenses' || section === 'treasury' ? '' : undefined}>
        <div className={styles.workspaceHeader}>
          <div>
            <h2>{headline}</h2>
            <p>{section === 'invoices'
              ? t('تُسجّل الفاتورة عند استلام البضاعة، والرصيد لا يحدد حالة الإغلاق.', 'Record an invoice when the goods arrive. The balance does not decide whether it is closed.')
              : section === 'treasury'
                ? t('تظهر الدفعات والمصاريف النقدية الفعلية مرة واحدة.', 'Each cash payment and expense appears once.')
                : t('استخدم البحث للوصول إلى سجل الفرع.', 'Use search to find a store record.')}</p>
          </div>
          <label className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <span className={styles.srOnly}>{t('بحث في السجلات', 'Search records')}</span>
            <input type="search" name="search" autoComplete="off" dir="auto" value={search} onChange={(event) => onFilterChange({ q: event.target.value })} placeholder={section === 'invoices' ? t('ابحث باسم التاجر أو رقم الفاتورة…', 'Search by vendor or invoice number…') : t('ابحث في السجلات…', 'Search records…')} />
          </label>
        </div>

        {section === 'invoices' ? (
          <div className={styles.statusFilters} role="group" aria-label={t('تصفية حسب الحالة', 'Filter by status')}>
            {Object.entries(STATUS_FILTERS).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={statusFilter === value} className={`${look.chip} ${styles.statusFilter}`} onClick={() => onFilterChange({ status: value === 'all' ? undefined : value })}>
                {t(...label)} <span className={look.chipCount}>{data ? toLatinNum(value === 'all' ? invoices.length : invoices.filter((invoice) => invoice.status === value).length) : '—'}</span>
              </button>
            ))}
          </div>
        ) : null}

        {error ? (
          <LoadFailure
            inPanel
            compact={Boolean(data)}
            title={t('تعذّر تحميل سجل المصاريف وفواتير التجار', 'Expenses and vendor invoices could not be loaded')}
            cause={apiErrorMessage(error, { lang: english ? 'en' : 'ar' })}
            onRetry={refresh}
          />
        ) : !data ? <LoadingState english={english} /> : null}

        {section === 'invoices' && data ? (
          filteredInvoices.length ? (
              <div className={styles.splitView}>
                <div className={styles.invoiceList} aria-label={t('قائمة الفواتير', 'Invoice list')}>
                  <div className={styles.listHeading}>{t('الفواتير', 'Invoices')} <span>{toLatinNum(filteredInvoices.length)}</span></div>
                  {filteredInvoices.map((invoice) => (
                    <button
                      type="button"
                      key={invoice.id}
                      aria-label={t(`فتح فاتورة ${invoice.vendor.name} ${invoice.invoice_number}`, `Open invoice ${invoice.invoice_number} from ${invoice.vendor.name}`)}
                      aria-pressed={selectedInvoice?.id === invoice.id}
                      className={selectedInvoice?.id === invoice.id ? styles.selectedInvoice : ''}
                      onClick={() => setSelectedInvoiceId(invoice.id)}
                    >
                      <span className={`${styles.status} ${styles[STATUS_CLASSES[invoice.status]]}`}>{labelOf(STATUS_LABELS, invoice.status, english)}</span>
                      <b><bdi>{invoice.vendor.name}</bdi></b>
                      <small><bdi dir="ltr">{invoice.invoice_number}</bdi> · {formatDate(invoice.received_at)}</small>
                      <strong>{formatCurrency(invoice.remaining_amount)}</strong>
                    </button>
                  ))}
                </div>
                <InvoiceDetails invoice={selectedInvoice} onAction={openDialog} english={english} />
              </div>
            ) : <EmptyState title={t('لا توجد فواتير مطابقة', 'No matching invoices')} description={t('سجّل الفاتورة عند استلام البضاعة أو غيّر البحث.', 'Record an invoice when the goods arrive, or change the search.')} />
        ) : null}

        {section === 'expenses' && data ? (
          filteredExpenses.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>{t('تفاصيل المشتريات', 'Purchase')}</th><th>{t('التصنيف', 'Category')}</th><th>{t('تاريخ الدفع', 'Paid on')}</th><th>{t('المبلغ المدفوع', 'Amount paid')}</th></tr></thead>
                <tbody>{filteredExpenses.map((expense) => (
                  <tr key={expense.id}>
                    <td><b><bdi>{expense.displayDescription}</bdi></b><small><bdi dir="ltr">{expense.expense_number}</bdi></small>{expense.corrections?.map((correction) => <small key={correction.id} className={styles.auditNote}>{t('تصحيح:', 'Correction:')} <bdi>{correction.reason}</bdi></small>)}</td>
                    <td>{labelOf(CATEGORY_LABELS, expense.category, english)}</td>
                    <td><bdi>{dateTimeText(expense.paid_at, english)}</bdi></td>
                    <td className={styles.moneyCell}>{formatCurrency(expense.amount)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <EmptyState title={t('لا توجد مصاريف مسجلة', 'No expenses recorded')} description={t('سجّل المبلغ المدفوع وتفاصيل المشتريات في الفرع.', 'Record what the store paid and what it bought.')} />
        ) : null}

        {section === 'treasury' && data ? (
          <>
            <div className={styles.treasurySummary}>
              <div className={`${styles.metricCard} ${styles.metricAccent}`}>
                <span>{t('إجمالي الخروج النقدي الظاهر', 'Total cash out shown')}</span>
                <strong>{formatCurrency(treasuryTotal)}</strong>
                <small>{countWords('recordedMovement', movements.length, english ? 'en' : 'ar')}</small>
              </div>
            </div>
            {movements.length ? (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th>{t('الحركة', 'Movement')}</th><th>{t('المرجع', 'Reference')}</th><th>{t('تاريخ الدفع', 'Paid on')}</th><th>{t('المبلغ الخارج', 'Cash out')}</th></tr></thead>
                  <tbody>{movements.map((movement) => {
                    const expense = movement.source_type === 'store_expense' ? expenseById.get(movement.source_id) : null;
                    const payment = movement.source_type === 'vendor_invoice_payment' ? paymentById.get(movement.source_id) : null;
                    const isExpense = movement.source_type === 'store_expense';
                    return (
                      <tr key={movement.id}>
                        <td><span className={`${styles.movementType} ${isExpense ? styles.expenseType : ''}`}>{isExpense ? t('مصروف', 'Expense') : t('دفعة تاجر', 'Vendor payment')}</span></td>
                        <td>{expense?.description ? <bdi>{expense.displayDescription}</bdi> : <><bdi dir="ltr">{payment?.invoice?.invoice_number || '—'}</bdi> · <bdi>{payment?.invoice?.vendor?.name || t('تاجر', 'Vendor')}</bdi></>}</td>
                        <td><bdi>{dateTimeText(movement.posted_at, english)}</bdi></td>
                        <td className={styles.moneyCell}>{formatCurrency(Math.abs(movement.signed_amount))}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            ) : <EmptyState title={t('لا توجد حركات خروج نقدي', 'No cash out')} description={t('تُسجّل الخزينة الدفعات والمصاريف المدفوعة فقط.', 'The treasury records only payments and paid expenses.')} />}
          </>
        ) : null}

        {section === 'vendors' && data ? (
          visibleVendors.length ? (
            <div className={styles.vendorGroups}>
              {visibleVendors.map((vendor) => (
                <section className={styles.vendorGroup} key={vendor.id} aria-label={t(`فواتير ${vendor.name}`, `Invoices from ${vendor.name}`)}>
                  <div className={styles.vendorHeader}>
                    <h3><bdi>{vendor.name}</bdi></h3>
                    <span>{countWords('invoice', vendor.invoice_count, english ? 'en' : 'ar')} · {t('مدفوع', 'Paid')} <bdi dir="ltr">{formatCurrency(vendor.paid_amount)}</bdi> · {t('مستحق', 'Due')} <bdi dir="ltr">{formatCurrency(vendor.outstanding_amount)}</bdi></span>
                  </div>
                  <div className={styles.invoiceList}>
                    {invoices.filter((invoice) => invoice.vendor.id === vendor.id).map((invoice) => (
                      <button type="button" key={invoice.id} aria-label={t(`فتح فاتورة ${vendor.name} ${invoice.invoice_number}`, `Open invoice ${invoice.invoice_number} from ${vendor.name}`)} onClick={() => {
                        setSelectedInvoiceId(invoice.id);
                        onFilterChange({ q: undefined, section: undefined, status: undefined });
                      }}>
                        <b><bdi dir="ltr">{invoice.invoice_number}</bdi></b>
                        <span className={`${styles.status} ${styles[STATUS_CLASSES[invoice.status]]}`}>{labelOf(STATUS_LABELS, invoice.status, english)}</span>
                        <small>{formatDate(invoice.received_at)} · {t('الإجمالي', 'Total')} <bdi dir="ltr">{formatCurrency(invoice.total_amount)}</bdi> · {t('المدفوع', 'Paid')} <bdi dir="ltr">{formatCurrency(invoice.paid_amount)}</bdi></small>
                        <strong>{t('المتبقي', 'Remaining')} <bdi dir="ltr">{formatCurrency(invoice.remaining_amount)}</bdi></strong>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : <EmptyState title={t('لا يوجد سجل للتجار', 'No vendors yet')} description={t('يظهر التاجر هنا بعد تسجيل أول فاتورة له.', 'A vendor appears here after its first invoice.')} />
        ) : null}
      </section>

      <LedgerDialog
        dialog={dialog}
        form={form}
        due={due}
        needsReason={needsReason}
        formRef={formRef}
        edited={edited}
        formError={formError}
        wrongFields={wrongFields}
        isSaving={isSaving}
        onClose={isSaving ? undefined : requestClose}
        onSave={saveDialog}
        onChange={setField}
        english={english}
      />
    </div>
  );
}

function Metric({ label, value, note, tone }) {
  return (
    <div className={`${styles.metricCard} ${tone === 'gold' ? styles.metricAccent : ''}`}>
      <span>{label}</span>
      <strong>{value == null ? '—' : formatCurrency(value)}</strong>
      <small>{note}</small>
    </div>
  );
}

function InvoiceDetails({ invoice, onAction, english }) {
  const t = tr(english);
  if (!invoice) return <EmptyState title={t('اختر فاتورة', 'Choose an invoice')} description={t('حدد فاتورة من القائمة لعرض تفاصيلها.', 'Select an invoice from the list to see its details.')} />;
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
          <span><bdi dir="ltr">{invoice.invoice_number}</bdi> · {t('استلام', 'Received')} {formatDate(invoice.received_at)}</span>
          <h3><bdi>{invoice.vendor.name}</bdi></h3>
          <small>{t('تاريخ إدخال الفاتورة:', 'Entered on:')} <bdi>{dateTimeText(invoice.created_at, english)}</bdi></small>
        </div>
        <span className={`${styles.status} ${styles[STATUS_CLASSES[invoice.status]]}`}>{labelOf(STATUS_LABELS, invoice.status, english)}</span>
      </header>
      {invoice.hold_reason ? <div className={styles.holdReason}><CircleAlert size={16} />{t('سبب التعليق:', 'Hold reason:')} <bdi>{invoice.hold_reason}</bdi></div> : null}
      <div className={styles.balanceGrid}>
        <div className={styles.balancePrimary} role="group" aria-label={t('المتبقي للتاجر', 'Still due')}><span>{t('المتبقي للتاجر', 'Still due')}</span><strong>{formatCurrency(invoice.remaining_amount)}</strong></div>
        <div role="group" aria-label={t('إجمالي الفاتورة', 'Invoice total')}><span>{t('إجمالي الفاتورة', 'Invoice total')}</span><strong>{formatCurrency(invoice.total_amount)}</strong></div>
        <div role="group" aria-label={t('مدفوع للتاجر', 'Paid to vendor')}><span>{t('مدفوع للتاجر', 'Paid to vendor')}</span><strong>{formatCurrency(invoice.paid_amount)}</strong></div>
        <div role="group" aria-label={t('الحسم', 'Discount')}><span>{t('الحسم', 'Discount')}</span><strong>{formatCurrency(invoice.discount_amount)}</strong></div>
      </div>
      <div className={styles.invoiceActions}>
        <Button size="sm" icon={Banknote} disabled={isClosed} onClick={() => onAction('payment', { amount: '', note: '' })}>{t('تسجيل دفعة', 'Record payment')}</Button>
        <Button size="sm" variant="outline" disabled={isClosed} onClick={() => onAction('note', { body: '' })}>{t('إضافة ملاحظة', 'Add note')}</Button>
        <Button size="sm" variant="outline" disabled={isClosed} onClick={() => onAction('discount', { amount: '', reason: '' })}>{t('تسجيل حسم', 'Record discount')}</Button>
        {isClosed ? (
          <Button size="sm" variant="success" onClick={() => onAction('status', { status: 'open' })}>{t('إعادة فتح الفاتورة', 'Reopen invoice')}</Button>
        ) : invoice.status === 'on_hold' ? (
          <Button size="sm" variant="outline" onClick={() => onAction('status', { status: 'open' })}>{t('متابعة الفاتورة', 'Resume invoice')}</Button>
        ) : (
          <>
            <Button size="sm" variant="outline" onClick={() => onAction('status', { status: 'on_hold', hold_reason: '' })}>{t('تعليق الفاتورة', 'Put on hold')}</Button>
            <Button size="sm" variant="ghost" onClick={() => onAction('status', { status: 'closed' })}>{t('إغلاق الفاتورة', 'Close invoice')}</Button>
          </>
        )}
      </div>
      <div className={styles.ledgerHeading}>
        <div><h4>{t('الدفعات والملاحظات', 'Payments and notes')}</h4><span>{t('يظهر تاريخ إضافة كل قيد، مع حفظ يوم الدفع الفعلي.', 'Each entry shows when it was added. The actual payment day is kept.')}</span></div>
        <span className="centred-digits">{toLatinNum(entries.length)}</span>
      </div>
      {entries.length ? (
        <ol className={styles.ledgerList}>
          {entries.map((entry) => (
            <li key={`${entry.kind}-${entry.id}`}>
              <span className={`${styles.entryDot} ${styles[`${entry.kind}Dot`]}`} aria-hidden="true" />
              <div>
                <b>{entry.kind === 'payment' ? isolateMoney(`${t('دفعة للتاجر', 'Vendor payment')} · ${formatCurrency(entry.amount)}`) : entry.kind === 'discount' ? isolateMoney(`${t('حسم', 'Discount')} · ${formatCurrency(entry.amount)}`) : t('ملاحظة استلام', 'Receipt note')}</b>
                <small><bdi>{dateTimeText(entry.date, english)}</bdi>{entry.kind === 'discount' ? <> · <bdi>{entry.reason}</bdi></> : entry.kind === 'payment' && entry.note ? <> · <bdi>{entry.note}</bdi></> : ''}</small>
                {entry.kind === 'note' ? <p dir="auto">{entry.body}</p> : null}
                {entry.corrections?.map((correction) => (
                  <small className={styles.auditNote} key={correction.id}>{t('تصحيح بواسطة مدير المتاجر:', 'Corrected by the Stores Manager:')} <bdi>{correction.reason}</bdi>{entry.kind === 'note' ? null : <> · <bdi dir="ltr">{formatCurrency(correction.amount_before)}</bdi> {t('←', '→')} <bdi dir="ltr">{formatCurrency(correction.amount_after)}</bdi></>}</small>
                ))}
              </div>
            </li>
          ))}
        </ol>
      ) : <p className={styles.emptyLedger}>{t('لم تُسجّل دفعات أو ملاحظات لهذه الفاتورة بعد.', 'This invoice has no payments or notes yet.')}</p>}
      <p className={styles.ruleNote}>{t('الدفعة فقط تُخرج نقداً من الخزينة. الحسم يخفض المستحق ولا يضيف حركة نقدية. السداد الكامل لا يغلق الفاتورة تلقائياً.', 'Only a payment takes cash out of the treasury. A discount lowers the balance with no cash movement. Paying in full does not close the invoice.')}</p>
    </article>
  );
}

function LedgerDialog({ dialog, form, due, needsReason, formRef, edited, formError, wrongFields, isSaving, onClose, onSave, onChange, english }) {
  const t = tr(english);
  const title = {
    invoice: t('فاتورة تاجر جديدة', 'New vendor invoice'),
    expense: t('تسجيل مصروف', 'Record expense'),
    payment: t('تسجيل دفعة للتاجر', 'Record vendor payment'),
    note: t('إضافة ملاحظة استلام', 'Add receipt note'),
    discount: t('تسجيل حسم', 'Record discount'),
    status: form.status === 'on_hold' ? t('تعليق الفاتورة', 'Put invoice on hold')
      : form.status === 'closed' ? t('إغلاق الفاتورة', 'Close invoice') : t('إعادة فتح الفاتورة', 'Reopen invoice'),
  }[dialog];
  const isOpen = Boolean(dialog);
  const set = (name) => (event) => onChange(name, event.target.value);
  const errorOf = (name) => {
    if (!wrongFields.includes(name)) return undefined;
    if (dialog === 'discount' && name === 'amount' && isAboveDue(form.amount, due)) return isolateMoney(discountAboveDueMessage(english, due));
    if (name === 'note') return isolateMoney(paymentReasonMessage(english, due));
    return AMOUNTS.includes(name) ? moneyAmountMessage(english) : t(...REQUIRED_MESSAGES[name]);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title || ''}
      closeLabel={t('إغلاق', 'Close')}
      size="md"
      closeOnBackdrop={!isSaving}
      footer={dialog ? (
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>{t('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="expenses-vendors-form" loading={isSaving}>
            {{
              invoice: t('حفظ الفاتورة', 'Save invoice'),
              expense: t('حفظ المصروف', 'Save expense'),
              payment: t('حفظ الدفعة', 'Save payment'),
              note: t('حفظ الملاحظة', 'Save note'),
              discount: t('حفظ الحسم', 'Save discount'),
              status: t('تأكيد الحالة', 'Confirm status'),
            }[dialog]}
          </Button>
        </>
      ) : null}
    >
      {dialog ? (
        <form id="expenses-vendors-form" ref={formRef} data-edited={edited} className={styles.form} onSubmit={onSave} noValidate>
          {dialog === 'invoice' ? <>
            <InputField label={t('اسم التاجر', 'Vendor name')} value={form.vendor_name || ''} onChange={set('vendor_name')} error={errorOf('vendor_name')} required maxLength={255} />
            <InputField label={t('إجمالي الفاتورة', 'Invoice total')} type="number" min="0.01" step="0.01" value={form.total_amount || ''} onChange={set('total_amount')} error={errorOf('total_amount')} required />
            <TextArea label={t('ملاحظة الاستلام', 'Receipt note')} rows={3} maxLength={10000} value={form.received_note || ''} onChange={set('received_note')} />
            <p className={styles.formHint}>{t('سجّل الفاتورة عند استلام البضاعة، حتى لو لم تُدفع أي دفعة بعد.', 'Record the invoice when the goods arrive, even before any payment.')}</p>
          </> : null}
          {dialog === 'expense' ? <>
            <InputField label={t('وصف المصروف', 'Expense description')} value={form.description || ''} onChange={set('description')} error={errorOf('description')} required maxLength={255} />
            <SelectField label={t('التصنيف', 'Category')} name="category" placeholder={t('اختر التصنيف', 'Choose a category')} value={form.category || ''} onChange={set('category')} options={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label: t(...label) }))} error={errorOf('category')} required />
            <InputField label={t('المبلغ المدفوع', 'Amount paid')} type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} error={errorOf('amount')} required />
          </> : null}
          {dialog === 'payment' ? <>
            <InputField label={t('مبلغ الدفعة', 'Payment amount')} type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} error={errorOf('amount')} required hint={isolateMoney(stillDueHint(english, due))} />
            <TextArea label={t('ملاحظة الدفعة', 'Payment note')} rows={3} maxLength={10000} value={form.note || ''} onChange={set('note')} error={needsReason ? errorOf('note') : undefined} required={needsReason} hint={needsReason ? isolateMoney(paymentReasonMessage(english, due)) : undefined} />
            <p className={styles.formHint}>{t('تُسجّل الدفعة التي تتجاوز المستحق مع ذكر سببها، مثل إكرامية للتاجر. يظهر الرصيد المتبقي بحد أدنى صفر.', 'A payment above the amount due is recorded with its reason, such as a tip for the vendor. The remaining balance never shows below zero.')}</p>
          </> : null}
          {dialog === 'note' ? <TextArea label={t('ملاحظة الفاتورة', 'Invoice note')} rows={4} maxLength={10000} value={form.body || ''} onChange={set('body')} error={errorOf('body')} required hint={t('يمكن تسجيل استلام جزء من البضاعة هنا دون أثر مالي.', 'You can note a partial delivery here. It changes no amounts.')} /> : null}
          {dialog === 'discount' ? <>
            <InputField label={t('مبلغ الحسم', 'Discount amount')} type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} error={errorOf('amount')} required hint={isolateMoney(stillDueHint(english, due))} />
            <TextArea label={t('سبب الحسم', 'Discount reason')} rows={3} maxLength={10000} value={form.reason || ''} onChange={set('reason')} error={errorOf('reason')} required />
            <p className={styles.formHint}>{t('الحسم يخفض الرصيد المستحق ولا يضيف خروجاً نقدياً.', 'A discount lowers the balance due and adds no cash out.')}</p>
          </> : null}
          {dialog === 'status' ? (
            form.status === 'on_hold' ? <TextArea label={t('سبب التعليق', 'Hold reason')} rows={3} maxLength={10000} value={form.hold_reason || ''} onChange={set('hold_reason')} error={errorOf('hold_reason')} required />
              : <p className={styles.formHint}>{form.status === 'closed' ? t('إغلاق الفاتورة قرار يدوي، ويمكن إعادة فتحها لاحقاً.', 'Closing an invoice is a manual decision. You can reopen it later.') : t('أعد فتح الفاتورة لمتابعة الدفعات أو الملاحظات أو الحسومات.', 'Reopen the invoice to add payments, notes or discounts.')}</p>
          ) : null}
          {formError ? <p className={styles.formError} role="alert">{formError}</p> : null}
        </form>
      ) : null}
    </Modal>
  );
}

function LoadingState({ english }) {
  return <div className={styles.loading} role="status">{english ? 'Loading records…' : 'جارٍ تحميل السجل…'}</div>;
}
