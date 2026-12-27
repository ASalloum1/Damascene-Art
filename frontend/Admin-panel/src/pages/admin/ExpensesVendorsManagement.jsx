import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Banknote, ReceiptText, Store } from 'lucide-react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { draftChanged } from '../../../../shared/draftChanged.mjs';
import { expenseDescription } from '../../../../shared/expenseDescription.mjs';
import CashOutTable, { cashOutRows } from '../../../../shared/expenses/CashOutTable.jsx';
import ExpenseFigures from '../../../../shared/expenses/ExpenseFigures.jsx';
import ExpensesTable from '../../../../shared/expenses/ExpensesTable.jsx';
import InvoicePanel from '../../../../shared/expenses/InvoicePanel.jsx';
import InvoicesTable from '../../../../shared/expenses/InvoicesTable.jsx';
import StatusChips from '../../../../shared/expenses/StatusChips.jsx';
import VendorsTable from '../../../../shared/expenses/VendorsTable.jsx';
import { CATEGORIES, labelOf, owedFirst, STATUS } from '../../../../shared/expenses/invoices.mjs';
import s from '../../../../shared/expenses/expenses.module.css';
import { focusFirstInvalid } from '../../../../shared/focusFirstInvalid.mjs';
import { isolateMoney } from '../../../../shared/inlineValue.jsx';
import LoadFailure from '../../../../shared/LoadFailure.jsx';
import { isMoneyAmount, moneyAmountMessage } from '../../../../shared/moneyAmount.mjs';
import { tr } from '../../../../shared/reports/reportFormat.js';
import { dateTimeText } from '../../../../shared/staffDateTime.mjs';
import PageHead from '../../../../shared/staffShell/PageHead.jsx';
import PageActions from '../../../../shared/ui/PageActions.jsx';
import { storeDisplayName } from '../../../../shared/storeDisplayName.mjs';
import look from '../../../../shared/ui/controls.module.css';
import SearchInput from '../../../../shared/ui/SearchInput.jsx';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import { correctedDiscountMessage, dueWithoutDiscountHint, dueWithoutEntry, dueWithoutPaymentHint, isAboveDue } from '../../../../shared/vendorInvoiceDue.mjs';
import { correctVendorDiscount, correctVendorNote, correctVendorPayment, describeApiError, fetchExpenseVendorLedger } from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import EmptyList from '../../../../shared/ui/EmptyList.jsx';
import InputField from '../../components/ui/InputField.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Tabs from '../../components/ui/Tabs.jsx';
import TextArea from '../../components/ui/TextArea.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { formatCurrency } from '../../utils/formatters.js';
import ExpenseCorrectionDialog from './ExpenseCorrectionDialog.jsx';
import styles from './ExpensesVendorsManagement.module.css';

const SECTIONS = [
  { id: 'invoices', label: ['فواتير التجار', 'Vendor invoices'] },
  { id: 'expenses', label: ['المصاريف', 'Expenses'] },
  { id: 'treasury', label: ['حركة الخزينة', 'Treasury movements'] },
  { id: 'vendors', label: ['سجل التجار', 'Vendors'] },
];

// The fields a correction needs. The amount has its own rule in moneyAmount.mjs.
const REQUIRED_FIELDS = { payment: ['amount', 'reason'], discount: ['amount', 'discount_reason', 'reason'], note: ['body', 'reason'] };
const REQUIRED_MESSAGES = {
  body: ['أدخل نص الملاحظة.', 'Enter the note.'],
  discount_reason: ['أدخل سبب الحسم.', 'Enter the discount reason.'],
  reason: ['أدخل سبب التصحيح.', 'Enter the reason for the correction.'],
};
const CORRECT = { payment: ['تصحيح دفعة', 'Correct payment'], discount: ['تصحيح حسم', 'Correct discount'], note: ['تصحيح ملاحظة', 'Correct note'] };
const EMPTY_LIST = Object.freeze([]);
const panelId = (id) => `expenses-panel-${id}`;

