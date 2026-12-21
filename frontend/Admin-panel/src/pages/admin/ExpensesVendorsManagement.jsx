import { isolatedList } from '../../../../shared/inlineValue.jsx';
import { useEffect, useMemo, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { expenseDescription } from '../../../../shared/expenseDescription.mjs';
import '../../../../shared/approvedRestockTheme.css';
import { Banknote, Boxes, CircleAlert, ReceiptText, Search, WalletCards } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import InputField from '../../components/ui/InputField.jsx';
import Modal from '../../components/ui/Modal.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import TextArea from '../../components/ui/TextArea.jsx';
import { describeApiError, fetchExpenseVendorLedger, correctStoreExpense, correctVendorNote, correctVendorPayment } from '../../api/adminApi.js';
import { formatCurrency, formatDate, formatTime, toLatinNum } from '../../utils/formatters.js';
import styles from './ExpensesVendorsManagement.module.css';

const SECTIONS = [
  { id: 'invoices', label: 'فواتير التجار', icon: ReceiptText },
  { id: 'expenses', label: 'المصروفات', icon: Banknote },
  { id: 'treasury', label: 'حركة الخزينة', icon: WalletCards },
  { id: 'vendors', label: 'سجل التجار', icon: Boxes },
];

const STATUS_LABELS = { open: 'جارية', on_hold: 'معلّقة', closed: 'مغلقة' };
const CATEGORY_LABELS = { supplies: 'مستلزمات', staff: 'موظفون', transport: 'نقل', misc: 'متفرقات' };
const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }));
const EMPTY_LIST = Object.freeze([]);

function dateLabel(value) {
  if (!value) return '—';
  return `${formatDate(value)} · ${formatTime(value)}`;
}

