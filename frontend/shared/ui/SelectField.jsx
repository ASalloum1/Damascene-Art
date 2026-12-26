import { useId } from 'react';
import c from './controls.module.css';

/**
 * SelectField — the browser's own list, in our look (styles/selectLists.css), with its name above it.
 *
 * @param {Array<{value, label}>} options
 * @param {string} [placeholder] — text of the empty choice
 * @param {string} [warning] — something to know about a valid choice
 * @param {string} [ariaLabel] — the list's name when no label is shown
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
    <div className={c.group}>
      {label ? (
        <label htmlFor={selectId} className={c.label}>
          {label}{required ? <span className={c.required} aria-hidden="true"> *</span> : null}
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
        aria-describedby={[error ? `${selectId}-error` : null, warning ? `${selectId}-warning` : null].filter(Boolean).join(' ') || undefined}
        className={c.field}
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      {error ? <span id={`${selectId}-error`} className={c.error} role="alert">{error}</span> : null}
      {warning ? <span id={`${selectId}-warning`} className={c.warning} role="status">{warning}</span> : null}
    </div>
  );
}
