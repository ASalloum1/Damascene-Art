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
 * @param {string} [warning] — informational text for a valid selection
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
  warning,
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
        aria-describedby={
          [error ? `${selectId}-error` : null, warning ? `${selectId}-warning` : null].filter(Boolean).join(' ') || undefined
        }
        className={[styles.select, error ? styles.selectError : '']
          .filter(Boolean)
          .join(' ')}
      >
        {placeholder ? (
          <option value="">{placeholder}</option>
        ) : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {warning ? (
        <span id={`${selectId}-warning`} className={styles.warning} role="status">
          {warning}
        </span>
      ) : null}
      {error ? (
        <span id={`${selectId}-error`} className={styles.errorMsg} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