export default function ExpensesVendorsManagement() {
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
  const [notice, setNotice] = useState('');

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
  const { preferences } = useAuthPreferences();
  const expenses = useMemo(() => (data?.expenses ?? EMPTY_LIST).map(expense => ({
    ...expense, displayDescription: expenseDescription(expense, preferences.language === 'en'),
  })), [data?.expenses, preferences.language]);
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
    !needle || `${invoice.invoice_number} ${invoice.vendor.name} ${invoice.store.name}`.toLocaleLowerCase().includes(needle)), [invoices, needle]);
  const filteredExpenses = useMemo(() => expenses.filter((expense) =>
    !needle || `${expense.expense_number} ${expense.displayDescription} ${expense.store.name}`.toLocaleLowerCase().includes(needle)), [expenses, needle]);
  const filteredVendors = useMemo(() => vendors.filter((vendor) =>
    !needle || vendor.name.toLocaleLowerCase().includes(needle)), [vendors, needle]);
  const selectedInvoice = filteredInvoices.find((invoice) => invoice.id === selectedInvoiceId) || filteredInvoices[0] || null;

  function openDialog(kind, record) {
    setNotice('');
    setFormError('');
    setDialog({ kind, record });
    if (kind === 'payment') setForm({ amount: record.amount, note: record.note || '', reason: '' });
    else if (kind === 'note') setForm({ body: record.body, reason: '' });
    else setForm({ description: record.displayDescription, category: record.category, amount: record.amount, reason: '' });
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
      } else {
        const description = form.description.trim();
        await correctStoreExpense(dialog.record.id, {
          // An amount-only correction must not save the localized label as free text.
          description: description === dialog.record.displayDescription ? dialog.record.description : description,
          category: form.category,
          amount: Number(form.amount),
          reason: form.reason.trim(),
        });
      }
      setDialog(null);
      setForm({});
      setNotice('سُجل التصحيح مع حفظ القيم السابقة وتاريخ الحركة الأصلي.');
      setRefreshVersion((version) => version + 1);
    } catch (saveError) {
      console.error('ExpensesVendorsManagement.submitCorrection: correction failed', {
        kind: dialog.kind,
        entryId: dialog.record.id,
        status: saveError?.status,
        message: saveError?.message,
      });
      setFormError(describeApiError(saveError, 'تعذر حفظ التصحيح. راجع الحقول ثم أعد المحاولة.'));
    } finally {
      setIsSaving(false);
    }
  }

  const pageLabel = section === 'invoices' ? 'فواتير التجار'
    : section === 'expenses' ? 'المصروفات المسجلة'
      : section === 'treasury' ? 'حركة الخزينة'
        : 'سجل التجار';

  return (
    <div className={styles.page} dir="rtl">
      <header className={styles.pageHeader} data-approved-theme="">
        <div className={styles.titleBlock}>
          <span className={styles.titleIcon}><ReceiptText size={24} aria-hidden="true" /></span>
          <div>
            <h1>مراجعة المصروفات والتجار</h1>
            <p>راجع التزامات كل فرع وصحح القيود مع سبب واضح وسجل دائم.</p>
          </div>
        </div>
        <label className={styles.storeFilter}>
          <span>الفرع</span>
          <select name="store_id" aria-label="الفرع" value={storeId} onChange={(event) => setStoreId(event.target.value)}>
            <option value="">كل الفروع</option>
            {(data?.stores || []).map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
          </select>
        </label>
      </header>

      <div className={styles.scopeNotice} data-approved-theme="">
        <CircleAlert size={17} aria-hidden="true" />
        <span>تظهر القيود عبر الفروع. التصحيح يسجل الفاعل والسبب والقيم قبل وبعد، ويحدث حركة الخزينة الأصلية فقط.</span>
      </div>

      {notice ? <div className={styles.notice} role="status">{notice}</div> : null}
      {error ? (
        <div className={styles.errorBox} role="alert">
          <span>{describeApiError(error, 'تعذر تحميل سجل المصروفات وفواتير التجار.')}</span>
          <Button variant="outline" size="sm" onClick={() => setRefreshVersion((version) => version + 1)}>إعادة المحاولة</Button>
        </div>
      ) : null}

      <section className={styles.metrics} data-approved-theme="" aria-label="ملخص فواتير التجار والمصروفات">
        <Metric label="مستحق عبر الفروع" value={data?.totals?.vendor_outstanding} note="الرصيد المتبقي على الفواتير" tone="gold" />
        <Metric label="مدفوع للتجار" value={data?.totals?.vendor_paid} note="إجمالي النقد المدفوع" />
        <Metric label="مصروفات الفروع" value={data?.totals?.expenses_paid} note="المبالغ المدفوعة من الصناديق" />
        <div className={styles.metricCard}>
          <span>نطاق العرض</span>
          <strong>{storeId ? <bdi>{data?.stores?.find((store) => String(store.id) === storeId)?.name}</bdi> : 'كل الفروع'}</strong>
          <small>{toLatinNum(data?.stores?.length || 0)} فروع في السجل</small>
        </div>
      </section>

      <nav className={styles.sectionTabs} role="tablist" aria-label="أقسام سجل المصروفات والتجار">
        {SECTIONS.map(({ id, label, icon: Icon }) => {
          const count = id === 'invoices' ? invoices.length : id === 'expenses' ? expenses.length : id === 'vendors' ? vendors.length : null;
          return (
            <button key={id} type="button" role="tab" aria-selected={section === id} className={section === id ? styles.activeTab : ''} onClick={() => setSection(id)}>
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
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
            <p>{section === 'invoices' ? 'تظهر الالتزامات والدفعات والملاحظات لكل فرع.' : section === 'treasury' ? 'تصحيحات المبالغ تحدث الحركة الأصلية وتحافظ على تاريخ الدفع.' : 'استخدم البحث للوصول إلى السجل المطلوب.'}</p>
          </div>
          <label className={styles.search}>
            <Search size={17} aria-hidden="true" />
            <span className={styles.srOnly}>بحث في السجلات</span>
            <input name="search" autoComplete="off" dir="auto" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث باسم التاجر أو الفرع أو رقم القيد…" />
          </label>
        </div>

        {isLoading && !data ? <LoadingState /> : null}
        {section === 'invoices' && !isLoading ? filteredInvoices.length ? (
          <div className={styles.splitView}>
            <div className={styles.invoiceList} aria-label="قائمة فواتير التجار">
              <div className={styles.listHeading}>الفواتير <span>{toLatinNum(filteredInvoices.length)}</span></div>
              {filteredInvoices.map((invoice) => (
                <button key={invoice.id} type="button" aria-label={`فتح فاتورة ${invoice.vendor.name} ${invoice.store.name}`} aria-pressed={selectedInvoice?.id === invoice.id} className={selectedInvoice?.id === invoice.id ? styles.selectedInvoice : ''} onClick={() => setSelectedInvoiceId(invoice.id)}>
                  <span className={`${styles.status} ${styles[invoice.status]}`}>{STATUS_LABELS[invoice.status] || invoice.status}</span>
                  <b><bdi>{invoice.vendor.name}</bdi></b>
                  <small><bdi dir="ltr">{invoice.invoice_number}</bdi> · <bdi>{invoice.store.name}</bdi></small>
                  <strong>{formatCurrency(invoice.remaining_amount)}</strong>
                </button>
              ))}
            </div>
            <InvoiceDetails invoice={selectedInvoice} onCorrect={openDialog} />
          </div>
        ) : <EmptyState title="لا توجد فواتير مطابقة" description="غيّر البحث أو اختر كل الفروع." /> : null}

        {section === 'expenses' && !isLoading ? filteredExpenses.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>تفاصيل المصروف</th><th>الفرع</th><th>تاريخ الدفع</th><th>المبلغ المدفوع</th><th>التصحيح</th></tr></thead>
              <tbody>{filteredExpenses.map((expense) => (
                <tr key={expense.id}>
                  <td><b><bdi>{expense.displayDescription}</bdi></b><small><bdi dir="ltr">{expense.expense_number}</bdi> · {CATEGORY_LABELS[expense.category] || expense.category}</small><AuditTrail entries={expense.corrections} type="expense" orderNumber={expense.order_number} /></td>
                  <td><bdi>{expense.store.name}</bdi></td>
                  <td><bdi>{dateLabel(expense.paid_at)}</bdi></td>
                  <td className={styles.moneyCell}>{formatCurrency(expense.amount)}</td>
                  <td><Button size="sm" variant="outline" aria-label="تصحيح المصروف" onClick={() => openDialog('expense', expense)}>تصحيح</Button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState title="لا توجد مصروفات مطابقة" description="غيّر البحث أو اختر كل الفروع." /> : null}

        {section === 'treasury' && !isLoading ? movements.length ? (
          <div className={styles.treasurySection}>
            <div className={styles.treasurySummary}><WalletCards size={20} /><div><span>إجمالي الخروج النقدي الظاهر</span><strong>{formatCurrency(movements.reduce((total, movement) => total + Math.abs(Number(movement.signed_amount)), 0))}</strong><small>1 حركة فقط لكل قيد، وتاريخ الدفع محفوظ بعد التصحيح.</small></div></div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>الحركة</th><th>الفرع</th><th>التاريخ الفعلي</th><th>المبلغ الخارج</th></tr></thead>
                <tbody>{movements.map((movement) => {
                  const expense = movement.source_type === 'store_expense' ? expenseById.get(movement.source_id) : null;
                  const paymentInvoice = movement.source_type === 'vendor_invoice_payment' ? invoiceByPaymentId.get(movement.source_id) : null;
                  return (
                    <tr key={movement.id}>
                      <td><b>{expense ? 'مصروف' : 'دفعة تاجر'}</b><small>{expense?.description ? <bdi>{expense.displayDescription}</bdi> : <><bdi dir="ltr">{paymentInvoice?.invoice_number || '—'}</bdi> · <bdi>{paymentInvoice?.vendor?.name || 'تاجر'}</bdi></>}</small></td>
                      <td><bdi>{storeById.get(movement.store_id)?.name || '—'}</bdi></td>
                      <td><bdi>{dateLabel(movement.posted_at)}</bdi></td>
                      <td className={styles.moneyCell}>{formatCurrency(Math.abs(movement.signed_amount))}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          </div>
        ) : <EmptyState title="لا توجد حركات خروج نقدي" description="تظهر دفعات التجار والمصروفات المدفوعة فقط." /> : null}

        {section === 'vendors' && !isLoading ? filteredVendors.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>التاجر</th><th>الفواتير</th><th>الفروع المرتبطة</th><th>مدفوع</th><th>مستحق</th></tr></thead>
              <tbody>{filteredVendors.map((vendor) => (
                <tr key={vendor.id}>
                  <td><b><bdi>{vendor.name}</bdi></b></td>
                  <td>{toLatinNum(vendor.invoice_count)}</td>
                  <td>{isolatedList((vendor.store_ids || []).map((id) => storeById.get(id)?.name || '—'), '، ')}</td>
                  <td>{formatCurrency(vendor.paid_amount)}</td>
                  <td className={styles.moneyCell}>{formatCurrency(vendor.outstanding_amount)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState title="لا يوجد سجل للتجار" description="لا توجد فواتير ضمن النطاق الحالي." /> : null}
      </section>

      <CorrectionDialog dialog={dialog} form={form} formError={formError} isSaving={isSaving} onClose={closeDialog} onSubmit={submitCorrection} onChange={setField} />
    </div>
  );
}

function Metric({ label, value, note, tone }) {
  return <div className={`${styles.metricCard} ${tone === 'gold' ? styles.metricAccent : ''}`}><span>{label}</span><strong>{formatCurrency(value ?? 0)}</strong><small>{note}</small></div>;
}

function InvoiceDetails({ invoice, onCorrect }) {
  if (!invoice) return <EmptyState title="اختر فاتورة" description="حدد فاتورة لمراجعة قيودها وتصحيحها." />;
  const entries = [
    ...(invoice.payments || []).map((entry) => ({ ...entry, kind: 'payment', date: entry.created_at || entry.paid_at })),
    ...(invoice.notes || []).map((entry) => ({ ...entry, kind: 'note', date: entry.created_at })),
    ...(invoice.discounts || []).map((entry) => ({ ...entry, kind: 'discount', date: entry.created_at })),
  ].sort((left, right) => new Date(right.date || 0) - new Date(left.date || 0));

  return (
    <article className={styles.invoiceDetails}>
      <header className={styles.invoiceHeader}>
        <div><span><bdi dir="ltr">{invoice.invoice_number}</bdi> · <bdi>{invoice.store.name}</bdi></span><h3><bdi>{invoice.vendor.name}</bdi></h3><small>استلام البضاعة: <bdi>{dateLabel(invoice.received_at)}</bdi></small></div>
        <span className={`${styles.status} ${styles[invoice.status]}`}>{STATUS_LABELS[invoice.status] || invoice.status}</span>
      </header>
      {invoice.hold_reason ? <div className={styles.holdReason}>سبب التعليق: <bdi>{invoice.hold_reason}</bdi></div> : null}
      <div className={styles.balanceGrid}>
        <div className={styles.balancePrimary}><span>المتبقي للتاجر</span><strong>{formatCurrency(invoice.remaining_amount)}</strong></div>
        <div><span>إجمالي الفاتورة</span><strong>{formatCurrency(invoice.total_amount)}</strong></div>
        <div><span>مدفوع للتاجر</span><strong>{formatCurrency(invoice.paid_amount)}</strong></div>
        <div><span>الحسم</span><strong>{formatCurrency(invoice.discount_amount)}</strong></div>
      </div>
      <div className={styles.ledgerHeading}><div><h4>الدفعات والملاحظات</h4><span>تاريخ الدفع والإضافة الأصلي محفوظ.</span></div><span>{toLatinNum(entries.length)}</span></div>
      {entries.length ? <ol className={styles.ledgerList}>{entries.map((entry) => (
        <li key={`${entry.kind}-${entry.id}`}>
          <span className={`${styles.entryDot} ${styles[`${entry.kind}Dot`]}`} aria-hidden="true" />
          <div>
            <b>{entry.kind === 'payment' ? `دفعة للتاجر · ${formatCurrency(entry.amount)}` : entry.kind === 'discount' ? `حسم · ${formatCurrency(entry.amount)}` : 'ملاحظة استلام'}</b>
            <small><bdi>{dateLabel(entry.date)}</bdi>{entry.kind === 'payment' && entry.note ? <> · <bdi>{entry.note}</bdi></> : ''}</small>
            {entry.kind === 'note' ? <p dir="auto">{entry.body}</p> : null}
            {entry.corrections?.length ? <AuditTrail entries={entry.corrections} type={entry.kind} /> : null}
            {entry.kind === 'payment' ? <Button size="sm" variant="outline" aria-label="تصحيح دفعة" onClick={() => onCorrect('payment', entry)}>تصحيح دفعة</Button> : null}
            {entry.kind === 'note' ? <Button size="sm" variant="outline" aria-label="تصحيح ملاحظة" onClick={() => onCorrect('note', entry)}>تصحيح ملاحظة</Button> : null}
          </div>
        </li>
      ))}</ol> : <EmptyState title="لا توجد دفعات أو ملاحظات" description="لا توجد قيود مرتبطة بالفاتورة بعد." />}
      <p className={styles.ruleNote}>التصحيح يغيّر القيد الأصلي ويسجل السبب والفاعل والقيم السابقة. لا ينشئ حركة نقدية إضافية.</p>
    </article>
  );
}

function AuditTrail({ entries = EMPTY_LIST, type, orderNumber }) {
  const { preferences } = useAuthPreferences();
  if (!entries.length) return null;
  const label = (description) => expenseDescription({ order_number: orderNumber, description }, preferences.language === 'en') || '—';
  return <div className={styles.auditTrail} aria-label="سجل التصحيحات">
    {entries.map((entry) => (
      <small key={entry.id}>
        <span>تصحيح بواسطة <bdi>{entry.corrected_by_name || 'مستخدم غير معروف'}</bdi> · السبب: <bdi>{entry.reason}</bdi></span>
        {type === 'payment' ? <span className={styles.auditChanges}>
          المبلغ قبل: {formatCurrency(entry.amount_before)} · بعد: {formatCurrency(entry.amount_after)}
          {' · '}الملاحظة قبل: <bdi>{entry.note_before || '—'}</bdi> · بعد: <bdi>{entry.note_after || '—'}</bdi>
        </span> : null}
        {type === 'note' ? <span className={styles.auditChanges}>
          النص قبل: <bdi>{entry.body_before || '—'}</bdi> · بعد: <bdi>{entry.body_after || '—'}</bdi>
        </span> : null}
        {type === 'expense' ? <span className={styles.auditChanges}>
          الوصف قبل: <bdi>{label(entry.description_before)}</bdi> · بعد: <bdi>{label(entry.description_after)}</bdi>
          {' · '}التصنيف قبل: {CATEGORY_LABELS[entry.category_before] || entry.category_before} · بعد: {CATEGORY_LABELS[entry.category_after] || entry.category_after}
          {' · '}المبلغ قبل: {formatCurrency(entry.amount_before)} · بعد: {formatCurrency(entry.amount_after)}
        </span> : null}
        <span className={styles.auditChanges}>{dateLabel(entry.corrected_at)}</span>
      </small>
    ))}
  </div>;
}

function CorrectionDialog({ dialog, form, formError, isSaving, onClose, onSubmit, onChange }) {
  const kind = dialog?.kind;
  const title = kind === 'payment' ? 'تصحيح دفعة تاجر' : kind === 'note' ? 'تصحيح ملاحظة الفاتورة' : kind === 'expense' ? 'تصحيح مصروف' : '';
  const set = (name) => (event) => onChange(name, event.target.value);
  return (
    <Modal
      isOpen={Boolean(dialog)}
      onClose={onClose}
      title={title}
      size={kind === 'expense' ? 'lg' : 'md'}
      backdropClassName={kind === 'expense' ? styles.correction : undefined}
      closeOnBackdrop={!isSaving}
      footer={dialog ? (
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>إلغاء</Button>
          <Button type="submit" form="expense-vendor-correction" loading={isSaving}>حفظ التصحيح</Button>
        </>
      ) : null}
    >
      {dialog ? <form id="expense-vendor-correction" className={styles.form} onSubmit={onSubmit}>
        {kind === 'payment' ? <>
          <InputField label="المبلغ المصحح" type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} required />
          <TextArea label="ملاحظة الدفعة المصححة" rows={3} maxLength={10000} value={form.note || ''} onChange={set('note')} />
        </> : null}
        {kind === 'note' ? <TextArea label="نص الملاحظة المصحح" rows={4} maxLength={10000} value={form.body || ''} onChange={set('body')} required /> : null}
        {kind === 'expense' ? <>
          <InputField name="description" autoComplete="off" label="وصف المصروف المصحح" value={form.description || ''} onChange={set('description')} required maxLength={255} />
          <SelectField name="category" label="التصنيف" value={form.category || ''} onChange={set('category')} options={CATEGORY_OPTIONS} required disabled={Boolean(dialog.record.order_number)} />
          <InputField name="amount" autoComplete="off" label="المبلغ المصحح" type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} required />
        </> : null}
        <TextArea name="reason" label="سبب التصحيح" autoGrow={kind === 'expense'} rows={3} maxLength={10000} value={form.reason || ''} onChange={set('reason')} required />
        <p className={styles.formHint}>سيبقى تاريخ الإدخال أو الدفع الأصلي كما هو، وسيتضمن سجل التدقيق اسم الفاعل والسبب.</p>
        {formError ? <p className={styles.formError} role="alert">{formError}</p> : null}
      </form> : null}
    </Modal>
  );
}

function LoadingState() {
  return <div className={styles.loading} role="status">جارٍ تحميل السجل…</div>;
}
