// The window that adds an account or changes one. Beside a choice that does more than fill its field, it says what
// saving will do.
import { useRef, useState } from 'react';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { draftChanged } from '../../../../../shared/draftChanged.mjs';
import { focusFirstInvalid } from '../../../../../shared/focusFirstInvalid.mjs';
import { useUnsavedChanges } from '../../../../../shared/unsavedChanges.js';
import { createUser, fetchUsers, serverFieldErrors, updateUser } from '../../../api/adminApi.js';
import Button from '../../../components/ui/Button.jsx';
import InputField from '../../../components/ui/InputField.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import SelectField from '../../../components/ui/SelectField.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { ABILITIES, ROLES, saveEffects } from './accountText.mjs';
import s from './Accounts.module.css';

const EMPTY = { firstName: '', lastName: '', email: '', phone: '', password: '', passwordConfirmation: '', role: '', storeId: '', status: 'active' };

/** What the form shows before anything is typed: empty while adding, the account's values while editing. */
const formOf = (user) => (user ? {
  ...EMPTY,
  firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone, role: user.roleKey, status: user.statusKey,
  // Only a store manager's branch is a choice here; an online manager's Online store is not (#332).
  storeId: user.roleKey === 'store-manager' && user.storeId ? String(user.storeId) : '',
} : { ...EMPTY });

const SERVER_FIELD = {
  first_name: 'firstName', last_name: 'lastName', email: 'email', phone: 'phone', password: 'password', role: 'role', status: 'status', store_id: 'storeId',
};

// #335: the backend refuses a role change on `role` when the Online store already has a manager (Q2) or when
// a store manager still runs a branch (review S4). Returns the page's own text, or null for another refusal.
async function roleRefusal(error, en, user) {
  if (error?.status !== 422) return null;
  const text = String(error.body?.errors?.role ?? '');
  if (/already assigned/i.test(text)) {
    const message = en ? 'The online store already has a manager' : 'يوجد مدير للمتجر الإلكتروني بالفعل';
    try {
      // Another admin may have replaced the manager since this form opened.
      const { users } = await fetchUsers({ role: 'online-manager' });
      const name = users.find((other) => other.store && other.id !== user?.id)?.full_name;
      return name ? <>{message}: <bdi>{name}</bdi></> : message;
    } catch (lookupError) {
      console.error('UserForm.roleRefusal: online manager lookup failed', lookupError?.status);
      return message;
    }
  }
  if (/branch before/i.test(text)) return en ? "Remove the manager's branch first, then change the role" : 'أزِل ربط المدير بالفرع أولاً ثم غيّر دوره';
  return null;
}

const tooShort = (en) => (en ? 'Use at least 8 characters' : 'كلمة المرور يجب أن تكون 8 أحرف على الأقل');
const mismatch = (en) => (en ? 'Passwords do not match' : 'كلمتا المرور غير متطابقتين');

export const passwordMessage = (en) => (text) => (/confirm/i.test(text) ? mismatch(en) : tooShort(en));

/** The mistakes in a new password and its repetition. */
export function passwordErrors({ password, passwordConfirmation }, en) {
  return {
    ...(password.length < 8 ? { password: tooShort(en) } : {}),
    ...(password !== passwordConfirmation ? { passwordConfirmation: mismatch(en) } : {}),
  };
}

function serverMessages(en, roleError) {
  const check = en ? 'Check this value' : 'القيمة غير مقبولة، راجعها';
  return {
    ...Object.fromEntries(Object.keys(SERVER_FIELD).map((key) => [key, check])),
    role: roleError ?? check,
    email: (text) => (/taken/i.test(text) ? (en ? 'This email is already in use' : 'هذا البريد مستخدم لحساب آخر') : (en ? 'Enter a valid email address' : 'أدخل بريدًا إلكترونيًا صالحًا')),
    password: passwordMessage(en),
    store_id: en ? 'The selected store no longer exists' : 'المتجر المختار غير موجود',
  };
}

