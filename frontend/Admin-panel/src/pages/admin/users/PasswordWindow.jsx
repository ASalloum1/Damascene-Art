import { useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { focusFirstInvalid } from '../../../../../shared/focusFirstInvalid.mjs';
import { useUnsavedChanges } from '../../../../../shared/unsavedChanges.js';
import { resetUserPassword, serverFieldErrors } from '../../../api/adminApi.js';
import Button from '../../../components/ui/Button.jsx';
import InputField from '../../../components/ui/InputField.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { passwordErrors, passwordMessage } from './UserForm.jsx';
import s from './Accounts.module.css';

const EMPTY = { password: '', passwordConfirmation: '' };

/** The admin gives somebody a new password, for a person who can no longer sign in. */
export default function PasswordWindow({ user, en, lang, dialogProps, onClose }) {
  const { showToast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const element = useRef(null);
  const edited = Boolean(form.password || form.passwordConfirmation);
  const changes = useUnsavedChanges(edited, onClose);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    // ADR 0034: as in the user form, the mismatch error belongs to both password fields.
    setErrors((current) => ({ ...current, [field]: undefined, ...(field === 'password' ? { passwordConfirmation: undefined } : null) }));
  }
  const bind = (field) => ({ name: field, type: 'password', autoComplete: 'new-password', required: true, value: form[field], error: errors[field], onChange: (event) => update(field, event.target.value) });

  async function save(event) {
    event.preventDefault();
    const found = passwordErrors(form, en);
    setErrors((current) => ({ ...current, ...found }));
    if (Object.keys(found).length > 0) {
      focusFirstInvalid(element);
      return;
    }
    setSaving(true);
    try {
      await resetUserPassword(user.id, form.password, form.passwordConfirmation);
      showToast({ message: <>{en ? 'Password reset for' : 'تم تعيين كلمة مرور جديدة لـ'} <bdi>{user.fullName}</bdi></>, type: 'success' });
      onClose();
    } catch (error) {
      console.error(`PasswordWindow.save: user ${user.id}`, error);
      if (error?.status === 422) {
        setErrors(serverFieldErrors(error, { password: 'password' }, { password: passwordMessage(en) }));
        focusFirstInvalid(element);
      }
      showToast({ message: apiErrorMessage(error, { lang }), type: 'error' });
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen onClose={saving ? undefined : changes.requestClose} title={en ? 'Reset password' : 'إعادة تعيين كلمة المرور'} {...dialogProps} size="sm"
      footer={(
        <>
          <Button variant="ghost" onClick={changes.requestClose} disabled={saving}>{en ? 'Cancel' : 'إلغاء'}</Button>
          <Button type="submit" form="reset-password-form" icon={KeyRound} loading={saving}>{en ? 'Reset password' : 'إعادة التعيين'}</Button>
        </>
      )}
    >
      <form ref={element} id="reset-password-form" className={s.password} data-edited={edited} onSubmit={save} noValidate>
        <p className={s.ability}>
          {en ? 'This replaces the password of' : 'ستُستبدل كلمة مرور'} <strong><bdi>{user.fullName}</bdi></strong> (<bdi dir="ltr">{user.email}</bdi>).{' '}
          {en ? 'They are signed out of every device at once, so give them the new one yourself.' : 'يُسجَّل خروجه من كل جهاز في الحال، فأبلغه بالكلمة الجديدة بنفسك.'}
        </p>
        <InputField label={en ? 'New password' : 'كلمة المرور الجديدة'} placeholder={en ? 'At least 8 characters' : 'على الأقل 8 أحرف'} {...bind('password')} />
        <InputField label={en ? 'Confirm password' : 'تأكيد كلمة المرور'} placeholder={en ? 'Repeat password' : 'أعد إدخال كلمة المرور'} {...bind('passwordConfirmation')} />
      </form>
    </Modal>
  );
}
