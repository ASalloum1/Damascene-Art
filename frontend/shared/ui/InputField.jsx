import { useId, useState } from 'react';
import PasswordReveal from '../PasswordReveal.jsx';
import c from './controls.module.css';
import styles from './field.module.css';

/**
 * InputField — a field with its name above it, and under it a hint or what is wrong.
 *
 * @param {string} label
 * @param {string} [type='text'] — a password field gets the show/hide eye by itself
 * @param {string} [error] — replaces the hint
 * @param {boolean} [required=false] — shows an asterisk on the label
 */
export default function InputField({
  label,
  type = 'text',
  placeholder,
  value,
  onChange,
  error,
  required = false,
  disabled = false,
  hint,
  id,
  name,
  'aria-describedby': describedBy,
  ...rest
}) {
  const reactId = useId();
  const inputId = id || reactId;
  const [shown, setShown] = useState(false);
  const isPassword = type === 'password';
  return (
    <div className={c.group}>
      {label ? (
        <label htmlFor={inputId} className={c.label}>
          {label}{required ? <span className={c.required} aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      <div className={styles.inputBox} dir={isPassword ? 'ltr' : undefined}>
        <input
          dir={['email', 'tel', 'url', 'password'].includes(type) ? 'ltr' : 'auto'}
          id={inputId}
          name={name}
          type={isPassword && shown ? 'text' : type}
          spellCheck={isPassword ? false : undefined}
          placeholder={placeholder || ' '}
          value={value}
          onChange={onChange}
          disabled={disabled}
          required={required}
          aria-invalid={!!error}
          aria-describedby={[error ? `${inputId}-error` : hint ? `${inputId}-hint` : null, describedBy].filter(Boolean).join(' ') || undefined}
          className={isPassword ? `${c.field} ${styles.withEye}` : c.field}
          {...rest}
        />
        {isPassword ? <div className={styles.eye}><PasswordReveal shown={shown} onToggle={() => setShown(!shown)} /></div> : null}
      </div>
      {error ? <span id={`${inputId}-error`} className={c.error} role="alert">{error}</span> : null}
      {hint && !error ? <span id={`${inputId}-hint`} className={c.hint}>{hint}</span> : null}
    </div>
  );
}
