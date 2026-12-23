import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import { apiErrorMessage } from '../../../../shared/apiErrorMessages.mjs';
import { focusFirstInvalid } from '../../../../shared/focusFirstInvalid.mjs';
import { isolateMoney } from '../../../../shared/inlineValue.jsx';
import { formatCurrency } from '../../utils/formatters.js';
import { toLatinDecimal } from '../../../../shared/toLatinDigits.mjs';
import { useUnsavedChanges } from '../../../../shared/unsavedChanges.js';
import { correctCourierPayment, correctStoreExpense } from '../../api/adminApi.js';
import Button from '../../components/ui/Button.jsx';
import InputField from '../../components/ui/InputField.jsx';
import Modal from '../../components/ui/Modal.jsx';
import SelectField from '../../components/ui/SelectField.jsx';
import TextArea from '../../components/ui/TextArea.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import styles from './ExpensesVendorsManagement.module.css';

export default function ExpenseCorrectionDialog({ expense, parcel, categories, onClose, onSaved }) {
  const { preferences } = useAuthPreferences();
  const en = preferences.language === 'en';
  const { showToast } = useToast();
  const courier = Boolean(parcel || expense?.order_number);
  const maximum = parcel?.courier_paid_max ?? expense?.courier_paid_max;
  const title = parcel ? (en ? 'Correct courier payment' : 'تصحيح مبلغ المندوب') : (en ? 'Correct expense' : 'تصحيح مصروف');
  const [opened] = useState({
    description: expense?.displayDescription,
    category: expense?.category,
    amount: String(parcel?.courier_paid ?? expense?.amount),
    reason: '',
  });
  const [form, setForm] = useState(opened);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const formRef = useRef(null);
  const amountRef = useRef(null);
  const edited = Object.keys(form).some((name) => form[name] !== opened[name]);
  const { asking, requestClose } = useUnsavedChanges(edited, onClose);
  const close = saving ? undefined : requestClose;
  function change(event) {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: name === 'amount' ? toLatinDecimal(value) : value }));
    setErrors(previous => ({ ...previous, [name]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const reason = form.reason.trim();
    const amount = form.amount.trim();
    const copy = {
      amount: courier
        ? (en ? `Enter 0 to ${formatCurrency(maximum)} with up to two decimal places.` : `أدخل مبلغاً من 0 إلى ${formatCurrency(maximum)} بمنزلتين عشريتين كحد أقصى.`)
        : (en ? 'Enter a positive amount with up to two decimal places.' : 'أدخل مبلغاً موجباً بمنزلتين عشريتين كحد أقصى.'),
      reason: en ? 'Enter the reason for the correction.' : 'أدخل سبب التصحيح.',
      description: en ? 'Enter the expense description.' : 'أدخل وصف المصروف.',
      category: en ? 'Select an expense category.' : 'اختر تصنيف المصروف.',
    };
    const invalid = {};
    if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(amount) || (!courier && Number(amount) === 0)
      || (courier && Number(amount) > Number(maximum))) invalid.amount = copy.amount;
    if (!reason) invalid.reason = copy.reason;
    if (expense && !form.description.trim()) invalid.description = copy.description;
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      Array.from(event.currentTarget.elements).find(field => invalid[field.name])?.focus();
      return;
    }

    setSaving(true);
    try {
      if (parcel) {
        const [, refusalId] = parcel.id.split(':');
        await correctCourierPayment(refusalId, { courier_paid: amount, reason });
      } else {
        const description = form.description.trim();
        await correctStoreExpense(expense.id, {
          // An amount-only correction must not save the localized label as free text.
          description: description === expense.displayDescription ? expense.description : description,
          category: form.category, amount, reason,
        });
      }
      onSaved();
    } catch (error) {
      const fields = {};
      if (error.status === 422) {
        for (const key of Object.keys(error.body?.errors ?? {})) {
          const field = key === 'courier_paid' ? 'amount' : key;
          if (copy[field]) fields[field] = copy[field];
        }
      }
      // The fields are marked and enabled on screen before the focus moves to the first wrong one.
      flushSync(() => {
        setErrors(fields);
        setSaving(false);
      });
      if (Object.keys(fields).length) focusFirstInvalid(formRef);
      else showToast({ type: 'error', message: apiErrorMessage(error, { lang: preferences.language }) });
    }
  }

  return (
    <Modal isOpen suspended={asking} onClose={close} title={title} size="md" initialFocus={amountRef}
      closeLabel={en ? 'Close' : 'إغلاق'} backdropClassName={styles.correction}
      closeOnBackdrop={!saving} footer={
        <>
          <Button variant="ghost" onClick={close} disabled={saving}>{en ? 'Cancel' : 'إلغاء'}</Button>
          <Button type="submit" form="expense-vendor-correction" loading={saving}>{en ? 'Save correction' : 'حفظ التصحيح'}</Button>
        </>
      }>
      <form id="expense-vendor-correction" ref={formRef} className={styles.form} data-edited={edited} onSubmit={submit} autoComplete="off" noValidate>
        {expense && <>
          <InputField name="description" autoComplete="off" label={en ? 'Corrected expense description' : 'وصف المصروف المصحح'} value={form.description} onChange={change} error={errors.description} required maxLength={255} disabled={saving} />
          <SelectField name="category" label={en ? 'Category' : 'التصنيف'} value={form.category} onChange={change} options={categories} required disabled={courier || saving} error={errors.category} />
        </>}
        <InputField ref={amountRef} name="amount" autoComplete="off" label={en ? 'Corrected amount' : 'المبلغ المصحح'}
          type={courier ? 'text' : 'number'} min={courier ? undefined : '0.01'} step={courier ? undefined : '0.01'}
          inputMode="decimal" dir="ltr" value={form.amount} onChange={change} required disabled={saving} error={errors.amount && isolateMoney(errors.amount)} />
        <TextArea name="reason" label={en ? 'Reason for correction' : 'سبب التصحيح'} rows={3} maxLength={10000} value={form.reason} onChange={change} required disabled={saving} error={errors.reason} />
        <p className={styles.formHint}>{courier
          ? (en ? 'Enter 0 to void the expense and reverse the treasury debit. A new expense is dated today.' : 'أدخل 0 لإلغاء المصروف وعكس الخصم من الخزينة. يُسجّل المصروف الجديد بتاريخ اليوم.')
          : (en ? 'The original payment date stays the same. The audit log records your name and reason.' : 'سيبقى تاريخ الإدخال أو الدفع الأصلي كما هو، وسيتضمن سجل التدقيق اسم الفاعل والسبب.')}</p>
      </form>
    </Modal>
  );
}
