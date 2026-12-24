import { useId, useState } from 'react';
import PasswordReveal from '../../../../shared/PasswordReveal.jsx';
import styles from './InputField.module.css';

/**
 * InputField — labeled text input with error/hint support
 *
 * @param {string} label — Arabic field label
 * @param {string} [type='text'] — input type; a password field gets the show/hide eye by itself
 * @param {string} [placeholder] — Arabic placeholder
 * @param {string} value — controlled value
 * @param {function} onChange — change handler
 * @param {string} [error] — Arabic error message
 * @param {boolean} [required=false] — shows asterisk on label
 * @param {boolean} [disabled=false]
 * @param {string} [hint] — optional hint text below input
 * @param {string} [id] — input id (auto-generated if not provided)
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
    <div className={styles.fieldGroup}>
      {label ? (
        <label htmlFor={inputId} className={styles.label}>
          {label}
          {required ? <span className={styles.required} aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      {/* A password is typed from the left in both languages, so its eye is always on the right. */}
      <div className={styles.inputWrapper} dir={isPassword ? 'ltr' : undefined}>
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
          aria-describedby={
            [error ? `${inputId}-error` : hint ? `${inputId}-hint` : null, describedBy].filter(Boolean).join(' ') || undefined
          }
          className={[
            styles.input,
            error ? styles.inputError : '',
            isPassword ? styles.hasEye : '',
          ].filter(Boolean).join(' ')}
          {...rest}
        />
        {isPassword ? (
          <div className={styles.eye}><PasswordReveal shown={shown} onToggle={() => setShown(!shown)} /></div>
        ) : null}
      </div>
      {error ? (
        <span id={`${inputId}-error`} className={styles.errorMsg} role="alert">
          {error}
        </span>
      ) : null}
      {hint ? (!error ? (
        <span id={`${inputId}-hint`} className={styles.hint}>
          {hint}
        </span>
      ) : null) : null}
    </div>
  );
}
