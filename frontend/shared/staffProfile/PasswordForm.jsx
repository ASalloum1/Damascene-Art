import { useRef, useState } from 'react';
import { staffSession } from '../browserStaffSession.mjs';
import { focusFirstInvalid } from '../focusFirstInvalid.mjs';
import { passwordFieldErrors } from '../passwordFieldErrors.mjs';
import { EMPTY_PASSWORD_FORM, passwordChangeError, passwordFormError, passwordPayload, passwordStrength } from '../staffProfile.mjs';
import Button from '../ui/Button.jsx';
import InputField from '../ui/InputField.jsx';
import { savePassword } from './profileApi.js';
import s from './ProfilePage.module.css';

export default function PasswordForm({ email, role, copy, notify }) {
  const [values, setValues] = useState(EMPTY_PASSWORD_FORM);
  const [errors, setErrors] = useState({});
  const [failed, setFailed] = useState('');
  const [saving, setSaving] = useState(false);
  const form = useRef(null);
  const field = (name) => ({
    type: 'password', dir: 'ltr', label: copy[LABELS[name]], value: values[name], error: errors[name],
    onChange: (event) => {
      setValues({ ...values, [name]: event.target.value });
      setErrors({ ...errors, [name]: undefined });
    },
  });

  /** Under the field it is about, otherwise over the button. */
  function refuse(message) {
    const fields = passwordFieldErrors(message, values, copy);
    setErrors(fields);
    if (Object.keys(fields).length > 0) focusFirstInvalid(form);
    else setFailed(message);
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setFailed('');
    const problem = passwordFormError(values, copy);
    if (problem) {
      refuse(problem);
      return;
    }
    setSaving(true);
    try {
      await savePassword(role, passwordPayload(values));
    } catch (error) {
      console.error('PasswordForm.save: the password was not changed', { role, status: error?.status, message: error?.serverMessage });
      refuse(passwordChangeError(error, copy));
      setSaving(false);
      return;
    }
    // The server ended every session of this account, this one too: the check leads to the sign-in page.
    setValues(EMPTY_PASSWORD_FORM);
    notify({ message: copy.passwordChanged, type: 'success' });
    void staffSession.check();
  }

  return (
    <form ref={form} className={s.form} onSubmit={save} noValidate data-edited={Object.values(values).some(Boolean)}>
      {/* A password manager reads here whose password this is. */}
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      <div className={s.fields}>
        <InputField {...field('current')} autoComplete="current-password" hint={role === 'admin' ? undefined : copy.passwordForgotten} />
        <div>
          <InputField {...field('newPass')} autoComplete="new-password" hint={copy.passwordRule} />
          <Strength password={values.newPass} labels={copy.strength} />
        </div>
        <InputField {...field('confirm')} autoComplete="new-password" />
      </div>
      {failed ? <p className={s.failed} role="alert">{failed}</p> : null}
      <div className={s.actions}>
        <Button type="submit" loading={saving}>{saving ? copy.updatingPassword : copy.updatePassword}</Button>
      </div>
    </form>
  );
}

const LABELS = { current: 'currentPassword', newPass: 'newPassword', confirm: 'confirmPassword' };

function Strength({ password, labels }) {
  const strength = passwordStrength(password);
  if (!strength) return null;
  return (
    <div className={s.strength} data-strength={strength}>
      <span aria-hidden="true">{labels.slice(1).map((label, index) => <i key={label} data-on={index < strength} />)}</span>
      <small aria-live="polite">{labels[strength]}</small>
    </div>
  );
}
