import { useRef, useState } from 'react';
import { draftChanged } from '../draftChanged.mjs';
import { focusFirstInvalid } from '../focusFirstInvalid.mjs';
import { profileFormErrors, profileFormFromProfile, profilePayload, profileSaveErrors } from '../staffProfile.mjs';
import Button from '../ui/Button.jsx';
import InputField from '../ui/InputField.jsx';
import { saveProfile } from './profileApi.js';
import s from './ProfilePage.module.css';

const FIELDS = [
  ['firstName', { required: true, autoComplete: 'given-name' }],
  ['lastName', { required: true, autoComplete: 'family-name' }],
  ['phone', { type: 'tel', autoComplete: 'tel' }],
  ['email', { type: 'email', required: true, autoComplete: 'email' }],
  ['address', { autoComplete: 'street-address' }],
];

export default function PersonalForm({ profile, role, copy, notify, onSaved }) {
  const saved = profileFormFromProfile(profile);
  // Null until somebody types, so a profile that comes again shows its own values.
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [failed, setFailed] = useState('');
  const [saving, setSaving] = useState(false);
  const form = useRef(null);
  const values = draft ?? saved;
  const edited = draftChanged(values, saved);

  function change(field, value) {
    setDraft({ ...values, [field]: value });
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function undo() {
    setDraft(null);
    setErrors({});
    setFailed('');
    form.current.querySelector('input').focus();
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setFailed('');
    const wrong = profileFormErrors(values, copy);
    setErrors(wrong);
    if (Object.keys(wrong).length > 0) {
      focusFirstInvalid(form);
      return;
    }
    setSaving(true);
    try {
      onSaved(await saveProfile(role, profilePayload(values)));
      setDraft(null);
      notify({ message: copy.saved, type: 'success' });
    } catch (error) {
      console.error('PersonalForm.save: the profile was not saved', { role, status: error?.status, message: error?.serverMessage });
      const { message, fields } = profileSaveErrors(error, copy);
      setErrors(fields);
      if (Object.keys(fields).length > 0) focusFirstInvalid(form);
      else setFailed(message);
    } finally {
      setSaving(false);
    }
  }

  const emailHint = values.email.trim() === saved.email ? copy.emailHint : copy.emailChanged;
  return (
    <form ref={form} className={s.form} onSubmit={save} noValidate data-edited={edited}>
      <div className={s.fields}>
        {FIELDS.map(([field, rest]) => (
          <div key={field} className={field === 'address' ? s.long : undefined}>
            <InputField label={copy[field]} value={values[field]} error={errors[field]}
              hint={field === 'email' ? emailHint : undefined} onChange={(event) => change(field, event.target.value)} {...rest} />
          </div>
        ))}
      </div>
      {failed ? <p className={s.failed} role="alert">{failed}</p> : null}
      <div className={s.actions}>
        <Button type="submit" loading={saving}>{saving ? copy.saving : copy.save}</Button>
        {edited && !saving ? <Button variant="ghost" onClick={undo}>{copy.undo}</Button> : null}
      </div>
    </form>
  );
}