function formErrors(form, isNew, en) {
  return {
    ...(form.firstName.trim() ? {} : { firstName: en ? 'Enter first name' : 'أدخل الاسم الأول' }),
    ...(form.lastName.trim() ? {} : { lastName: en ? 'Enter last name' : 'أدخل اسم العائلة' }),
    ...(/^\S+@\S+\.\S+$/.test(form.email.trim()) ? {} : { email: en ? 'Enter a valid email address' : 'أدخل بريدًا إلكترونيًا صالحًا' }),
    ...(form.role ? {} : { role: en ? 'Select a role' : 'اختر الدور' }),
    ...(isNew ? passwordErrors(form, en) : {}),
  };
}

const fieldsOf = (form) => ({
  first_name: form.firstName.trim(),
  last_name: form.lastName.trim(),
  email: form.email.trim(),
  phone: form.phone.trim() || null,
  role: form.role,
  status: form.status,
  // Only a store manager is linked to a store; the backend moves the
  // chosen store to this manager, and `null` («بدون متجر») releases it.
  ...(form.role === 'store-manager' ? { store_id: form.storeId ? Number(form.storeId) : null } : {}),
});

/**
 * @param {object | null} user — null adds one
 * @param {boolean} own — the reader's own account: the server refuses another role and a stop from here
 * @param {string} [role] — chosen from the start while adding
 * @param {function} onSaved — (fields), after the window has closed
 */
