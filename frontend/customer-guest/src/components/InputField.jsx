import { useId } from 'react';
import styles from './InputField.module.css';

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
  suffix,
  ...rest
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const errorId = `${fieldId}-error`;
  const hintId = `${fieldId}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  // A phone number reads left to right in Arabic too (owner, 12 Dec 2026, 11هـ).
  const ltr = type === 'tel';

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
            type={type}
            placeholder={placeholder}
            dir={ltr ? 'ltr' : undefined}
            className={[
              styles.field,
              ltr ? styles.ltrValue : '',
              error ? styles.inputError : '',
              suffix ? styles.hasSuffix : '',
            ].filter(Boolean).join(' ')}
            value={value}
            onChange={onChange}
            disabled={disabled}
            required={required}
            aria-invalid={!!error}
            aria-describedby={describedBy}
            {...rest}
          />
        )}
        {suffix ? <div className={styles.suffix}>{suffix}</div> : null}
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