export default function ExpensesVendorsManagement({ navigationOptions, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const t = tr(english);
  const storeId = navigationOptions.store_id ?? '';
  // An unknown section in the address opens the first one.
  const section = SECTIONS.some(({ id }) => id === navigationOptions.section) ? navigationOptions.section : SECTIONS[0].id;
  const statusFilter = Object.hasOwn(STATUS, navigationOptions.status ?? '') ? navigationOptions.status : 'all';
  const search = navigationOptions.q ?? '';
  const { showToast } = useToast();
  const [openId, setOpenId] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [openedForm, setOpenedForm] = useState({});
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const [wrongFields, setWrongFields] = useState(EMPTY_LIST);
  const [isSaving, setIsSaving] = useState(false);
  // The limits the server refused an amount against: someone else recorded an entry since this page loaded.
  const [refusedLimits, setRefusedLimits] = useState(null);
  const formRef = useRef(null);
  const edited = draftChanged(form, openedForm);
  const { requestClose } = useUnsavedChanges(edited, closeDialog);
  const dropUnknownStore = useEffectEvent(() => onFilterChange({ store_id: undefined }));

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    fetchExpenseVendorLedger(storeId || null, { signal: controller.signal })
      .then((result) => setData({ ...result, storeId }))
      .catch((loadError) => {
        if (loadError?.name === 'AbortError') return;
        if (storeId && loadError?.status === 422) {
          dropUnknownStore();
          return;
        }
        console.error('ExpensesVendorsManagement.load: ledger request failed', {
          storeId: storeId || null,
          status: loadError?.status,
          message: loadError?.message,
        });
        setError(loadError);
      });
    return () => controller.abort();
  }, [storeId, refreshVersion]);

  // Null until the records of the chosen branch are known: the page then shows dashes, not zeros.
  const ledger = !error && data?.storeId === storeId ? data : null;
  const invoices = ledger?.invoices ?? EMPTY_LIST;
  const expenses = useMemo(() => (ledger?.expenses ?? EMPTY_LIST).map(expense => ({
    ...expense, displayDescription: expenseDescription(expense, english),
  })), [ledger?.expenses, english]);
  const vendors = ledger?.vendors ?? EMPTY_LIST;
  const storeById = useMemo(() => new Map((data?.stores ?? EMPTY_LIST).map((store) => [store.id, store])), [data?.stores]);
  const storeName = (id) => storeDisplayName(storeById.get(id), english) || '—';
  const needle = search.trim().toLocaleLowerCase();
  const found = (...words) => !needle || words.join(' ').toLocaleLowerCase().includes(needle);
  const shownInvoices = owedFirst(invoices.filter((invoice) => (statusFilter === 'all' || invoice.status === statusFilter)
    && found(invoice.invoice_number, invoice.vendor.name, storeDisplayName(invoice.store, english))));
  const shownExpenses = expenses.filter((expense) => found(expense.expense_number, expense.displayDescription, storeDisplayName(expense.store, english), ...(CATEGORIES[expense.category] ?? [])));
  const shownVendors = vendors.filter((vendor) => found(vendor.name));
  const cashOut = section === 'treasury' && ledger ? cashOutRows(ledger, expenses) : EMPTY_LIST;
  const shownCashOut = cashOut.filter(({ expense, invoice, store_id: at }) => found(expense?.displayDescription, expense?.expense_number, invoice?.vendor?.name, invoice?.invoice_number, storeName(at)));
  const openInvoice = invoices.find((invoice) => invoice.id === openId) ?? null;
  // An entry is corrected without itself in the balance. A discount above that may stay as it is or go down.
  const correctsMoney = dialog?.kind === 'payment' || dialog?.kind === 'discount';
  const due = refusedLimits?.amount_due ?? (correctsMoney ? dueWithoutEntry(openInvoice, dialog.record) : 0);
  const discountMax = refusedLimits?.amount_max ?? Math.max(due, dialog?.record.amount ?? 0);

  function openDialog(kind, record) {
    setDialog({ kind, record });
    const values = kind === 'payment' ? { amount: record.amount, note: record.note || '', reason: '' }
      : kind === 'discount' ? { amount: record.amount, discount_reason: record.reason, reason: '' }
      : kind === 'note' ? { body: record.body, reason: '' } : {};
    setOpenedForm(values);
    setForm(values);
  }

  function closeDialog() {
    setDialog(null);
    setForm({});
    setFormError('');
    setWrongFields(EMPTY_LIST);
    if (refusedLimits) {
      setRefusedLimits(null);
      setRefreshVersion((version) => version + 1);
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

  async function submitCorrection(event) {
    event.preventDefault();
    if (!dialog || isSaving) return;
    const required = REQUIRED_FIELDS[dialog.kind];
    const limits = dialog.kind === 'discount' ? { max: discountMax } : undefined;
    const wrong = required.filter((name) => (name === 'amount' ? !isMoneyAmount(form.amount, limits) : !form[name].trim()));
    if (wrong.length) {
      markWrong(wrong);
      return;
    }
    setIsSaving(true);
    setFormError('');

    try {
      if (dialog.kind === 'payment') {
        await correctVendorPayment(dialog.record.id, {
          amount: Number(form.amount),
          note: form.note.trim() || null,
          reason: form.reason.trim(),
        });
      } else if (dialog.kind === 'discount') {
        await correctVendorDiscount(dialog.record.id, {
          amount: Number(form.amount),
          discount_reason: form.discount_reason.trim(),
          reason: form.reason.trim(),
        });
      } else if (dialog.kind === 'note') {
        await correctVendorNote(dialog.record.id, {
          body: form.body.trim(),
          reason: form.reason.trim(),
        });
      }
      closeDialog();
      showToast({ type: 'success', message: t('سُجل التصحيح مع حفظ القيم السابقة وتاريخ الحركة الأصلي.', 'Correction saved. The previous values and the original date are kept.') });
      setRefreshVersion((version) => version + 1);
    } catch (saveError) {
      console.error('ExpensesVendorsManagement.submitCorrection: correction failed', {
        kind: dialog.kind,
        entryId: dialog.record.id,
        status: saveError?.status,
        message: saveError?.message,
      });
      const rejected = saveError?.status === 422 ? required.filter((name) => saveError.body?.errors?.[name]) : EMPTY_LIST;
      if (saveError?.status === 422 && saveError.body?.amount_max !== undefined) setRefusedLimits(saveError.body);
      if (rejected.length) markWrong(rejected);
      else setFormError(describeApiError(saveError, t('تعذّر حفظ التصحيح. راجع الحقول ثم أعد المحاولة.', 'The correction could not be saved. Review the fields and try again.')));
    } finally {
      setIsSaving(false);
    }
  }

  const partName = t(...SECTIONS.find(({ id }) => id === section).label);
  // The branch says whose records they are; only a search or a status can hide some of them.
  const searched = needle !== '';
  const clearSearch = () => onFilterChange({ q: '', status: undefined });
  const there = storeId ? <>{t(' في ', ' at ')}<bdi>{storeName(Number(storeId))}</bdi></> : null;

  return (
    <div className={s.page}>
      <PageHead help={t(
        'تظهر القيود عبر الفروع. التصحيح يسجل الفاعل والسبب والقيم قبل وبعد. إلغاء مصروف المندوب يعكس الخصم من الخزينة.',
        'Corrections record who made the change, why, and the previous and new values. Voiding a courier expense reverses the treasury debit.',
      )} />

      <ExpenseFigures totals={ledger?.totals} invoices={invoices} english={english} everywhere={!storeId} />

      <Tabs
        tabs={SECTIONS.map(({ id, label }) => {
          const count = { invoices, expenses, vendors }[id]?.length ?? null;
          return { id, label: t(...label), count: ledger ? count || null : count === null ? null : '—' };
        })}
        activeTab={section}
        onChange={(id) => onFilterChange({ section: id === SECTIONS[0].id ? undefined : id })}
        panelId={panelId}
        label={t('أقسام سجل المصاريف والتجار', 'Expense and vendor sections')}
        end={(
          <PageActions>
            <select className={`${look.field} ${styles.branch}`} name="store_id" aria-label={t('الفرع', 'Branch')} value={storeId} onChange={(event) => onFilterChange({ store_id: event.target.value })}>
              <option value="">{t('كل الفروع', 'All branches')}</option>
              {(data?.stores || []).map((store) => <option key={store.id} value={store.id}>{storeDisplayName(store, english)}</option>)}
            </select>
          </PageActions>
        )}
      />

      <section id={panelId(section)} className={s.workspace} role="tabpanel" aria-label={partName}>
        <div className={s.tools}>
          <h2 className="visually-hidden">{partName}</h2>
          <div className={s.search}>
            <SearchInput name="search" lang={preferences.language} label={t('بحث في السجلات', 'Search records')} value={search} onChange={(q) => onFilterChange({ q })} placeholder={t('ابحث باسم التاجر أو الفرع أو رقم القيد…', 'Search by vendor, branch or entry number…')} />
          </div>
          {section === 'invoices' ? <StatusChips invoices={invoices} value={statusFilter} onChange={(status) => onFilterChange({ status })} english={english} /> : null}
          {section === 'treasury' ? <p className={s.hint}>{t('حركة واحدة فقط لكل قيد. التصحيح يغيّر مبلغها ويحفظ تاريخ الدفع.', 'One movement per entry. A correction changes its amount and keeps the payment date.')}</p> : null}
        </div>

        {error ? (
          <LoadFailure
            inPanel
            title={t('تعذّر تحميل سجل المصاريف وفواتير التجار', 'Expenses and vendor invoices could not be loaded')}
            cause={describeApiError(error, undefined, preferences.language)}
            onRetry={() => setRefreshVersion((version) => version + 1)}
          />
        ) : !ledger ? <p className={s.loading} role="status">{t('جارٍ تحميل السجل…', 'Loading records…')}</p> : null}

        {section === 'invoices' && ledger ? (shownInvoices.length
          ? <InvoicesTable withStore invoices={shownInvoices} english={english} openId={openId} onOpen={setOpenId} />
          : <EmptyList icon={ReceiptText} english={english} filtered={searched || statusFilter !== 'all'} onClear={clearSearch}
              noMatch={t('لا توجد فواتير مطابقة', 'No matching invoices')} none={<>{t('لا توجد فواتير بعد', 'No invoices yet')}{there}</>}
              hint={t('تظهر الفاتورة هنا بعد أن يسجّلها فرع عند استلام البضاعة.', 'An invoice appears here once a store records it when the goods arrive.')} />
        ) : null}

        {section === 'expenses' && ledger ? (shownExpenses.length
          ? <ExpensesTable withStore expenses={shownExpenses} english={english}
              trailOf={(expense) => <AuditTrail entries={expense.corrections} type="expense" orderNumber={expense.order_number} />}
              actionOf={(expense) => <Button size="sm" variant="outline" aria-label={t('تصحيح المصروف', 'Correct expense')} onClick={() => openDialog('expense', expense)}>{t('تصحيح', 'Correct')}</Button>} />
          : <EmptyList icon={Banknote} english={english} filtered={searched} onClear={clearSearch}
              noMatch={t('لا توجد مصاريف مطابقة', 'No matching expenses')} none={<>{t('لا توجد مصاريف بعد', 'No expenses yet')}{there}</>}
              hint={t('يظهر المصروف هنا بعد أن يسجّله فرع.', 'An expense appears here once a store records it.')} />
        ) : null}

        {section === 'treasury' && ledger ? (shownCashOut.length
          ? <CashOutTable rows={shownCashOut} total={needle ? null : ledger.totals.cash_out} english={english} storeOf={(row) => storeName(row.store_id)} />
          : <EmptyList icon={Banknote} english={english} filtered={searched} onClear={clearSearch}
              noMatch={t('لا توجد حركات مطابقة', 'No matching movements')} none={t('لم يخرج نقد من الخزينة بعد', 'No cash has gone out yet')}
              hint={t('تظهر دفعات التجار والمصاريف المدفوعة فقط.', 'Only vendor payments and paid expenses appear here.')} />
        ) : null}

        {section === 'vendors' && ledger ? (shownVendors.length
          ? <VendorsTable vendors={shownVendors} english={english} storesOf={(vendor) => (vendor.store_ids ?? []).map(storeName)}
              onOpen={(vendor) => onFilterChange({ q: vendor.name, section: undefined, status: undefined })} />
          : <EmptyList icon={Store} english={english} filtered={searched} onClear={clearSearch}
              noMatch={t('لا يوجد تاجر مطابق', 'No matching vendor')} none={t('لا يوجد تجار بعد', 'No vendors yet')}
              hint={t('يظهر التاجر هنا مع أول فاتورة له.', 'A vendor appears here with its first invoice.')} />
        ) : null}
      </section>

      {openInvoice ? (
        <InvoicePanel
          withStore
          invoice={openInvoice}
          invoices={shownInvoices}
          english={english}
          suspended={Boolean(dialog)}
          onSelect={setOpenId}
          onClose={() => setOpenId(null)}
          rule={t('التصحيح يغيّر القيد الأصلي ويسجل السبب والفاعل والقيم السابقة. لا ينشئ حركة نقدية إضافية.', 'A correction changes the original entry and records the reason, the person and the previous values. It creates no extra cash movement.')}
          entryEnd={(entry) => (
            <>
              <AuditTrail entries={entry.corrections} type={entry.kind} />
              <Button size="sm" variant="outline" onClick={() => openDialog(entry.kind, entry)}>{t(...CORRECT[entry.kind])}</Button>
            </>
          )}
        />
      ) : null}

      {dialog?.kind === 'expense' ? (
        <ExpenseCorrectionDialog expense={dialog.record} onClose={closeDialog}
          categories={Object.entries(CATEGORIES).map(([value, label]) => ({ value, label: t(...label) }))}
          onSaved={() => {
            closeDialog();
            showToast({ type: 'success', message: t('سُجل تصحيح المصروف.', 'Expense correction saved.') });
            setRefreshVersion((version) => version + 1);
          }} />
      ) : (
        <CorrectionDialog dialog={dialog} due={due} discountMax={discountMax} form={form} formRef={formRef} edited={edited} wrongFields={wrongFields} formError={formError} isSaving={isSaving} onClose={isSaving ? undefined : requestClose} onSubmit={submitCorrection} onChange={setField} english={english} />
      )}
    </div>
  );
}

/** Who corrected an entry, why, and every value before and after (#74). */
function AuditTrail({ entries = EMPTY_LIST, type, orderNumber }) {
  const english = useAuthPreferences().preferences.language === 'en';
  const t = tr(english);
  if (!entries.length) return null;
  const label = (description) => expenseDescription({ order_number: orderNumber, description }, english) || '—';
  const money = (value) => <bdi dir="ltr">{formatCurrency(value)}</bdi>;
  const words = (value) => <bdi>{value || '—'}</bdi>;
  const change = (name, before, after) => <>{name} {before} · {t('بعد:', 'after:')} {after}</>;
  return (
    <div className={s.trail} role="group" aria-label={t('سجل التصحيحات', 'Correction history')}>
      {entries.map((entry) => (
        <div key={entry.id}>
          <span>{t('تصحيح بواسطة', 'Corrected by')} <bdi>{entry.corrected_by_name || t('مستخدم غير معروف', 'an unknown user')}</bdi> · {t('السبب:', 'Reason:')} <bdi>{entry.reason}</bdi></span>
          {type === 'expense' ? <span>{change(t('الوصف قبل:', 'Description before:'), words(label(entry.description_before)), words(label(entry.description_after)))}</span> : null}
          {type === 'expense' ? <span>{change(t('التصنيف قبل:', 'Category before:'), labelOf(CATEGORIES, entry.category_before, english), labelOf(CATEGORIES, entry.category_after, english))}</span> : null}
          {type === 'note' ? null : <span>{change(t('المبلغ قبل:', 'Amount before:'), money(entry.amount_before), money(entry.amount_after))}</span>}
          {type === 'payment' ? <span>{change(t('الملاحظة قبل:', 'Note before:'), words(entry.note_before), words(entry.note_after))}</span> : null}
          {type === 'discount' ? <span>{change(t('سبب الحسم قبل:', 'Discount reason before:'), words(entry.discount_reason_before), words(entry.discount_reason_after))}</span> : null}
          {type === 'note' ? <span>{change(t('النص قبل:', 'Text before:'), words(entry.body_before), words(entry.body_after))}</span> : null}
          <time dateTime={entry.corrected_at}>{dateTimeText(entry.corrected_at, english)}</time>
        </div>
      ))}
    </div>
  );
}

function CorrectionDialog({ dialog, due, discountMax, form, formRef, edited, wrongFields, formError, isSaving, onClose, onSubmit, onChange, english }) {
  const t = tr(english);
  const kind = dialog?.kind;
  const title = kind === 'payment' ? t('تصحيح دفعة تاجر', 'Correct vendor payment') : kind === 'discount' ? t('تصحيح حسم الفاتورة', 'Correct invoice discount') : kind === 'note' ? t('تصحيح ملاحظة الفاتورة', 'Correct invoice note') : '';
  const set = (name) => (event) => onChange(name, event.target.value);
  const errorOf = (name) => {
    if (!wrongFields.includes(name)) return undefined;
    if (kind === 'discount' && name === 'amount' && isAboveDue(form.amount, discountMax)) return isolateMoney(correctedDiscountMessage(english, due, discountMax));
    return name === 'amount' ? moneyAmountMessage(english) : t(...REQUIRED_MESSAGES[name]);
  };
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
      {dialog ? <form id="expense-vendor-correction" ref={formRef} data-edited={edited} className={s.form} onSubmit={onSubmit} noValidate>
        {kind === 'payment' ? <>
          <InputField label={t('المبلغ المصحح', 'Corrected amount')} type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} error={errorOf('amount')} required hint={isolateMoney(dueWithoutPaymentHint(english, due))} />
          <TextArea label={t('ملاحظة الدفعة المصححة', 'Corrected payment note')} autoGrow maxLength={10000} value={form.note || ''} onChange={set('note')} />
        </> : null}
        {kind === 'discount' ? <>
          <InputField label={t('المبلغ المصحح', 'Corrected amount')} type="number" min="0.01" step="0.01" value={form.amount || ''} onChange={set('amount')} error={errorOf('amount')} required hint={isolateMoney(dueWithoutDiscountHint(english, due))} />
          <TextArea label={t('سبب الحسم المصحح', 'Corrected discount reason')} autoGrow maxLength={10000} value={form.discount_reason || ''} onChange={set('discount_reason')} error={errorOf('discount_reason')} required />
        </> : null}
        {kind === 'note' ? <TextArea label={t('نص الملاحظة المصحح', 'Corrected note')} autoGrow maxLength={10000} value={form.body || ''} onChange={set('body')} error={errorOf('body')} required /> : null}
        <TextArea name="reason" label={t('سبب التصحيح', 'Reason for correction')} autoGrow maxLength={10000} value={form.reason || ''} onChange={set('reason')} error={errorOf('reason')} required />
        <p className={s.hint}>{t('سيبقى تاريخ الإدخال أو الدفع الأصلي كما هو، وسيتضمن سجل التدقيق اسم الفاعل والسبب.', 'The original date stays the same. The audit log records your name and reason.')}</p>
        {formError ? <p className={s.wrong} role="alert">{formError}</p> : null}
      </form> : null}
    </Modal>
  );
}
