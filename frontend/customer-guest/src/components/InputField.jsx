import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAccountLanguage } from '../pages/customerAccount/format.js';
import styles from './InputField.module.css';

const REVEAL_COPY = {
  ar: { show: 'إظهار كلمة المرور', hide: 'إخفاء كلمة المرور' },
  en: { show: 'Show password', hide: 'Hide password' },
};

const ALWAYS_LTR = new Set(['email', 'tel', 'url', 'password']);

// A shown password is plain text to the browser, which must neither correct it nor send it to a spelling service.
const AS_TYPED = { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false };

/** The eye of every password field (owner, 2026-12-23). */
function RevealButton({ shown, onToggle, disabled }) {
  const copy = REVEAL_COPY[useAccountLanguage().lang];
  const Icon = shown ? EyeOff : Eye;
  return (
    <button
      type="button"
      className={styles.reveal}
      onClick={onToggle}
      // Somebody who is typing stays in the field, and a phone keeps its keyboard open.
      onMouseDown={(event) => event.preventDefault()}
      disabled={disabled}
      aria-label={shown ? copy.hide : copy.show}
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}

export function InputField({
  label,
  type = 'text',
  placeholder,
  textarea = false,
  rows = 4,
  select = false,
  options = [],
  id,
  name,
  value = '',
  onChange,
  disabled = false,
  error,
  hint,
  required = false,
  dir = 'auto',
  ...rest
}) {
  const [shown, setShown] = useState(false);
  const generatedId = useId();
  const fieldId = id || generatedId;
  const errorId = `${fieldId}-error`;
  const hintId = `${fieldId}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  const isPassword = type === 'password';
  // Free text starts on the side of its language. A browser takes an empty "auto" field for English,
  // so until something is typed the cursor and the placeholder follow the page (owner, 2026-12-23).
  const textDir = dir === 'auto' && value === '' ? undefined : dir;

  return (
    <div className={styles.wrapper}>
      {label ? (
        <label htmlFor={fieldId} className={styles.label}>
          {label}
          {required ? <span className={styles.required} aria-hidden="true"> *</span> : null}
        </label>
      ) : null}

      <div className={styles.inputWrapper}>
        {textarea ? (
          <textarea
            dir={textDir}
            id={fieldId}
            name={name}
            placeholder={placeholder}
            rows={rows}
            className={[
              styles.field,
              error ? styles.inputError : '',
            ].filter(Boolean).join(' ')}
            value={value}
            onChange={onChange}
            disabled={disabled}
            required={required}
            aria-invalid={!!error}
            aria-describedby={describedBy}
            {...rest}
          />
        ) : select ? (
          <select
            id={fieldId}
            name={name}
            className={[
              styles.field,
              styles.select,
              error ? styles.inputError : '',
            ].filter(Boolean).join(' ')}
            value={value}
            onChange={onChange}
            disabled={disabled}
            required={required}
            aria-invalid={!!error}
            aria-describedby={describedBy}
            {...rest}
          >
            {placeholder ? (
              <option value="" disabled>
                {placeholder}
              </option>
            ) : null}
            {options.map((opt) => {
              // A plain string, or { value, label } to show a translated label for a stable value.
              const value = typeof opt === 'object' ? opt.value : opt;
              return (
                <option key={value} value={value}>
                  {typeof opt === 'object' ? opt.label : opt}
                </option>
              );
            })}
          </select>
        ) : (
          <input
            id={fieldId}
            name={name}
            type={isPassword && shown ? 'text' : type}
            placeholder={placeholder}
            dir={ALWAYS_LTR.has(type) ? 'ltr' : textDir}
            className={[
              styles.field,
              error ? styles.inputError : '',
              isPassword ? styles.password : '',
            ].filter(Boolean).join(' ')}
            value={value}
            onChange={onChange}
            disabled={disabled}
            required={required}
            aria-invalid={!!error}
            aria-describedby={describedBy}
            {...(isPassword ? AS_TYPED : null)}
            {...rest}
          />
        )}
        {isPassword ? <RevealButton shown={shown} onToggle={() => setShown((isShown) => !isShown)} disabled={disabled} /> : null}
      </div>
      {error ? (
        <span id={errorId} className={styles.errorMsg} role="alert">
          {error}
        </span>
      ) : null}
      {hint && !error ? (
        <span id={hintId} className={styles.hint}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export default InputField;
