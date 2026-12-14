import { useId } from 'react';
import styles from './SelectField.module.css';

/**
 * SelectField — native select with a label and validation
 *
 * @param {string} label — Arabic label
 * @param {Array<{value, label}>} options
 * @param {string} value — controlled value
 * @param {function} onChange
 * @param {string} [placeholder] — default empty option text
 * @param {string} [error]
 * @param {boolean} [required=false]
 * @param {boolean} [disabled=false]
 * @param {string} [ariaLabel] — the select's name when no label is shown
 */
export default function SelectField({
  label,
  options = [],
  value,
  onChange,
  placeholder,
  error,
  required = false,
  disabled = false,
  id,
  name,
  ariaLabel,
}) {
  const reactId = useId();
  const selectId = id || reactId;

  return (
    <div className={styles.fieldGroup}>
      {label ? (
        <label htmlFor={selectId} className={styles.label}>
          {label}
          {required ? <span className={styles.required} aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      <select
        id={selectId}
        name={name}
        value={value}
        onChange={onChange}
        disabled={disabled}
        required={required}
        aria-label={label ? undefined : ariaLabel}
        aria-invalid={!!error}
        className={[styles.select, error ? styles.selectError : '']
          .filter(Boolean)
          .join(' ')}
      >
        {placeholder ? (
          <option value="">{placeholder}</option>
        ) : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} dir={opt.dir}>
            {opt.label}
          </option>
        ))}
      </select>
      {error ? (
        <span className={styles.errorMsg} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