export default function UserForm({ user, own, role = '', stores, statuses, en, lang, dialogProps, onClose, onSaved }) {
  const { showToast } = useToast();
  const isNew = user === null;
  const [start] = useState(() => ({ ...formOf(user), ...(isNew ? { role } : {}) }));
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const element = useRef(null);
  const edited = draftChanged(form, start);
  const changes = useUnsavedChanges(edited, onClose);
  const effects = saveEffects(user, form, stores, en);

  function update(field, value) {
    const leavesStore = field === 'role' && value !== 'store-manager';
    setForm((current) => ({ ...current, [field]: value, ...(leavesStore ? { storeId: '' } : null) }));
    // ADR 0034: a field's error goes when that field's value changes; leaving the store manager role empties the
    // store, and the mismatch error belongs to both password fields.
    setErrors((current) => ({
      ...current, [field]: undefined, ...(leavesStore ? { storeId: undefined } : null), ...(field === 'password' ? { passwordConfirmation: undefined } : null),
    }));
  }
  const bind = (field) => ({ name: field, value: form[field], error: errors[field], onChange: (event) => update(field, event.target.value) });

  async function save(event) {
    event.preventDefault();
    const found = formErrors(form, isNew, en);
    // ADR 0034: errors on unchanged fields stay until the server's answer replaces them.
    setErrors((current) => ({ ...current, ...found }));
    if (Object.keys(found).length > 0) {
      focusFirstInvalid(element);
      return;
    }
    const fields = fieldsOf(form);
    setSaving(true);
    try {
      if (isNew) {
        await createUser({ ...fields, password: form.password, password_confirmation: form.passwordConfirmation });
        showToast({ message: <>{en ? 'User added' : 'تمت إضافة المستخدم'} <bdi>{fields.first_name} {fields.last_name}</bdi></>, type: 'success' });
      } else {
        await updateUser(user.id, fields);
        showToast({ message: en ? 'User changes saved' : 'تم حفظ تعديلات المستخدم', type: 'success' });
      }
      // The page may go to the account's own list, and nothing typed is lost by then.
      changes.closeSaved();
      onSaved(fields);
    } catch (error) {
      console.error(`UserForm.save: ${isNew ? 'create' : `update ${user.id}`} failed`, error);
      // ADR 0034: only a 422 answers for the fields; another failure leaves their lines as they were.
      const roleError = await roleRefusal(error, en, user);
      if (error?.status === 422) {
        setErrors(serverFieldErrors(error, SERVER_FIELD, serverMessages(en, roleError)));
        focusFirstInvalid(element);
      }
      showToast({ message: roleError ?? apiErrorMessage(error, { lang }), type: 'error' });
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen onClose={saving ? undefined : changes.requestClose}
      title={isNew ? (en ? 'Add user' : 'إضافة مستخدم جديد') : (en ? 'Edit user' : 'تعديل بيانات المستخدم')}
      {...dialogProps}
      footer={(
        <>
          <Button variant="ghost" onClick={changes.requestClose} disabled={saving}>{en ? 'Cancel' : 'إلغاء'}</Button>
          <Button type="submit" form="user-form" loading={saving}>{isNew ? (en ? 'Add user' : 'إضافة المستخدم') : (en ? 'Save changes' : 'حفظ التعديلات')}</Button>
        </>
      )}
    >
      {/* Owner review 2026-12-20: the fields sit in three titled groups; role and status share a row. */}
      <form ref={element} id="user-form" className={s.form} data-edited={edited} onSubmit={save} noValidate>
        <fieldset>
          <legend>{en ? 'Personal details' : 'البيانات الشخصية'}</legend>
          <InputField label={en ? 'First name' : 'الاسم الأول'} placeholder={en ? 'Enter first name' : 'أدخل الاسم الأول'} required {...bind('firstName')} />
          <InputField label={en ? 'Last name' : 'اسم العائلة'} placeholder={en ? 'Enter last name' : 'أدخل اسم العائلة'} required {...bind('lastName')} />
          <InputField label={en ? 'Email' : 'البريد الإلكتروني'} type="email" spellCheck={false} placeholder="example@email.com" required {...bind('email')} />
          <InputField label={en ? 'Phone' : 'رقم الهاتف'} type="tel" placeholder={en ? 'Optional' : 'اختياري'} {...bind('phone')} />
        </fieldset>
        {isNew ? (
          <fieldset>
            <legend>{en ? 'Sign-in details' : 'بيانات الدخول'}</legend>
            <InputField label={en ? 'Password' : 'كلمة المرور'} type="password" placeholder={en ? 'At least 8 characters' : 'على الأقل 8 أحرف'} autoComplete="new-password" required {...bind('password')} />
            <InputField label={en ? 'Confirm password' : 'تأكيد كلمة المرور'} type="password" placeholder={en ? 'Repeat password' : 'أعد إدخال كلمة المرور'} autoComplete="new-password" required {...bind('passwordConfirmation')} />
          </fieldset>
        ) : null}
        <fieldset>
          <legend>{en ? 'Access' : 'الصلاحيات'}</legend>
          <SelectField label={en ? 'Role' : 'الدور'} placeholder={en ? 'Select a role' : 'اختر الدور'} disabled={own} required warning={effects.role.join(' ')}
            options={Object.entries(ROLES).map(([value, names]) => ({ value, label: names[Number(en)] }))} {...bind('role')} />
          <SelectField label={en ? 'Status' : 'الحالة'} options={statuses} disabled={own} warning={effects.status.join(' ')} {...bind('status')} />
          {form.role ? <p className={s.ability}>{ABILITIES[form.role][Number(en)]}</p> : null}
          {own ? <p className={s.ability}>{en ? 'This is your account: you cannot change your role or disable it here.' : 'هذا حسابك: لا تستطيع تغيير دورك أو تعطيله من هنا.'}</p> : null}
          {form.role === 'store-manager' ? (
            <div className={s.wide}>
              <SelectField label={en ? 'Store' : 'المتجر'} placeholder={en ? 'No store' : 'بدون متجر'} warning={effects.storeId.join(' ')}
                options={stores.map(({ id, name }) => ({ value: String(id), label: name }))} {...bind('storeId')} />
            </div>
          ) : null}
          {form.role === 'online-manager' && user?.roleKey !== 'online-manager'
            ? <p className={s.ability} role="status">{en ? 'This account will be linked to the online store automatically.' : 'سيُربط هذا الحساب تلقائياً بالمتجر الإلكتروني.'}</p> : null}
        </fieldset>
      </form>
    </Modal>
  );
}
