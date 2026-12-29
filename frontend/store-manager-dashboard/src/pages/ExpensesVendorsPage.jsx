import { useMemo, useRef, useState } from 'react';
import { Banknote, CheckCheck, CircleAlert, FilePlus2, MessageSquarePlus, PauseCircle, ReceiptText, RotateCcw, Store, TicketPercent } from 'lucide-react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { draftChanged } from '../../../shared/draftChanged.mjs';
import { expenseDescription } from '../../../shared/expenseDescription.mjs';
import CashOutTable, { cashOutRows } from '../../../shared/expenses/CashOutTable.jsx';
import ExpenseFigures from '../../../shared/expenses/ExpenseFigures.jsx';
import ExpensesTable from '../../../shared/expenses/ExpensesTable.jsx';
import InvoicePanel from '../../../shared/expenses/InvoicePanel.jsx';
import InvoicesTable from '../../../shared/expenses/InvoicesTable.jsx';
import StatusChips from '../../../shared/expenses/StatusChips.jsx';
import VendorsTable from '../../../shared/expenses/VendorsTable.jsx';
import { CATEGORIES, isOwed, owedFirst, STATUS } from '../../../shared/expenses/invoices.mjs';
import s from '../../../shared/expenses/expenses.module.css';
import { focusFirstInvalid } from '../../../shared/focusFirstInvalid.mjs';
import { isolateMoney, nameAndMoney } from '../../../shared/inlineValue.jsx';
import LoadFailure from '../../../shared/LoadFailure.jsx';
import { isMoneyAmount, moneyAmountMessage } from '../../../shared/moneyAmount.mjs';
import { tr } from '../../../shared/reports/reportFormat.js';
import PageHead from '../../../shared/staffShell/PageHead.jsx';
import PageActions from '../../../shared/ui/PageActions.jsx';
import { SuggestField } from '../../../shared/ui/PickField.jsx';
import SearchInput from '../../../shared/ui/SearchInput.jsx';
import { useUnsavedChanges } from '../../../shared/unsavedChanges.js';
import { discountAboveDueMessage, isAboveDue, paymentReasonMessage, stillDueHint } from '../../../shared/vendorInvoiceDue.mjs';
import ActionMenu from '../components/ui/ActionMenu.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyList from '../../../shared/ui/EmptyList.jsx';
import InputField from '../components/ui/InputField.jsx';
import Modal from '../components/ui/Modal.jsx';
import SelectField from '../components/ui/SelectField.jsx';
import Tabs from '../components/ui/Tabs.jsx';
import TextArea from '../components/ui/TextArea.jsx';
import { useToast } from '../components/ui/toastContext.js';
import DisabledBranchNotice from '../components/DisabledBranchNotice.jsx';
import { useBranchDisabled, useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { formatCurrency } from '../utils/formatters.js';

const SECTIONS = [
  { id: 'invoices', label: ['فواتير التجار', 'Vendor invoices'] },
  { id: 'expenses', label: ['المصاريف', 'Expenses'] },
  { id: 'treasury', label: ['حركة الخزينة', 'Treasury movements'] },
  { id: 'vendors', label: ['سجل التجار', 'Vendors'] },
];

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
const EMPTY_LIST = Object.freeze([]);
const panelId = (id) => `expenses-panel-${id}`;

export default function ExpensesVendorsPage({ navigationOptions, onFilterChange }) {
  const { request } = useStoreManager();
  const disabled = useBranchDisabled();
  const { data: loaded, error, refresh } = useStoreResource('expensesVendors');
  // Null until the records are known: the page then shows dashes, not zeros.
  const data = error ? null : loaded;
  const { showToast } = useToast();
  const english = useAuthPreferences().preferences.language === 'en';
  const t = tr(english);
  // An unknown section or status in the address opens the first one.
  const section = SECTIONS.some(({ id }) => id === navigationOptions.section) ? navigationOptions.section : SECTIONS[0].id;
  const statusFilter = Object.hasOwn(STATUS, navigationOptions.status ?? '') ? navigationOptions.status : 'all';
  const search = navigationOptions.q ?? '';
  // The invoice open beside its list, and the one a dialog is about: a payment can start from the row.
  const [openId, setOpenId] = useState(null);
  const [targetId, setTargetId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [openedForm, setOpenedForm] = useState({});
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const [wrongFields, setWrongFields] = useState(EMPTY_LIST);
  const [isSaving, setIsSaving] = useState(false);
  // The balance the server refused an amount against: someone else recorded an entry since this page loaded.
  const [refusedDue, setRefusedDue] = useState(null);
  const formRef = useRef(null);
  const saved = useRef(false);
  const lastSent = useRef(null);
  const edited = draftChanged(form, openedForm);
  const { requestClose, closeSaved } = useUnsavedChanges(edited, closeDialog);

  const invoices = data?.invoices ?? EMPTY_LIST;
  const expenses = useMemo(() => (data?.expenses ?? EMPTY_LIST).map(expense => ({
    ...expense, displayDescription: expenseDescription(expense, english),
  })), [data?.expenses, english]);
  const vendors = data?.vendors ?? EMPTY_LIST;
  const vendorNames = useMemo(() => vendors.map((vendor) => vendor.name).toSorted((a, b) => a.localeCompare(b, 'ar')), [vendors]);
  const needle = search.trim().toLocaleLowerCase();
  const found = (...words) => !needle || words.join(' ').toLocaleLowerCase().includes(needle);
  const shownInvoices = owedFirst(invoices.filter((invoice) => (statusFilter === 'all' || invoice.status === statusFilter)
    && found(invoice.invoice_number, invoice.vendor.name)));
  const shownExpenses = expenses.filter((expense) => found(expense.displayDescription, expense.expense_number, ...(CATEGORIES[expense.category] ?? [])));
  const shownVendors = vendors.filter((vendor) => found(vendor.name));
  const cashOut = section === 'treasury' && data ? cashOutRows(data, expenses) : EMPTY_LIST;
  const shownCashOut = cashOut.filter(({ expense, invoice }) => found(expense?.displayDescription, expense?.expense_number, invoice?.vendor?.name, invoice?.invoice_number));
  const openInvoice = invoices.find((invoice) => invoice.id === openId) ?? null;
  const target = invoices.find((invoice) => invoice.id === targetId) ?? null;
  const due = refusedDue ?? target?.remaining_amount ?? 0;
  const needsReason = dialog === 'payment' && isAboveDue(form.amount, due);

  function openDialog(kind, defaults = {}, invoiceId = null) {
    saved.current = false;
    lastSent.current = null;
    setTargetId(invoiceId);
    setDialog(kind);
    setOpenedForm(defaults);
    setForm(defaults);
  }

  /** The same form sent again after a lost answer keeps its key, so the server records it once. */
  function requestKey() {
    const content = JSON.stringify(form);
    if (lastSent.current?.content !== content) lastSent.current = { content, key: globalThis.crypto.randomUUID() };
    return lastSent.current.key;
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

  /** The money still owed stands in the field already. Only the button that names the sum pays it. */
  const pay = (invoice) => openDialog('payment', { amount: isOwed(invoice) ? String(invoice.remaining_amount) : '', note: '' }, invoice.id);

  // A paid row loses its button, so the focus goes to the row itself.
  const focusRow = () => (saved.current && document.querySelector(`[data-invoice="${targetId}"]`)) || true;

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
    if (!dialog || isSaving || (dialog === 'expense' && disabled)) return;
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
          request_key: requestKey(),
          vendor_name: form.vendor_name.trim(),
          total_amount: Number(form.total_amount),
          received_note: form.received_note?.trim() || null,
        });
        setOpenId(result.invoice.id);
        savedSection = 'invoices';
        showToast({ message: t('سُجلت الفاتورة عند استلام البضاعة.', 'Invoice recorded on receipt of the goods.'), type: 'success' });
      } else if (dialog === 'expense') {
        await request('createExpense', {
          request_key: requestKey(),
          description: form.description.trim(),
          category: form.category,
          amount: Number(form.amount),
        });
        savedSection = 'expenses';
        showToast({ message: t(`سُجّل مصروف ${formatCurrency(form.amount)} وخرج من الخزينة.`, `Expense of ${formatCurrency(form.amount)} recorded and taken from the till.`), type: 'success' });
      } else if (dialog === 'payment' && target) {
        await request('createVendorPayment', target.id, {
          request_key: requestKey(),
          amount: Number(form.amount),
          note: form.note?.trim() || null,
        });
        const paid = formatCurrency(form.amount);
        showToast({ message: nameAndMoney(target.vendor.name, (name) => t(`سُجّلت دفعة ${paid} للتاجر ${name}.`, `Payment of ${paid} to ${name} recorded.`)), type: 'success' });
      } else if (dialog === 'note' && target) {
        await request('createVendorNote', target.id, {
          request_key: requestKey(),
          body: form.body.trim(),
        });
        showToast({ message: t('أُضيفت الملاحظة إلى الفاتورة.', 'Note added to the invoice.'), type: 'success' });
      } else if (dialog === 'discount' && target) {
        await request('createVendorDiscount', target.id, {
          request_key: requestKey(),
          amount: Number(form.amount),
          reason: form.reason.trim(),
        });
        showToast({ message: t('خُفّض المستحق من دون حركة نقدية.', 'Balance reduced with no cash movement.'), type: 'success' });
      } else if (dialog === 'status' && target) {
        await request('updateVendorInvoiceStatus', target.id, {
          status: form.status,
          hold_reason: form.status === 'on_hold' ? form.hold_reason.trim() : null,
        });
        showToast({ message: t('حُدّثت حالة الفاتورة.', 'Invoice status updated.'), type: 'success' });
      }

      saved.current = true;
      closeSaved();
      if (savedSection !== section) onFilterChange({ section: savedSection === SECTIONS[0].id ? undefined : savedSection });
      // Closing after a refused amount has already refreshed.
      if (refusedDue === null) refresh();
    } catch (saveError) {
      if (saveError?.body?.code === 'branch_disabled') return;
      console.error('ExpensesVendorsPage.saveDialog: ledger write failed', {
        action: dialog,
        invoiceId: target?.id,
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

  const partName = t(...SECTIONS.find(({ id }) => id === section).label);
  const searched = needle !== '';
  const clearSearch = () => onFilterChange({ q: '', status: undefined });

  return (
    <div className={s.page}>
      <PageHead help={t('تعرض هذه الصفحة مصاريف وفواتير الفرع المرتبط بحسابك فقط. تُسجّل الفاتورة عند استلام البضاعة، والرصيد لا يحدد حالة الإغلاق. تصحيح القيود السابقة متاح لمدير المتاجر.', 'This page shows only the expenses and invoices of your own store. Record an invoice when the goods arrive. The balance does not decide whether it is closed. The Stores Manager can correct earlier entries.')} />

      {disabled && dialog !== 'expense' && <DisabledBranchNotice />}
      <ExpenseFigures totals={data?.totals} invoices={invoices} english={english} />

      <Tabs
        tabs={SECTIONS.map(({ id, label }) => {
          const count = { invoices, expenses, vendors }[id]?.length ?? null;
          return { id, label: t(...label), count: data ? count : count === null ? null : '—' };
        })}
        activeTab={section}
        onChange={(id) => onFilterChange({ section: id === SECTIONS[0].id ? undefined : id })}
        panelId={panelId}
        label={t('أقسام المصاريف والتجار', 'Expense and vendor sections')}
        end={(
          <PageActions>
            <Button variant="outline" icon={Banknote} disabled={disabled} onClick={() => openDialog('expense')}>
              {t('تسجيل مصروف', 'Record expense')}
            </Button>
            <Button icon={FilePlus2} onClick={() => openDialog('invoice')}>
              {t('فاتورة تاجر جديدة', 'New vendor invoice')}
            </Button>
          </PageActions>
        )}
      />

      <section id={panelId(section)} className={s.workspace} role="tabpanel" aria-label={partName}>
        <div className={s.tools}>
          <h2 className="visually-hidden">{partName}</h2>
          <div className={s.search}>
            <SearchInput name="search" lang={english ? 'en' : 'ar'} label={t('بحث في السجلات', 'Search records')} value={search} onChange={(q) => onFilterChange({ q })} placeholder={section === 'invoices' ? t('ابحث باسم التاجر أو رقم الفاتورة…', 'Search by vendor or invoice number…') : t('ابحث في السجلات…', 'Search records…')} />
          </div>
          {section === 'invoices' ? <StatusChips invoices={invoices} value={statusFilter} onChange={(status) => onFilterChange({ status })} english={english} /> : null}
        </div>

        {error ? (
          <LoadFailure
            inPanel
            title={t('تعذّر تحميل سجل المصاريف وفواتير التجار', 'Expenses and vendor invoices could not be loaded')}
            cause={apiErrorMessage(error, { lang: english ? 'en' : 'ar' })}
            onRetry={refresh}
          />
        ) : !data ? <p className={s.loading} role="status">{t('جارٍ تحميل السجل…', 'Loading records…')}</p> : null}

        {section === 'invoices' && data ? (shownInvoices.length
          ? <InvoicesTable invoices={shownInvoices} english={english} openId={openId} onOpen={setOpenId} onPay={pay} />
          : <EmptyList icon={ReceiptText} english={english} filtered={searched || statusFilter !== 'all'} onClear={clearSearch}
              noMatch={t('لا توجد فواتير مطابقة', 'No matching invoices')} none={t('لا توجد فواتير بعد', 'No invoices yet')}
              hint={t('سجّل الفاتورة عند استلام البضاعة.', 'Record an invoice when the goods arrive.')} actionLabel={t('فاتورة تاجر جديدة', 'New vendor invoice')} onAction={() => openDialog('invoice')} />
        ) : null}

        {section === 'expenses' && data ? (shownExpenses.length
          ? <ExpensesTable expenses={shownExpenses} english={english} trailOf={(expense) => <Corrections entry={expense} english={english} />} />
          : <EmptyList icon={Banknote} english={english} filtered={searched} onClear={clearSearch}
              noMatch={t('لا توجد مصاريف مطابقة', 'No matching expenses')} none={t('لا توجد مصاريف بعد', 'No expenses yet')}
              hint={t('سجّل المبلغ المدفوع وتفاصيل المشتريات في الفرع.', 'Record what the store paid and what it bought.')} actionLabel={t('تسجيل مصروف', 'Record expense')} onAction={disabled ? undefined : () => openDialog('expense')} />
        ) : null}

        {section === 'treasury' && data ? (shownCashOut.length
          ? <CashOutTable rows={shownCashOut} total={needle ? null : data.totals.cash_out} english={english} />
          : <EmptyList icon={Banknote} english={english} filtered={searched} onClear={clearSearch}
              noMatch={t('لا توجد حركات مطابقة', 'No matching movements')} none={t('لم يخرج نقد من الخزينة بعد', 'No cash has gone out yet')}
              hint={t('تظهر دفعات التجار والمصاريف المدفوعة فقط.', 'Only vendor payments and paid expenses appear here.')} />
        ) : null}

        {section === 'vendors' && data ? (shownVendors.length
          ? <VendorsTable vendors={shownVendors} english={english} onOpen={(vendor) => onFilterChange({ q: vendor.name, section: undefined, status: undefined })} />
          : <EmptyList icon={Store} english={english} filtered={searched} onClear={clearSearch}
              noMatch={t('لا يوجد تاجر مطابق', 'No matching vendor')} none={t('لا يوجد تجار بعد', 'No vendors yet')}
              hint={t('يظهر التاجر هنا مع أول فاتورة له.', 'A vendor appears here with its first invoice.')} />
        ) : null}
      </section>

      {openInvoice ? (
        <InvoicePanel
          invoice={openInvoice}
          invoices={shownInvoices}
          english={english}
          suspended={Boolean(dialog)}
          onSelect={setOpenId}
          onClose={() => setOpenId(null)}
          rule={t('الدفعة فقط تُخرج نقداً من الخزينة. الحسم يخفض المستحق ولا يضيف حركة نقدية. السداد الكامل لا يغلق الفاتورة تلقائياً.', 'Only a payment takes cash out of the treasury. A discount lowers the balance with no cash movement. Paying in full does not close the invoice.')}
          entryEnd={(entry) => <Corrections entry={entry} english={english} />}
          footer={<InvoiceActions invoice={openInvoice} english={english} onPay={() => pay(openInvoice)} onAction={(kind, defaults) => openDialog(kind, defaults, openInvoice.id)} />}
        />
      ) : null}

      <LedgerDialog
        dialog={dialog}
        invoice={target}
        vendors={vendorNames}
        form={form}
        due={due}
        needsReason={needsReason}
        formRef={formRef}
        edited={edited}
        formError={formError}
        blocked={disabled && dialog === 'expense'}
        wrongFields={wrongFields}
        isSaving={isSaving}
        finalFocus={openInvoice || !target ? undefined : focusRow}
        onClose={isSaving ? undefined : requestClose}
        onSave={saveDialog}
        onChange={setField}
        english={english}
      />
    </div>
  );
}

/** What can be done with an invoice now: its next step is the full button, the rare ones wait in the menu. */
function InvoiceActions({ invoice, english, onPay, onAction }) {
  const t = tr(english);
  const reopen = () => onAction('status', { status: 'open' });
  if (invoice.status === 'closed') {
    return <Button icon={RotateCcw} onClick={reopen}>{t('إعادة فتح الفاتورة', 'Reopen invoice')}</Button>;
  }
  const held = invoice.status === 'on_hold';
  const owed = isOwed(invoice);
  const close = { label: t('إغلاق الفاتورة', 'Close invoice'), icon: CheckCheck, onClick: () => onAction('status', { status: 'closed' }) };
  const hold = { label: t('تعليق الفاتورة', 'Put on hold'), icon: PauseCircle, onClick: () => onAction('status', { status: 'on_hold', hold_reason: '' }) };
  const discount = { label: t('تسجيل حسم', 'Record discount'), icon: TicketPercent, onClick: () => onAction('discount', { amount: '', reason: '' }) };
  const payment = { label: t('تسجيل دفعة', 'Record payment'), icon: Banknote, onClick: onPay };
  const [first, ...rest] = held
    ? [{ label: t('إعادة فتح الفاتورة', 'Reopen invoice'), icon: RotateCcw, onClick: reopen }, payment, discount]
    : owed ? [payment, discount, hold, close] : [close, payment, discount, hold];
  return (
    <>
      <ActionMenu text={t('إجراءات أخرى', 'More actions')} actions={rest} />
      <Button variant="outline" icon={MessageSquarePlus} onClick={() => onAction('note', { body: '' })}>{t('إضافة ملاحظة', 'Add note')}</Button>
      <Button icon={first.icon} onClick={first.onClick}>{first.label}</Button>
    </>
  );
}

/** What the Stores Manager corrected, in one line each. The admin sees every value before and after. */
function Corrections({ entry, english }) {
  const t = tr(english);
  if (!entry.corrections?.length) return null;
  return (
    <div className={s.trail}>
      {entry.corrections.map((correction) => (
        <span key={correction.id}>
          {t('تصحيح بواسطة مدير المتاجر:', 'Corrected by the Stores Manager:')} <bdi>{correction.reason}</bdi>
          {correction.amount_before == null ? null : <> · <bdi dir="ltr">{formatCurrency(correction.amount_before)}</bdi> {t('←', '→')} <bdi dir="ltr">{formatCurrency(correction.amount_after)}</bdi></>}
        </span>
      ))}
    </div>
  );
}

/** The server reads two names as one vendor when they differ only in spaces and capitals. */
const vendorKey = (name) => name.trim().replace(/\s+/g, ' ').toLowerCase();
const isNewVendor = (name, vendors) => Boolean(name?.trim()) && !vendors.some((known) => vendorKey(known) === vendorKey(name));

function LedgerDialog({ blocked, dialog, invoice, vendors, form, due, needsReason, formRef, edited, formError, wrongFields, isSaving, finalFocus, onClose, onSave, onChange, english }) {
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
  const set = (name) => (event) => onChange(name, event.target.value);
  const errorOf = (name) => {
    if (!wrongFields.includes(name)) return undefined;
    if (dialog === 'discount' && name === 'amount' && isAboveDue(form.amount, due)) return isolateMoney(discountAboveDueMessage(english, due));
    if (name === 'note') return isolateMoney(paymentReasonMessage(english, due));
    return AMOUNTS.includes(name) ? moneyAmountMessage(english) : t(...REQUIRED_MESSAGES[name]);
  };

  return (
    <Modal
      isOpen={Boolean(dialog)}
      onClose={onClose}
      finalFocus={finalFocus}
      title={title || ''}
      subtitle={invoice ? <><bdi>{invoice.vendor.name}</bdi> · <bdi dir="ltr">{invoice.invoice_number}</bdi></> : null}
      closeLabel={t('إغلاق', 'Close')}
      size="md"
      closeOnBackdrop={!isSaving}
      footer={dialog ? (
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>{t('إلغاء', 'Cancel')}</Button>
          <Button type="submit" form="expenses-vendors-form" disabled={blocked} loading={isSaving}>
            {{
              invoice: t('حفظ الفاتورة', 'Save invoice'),
              expense: t('حفظ المصروف', 'Save expense'),
              payment: isMoneyAmount(form.amount)
                ? isolateMoney(t(`تسجيل دفعة ${formatCurrency(form.amount)}`, `Record payment of ${formatCurrency(form.amount)}`))
                : t('تسجيل الدفعة', 'Record payment'),
              note: t('حفظ الملاحظة', 'Save note'),
              discount: t('حفظ الحسم', 'Save discount'),
              status: title,
            }[dialog]}
          </Button>
        </>
      ) : null}
    >
      {dialog ? (
        <form id="expenses-vendors-form" ref={formRef} data-edited={edited} className={s.form} onSubmit={onSave} noValidate>
          {blocked && <DisabledBranchNotice />}
          {dialog === 'invoice' ? <>
            <SuggestField label={t('اسم التاجر', 'Vendor name')} suggestions={vendors} value={form.vendor_name || ''} onChange={(name) => onChange('vendor_name', name)} error={errorOf('vendor_name')} required maxLength={255}
              hint={isNewVendor(form.vendor_name, vendors) ? t('تاجر جديد، يُضاف إلى سجل التجار مع الفاتورة.', 'A new vendor, added to your vendors with the invoice.') : undefined} />
            <InputField label={t('إجمالي الفاتورة', 'Invoice total')} type="number" min="0.01" step="0.01" value={form.total_amount || ''} onChange={set('total_amount')} error={errorOf('total_amount')} required />
            <TextArea label={t('ملاحظة الاستلام', 'Receipt note')} autoGrow maxLength={10000} value={form.received_note || ''} onChange={set('received_note')} />
            <p className={s.hint}>{t('سجّل الفاتورة عند استلام البضاعة، حتى لو لم تُدفع أي دفعة بعد.', 'Record the invoice when the goods arrive, even before any payment.')}</p>
          </> : null}
          {dialog === 'expense' ? <>
            <InputField label={t('وصف المصروف', 'Expense description')} value={form.description || ''} onChange={set('description')} error={errorOf('description')} required maxLength={255} />
            <SelectField label={t('التصنيف', 'Category')} name="category" placeholder={t('اختر التصنيف', 'Choose a category')} value={form.category || ''} onChange={set('category')} options={Object.entries(CATEGORIES).map(([value, label]) => ({ value, label: t(...label) }))} error={errorOf('category')} required />
            <InputField label={t('المبلغ المدفوع', 'Amount paid')} type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} error={errorOf('amount')} required />
          </> : null}
          {dialog === 'payment' ? <>
            {invoice.status === 'on_hold' ? <p className={s.hold}><CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" /><span>{t('الفاتورة معلّقة:', 'This invoice is on hold:')} <bdi>{invoice.hold_reason}</bdi></span></p> : null}
            <InputField label={t('مبلغ الدفعة', 'Payment amount')} type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} error={errorOf('amount')} required hint={isolateMoney(stillDueHint(english, due))} />
            <TextArea label={t('ملاحظة الدفعة', 'Payment note')} autoGrow maxLength={10000} value={form.note || ''} onChange={set('note')} error={needsReason ? errorOf('note') : undefined} required={needsReason} hint={needsReason ? isolateMoney(paymentReasonMessage(english, due)) : undefined} />
            <p className={s.hint}>{t('تخرج الدفعة نقداً من خزينة متجرك.', 'The payment leaves your till in cash.')}</p>
            {needsReason ? <p className={s.hint}>{t('تُسجّل الدفعة التي تتجاوز المستحق مع ذكر سببها، مثل إكرامية للتاجر. يظهر الرصيد المتبقي بحد أدنى صفر.', 'A payment above the amount due is recorded with its reason, such as a tip for the vendor. The remaining balance never shows below zero.')}</p> : null}
          </> : null}
          {dialog === 'note' ? <TextArea label={t('ملاحظة الفاتورة', 'Invoice note')} autoGrow maxLength={10000} value={form.body || ''} onChange={set('body')} error={errorOf('body')} required hint={t('يمكن تسجيل استلام جزء من البضاعة هنا دون أثر مالي.', 'You can note a partial delivery here. It changes no amounts.')} /> : null}
          {dialog === 'discount' ? <>
            <InputField label={t('مبلغ الحسم', 'Discount amount')} type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} error={errorOf('amount')} required hint={isolateMoney(stillDueHint(english, due))} />
            <TextArea label={t('سبب الحسم', 'Discount reason')} autoGrow maxLength={10000} value={form.reason || ''} onChange={set('reason')} error={errorOf('reason')} required />
            <p className={s.hint}>{t('الحسم يخفض الرصيد المستحق ولا يضيف خروجاً نقدياً.', 'A discount lowers the balance due and adds no cash out.')}</p>
          </> : null}
          {dialog === 'status' ? (
            form.status === 'on_hold' ? <TextArea label={t('سبب التعليق', 'Hold reason')} autoGrow maxLength={10000} value={form.hold_reason || ''} onChange={set('hold_reason')} error={errorOf('hold_reason')} required />
              : <p className={s.hint}>{form.status === 'closed' ? t('إغلاق الفاتورة قرار يدوي، ويمكن إعادة فتحها لاحقاً.', 'Closing an invoice is a manual decision. You can reopen it later.') : t('أعد فتح الفاتورة لمتابعة الدفعات أو الملاحظات أو الحسومات.', 'Reopen the invoice to add payments, notes or discounts.')}</p>
          ) : null}
          {formError ? <p className={s.wrong} role="alert">{formError}</p> : null}
        </form>
      ) : null}
    </Modal>
  );
}
