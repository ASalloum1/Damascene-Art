import { useId } from 'react';
import { toLatinNum } from './latin.mjs';
import c from './controls.module.css';
import styles from './field.module.css';

/**
 * TextArea — a longer text with its name above it, and a counter once its limit is near.
 *
 * @param {number} [maxLength] — the counter stands there from four fifths of it on
 * @param {boolean} [autoGrow=false] — starts at one line and grows with its text (`growing-note` in shared/base.css)
 * @param {string} [aria-describedby] — ids of text that describes the field
 */
export default function TextArea({
  label,
  placeholder,
  rows = 4,
  value,
  onChange,
  error,
  hint,
  required = false,
  maxLength,
  disabled = false,
  id,
  name,
  autoGrow = false,
  'aria-describedby': describedBy,
  ref,
}) {
  const reactId = useId();
  const areaId = id || reactId;
  const length = value?.length || 0;
  const nearLimit = maxLength && length >= maxLength * .8;
  return (
    <div className={c.group}>
      {label ? (
        <label htmlFor={areaId} className={c.label}>
          {label}{required ? <span className={c.required} aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      <textarea
        ref={ref}
        dir="auto"
        id={areaId}
        name={name}
        placeholder={placeholder || ' '}
        value={value}
        onChange={onChange}
        rows={autoGrow ? 1 : rows}
        disabled={disabled}
        required={required}
        maxLength={maxLength}
        aria-invalid={!!error}
        aria-describedby={[error ? `${areaId}-error` : hint ? `${areaId}-hint` : null, describedBy].filter(Boolean).join(' ') || undefined}
        className={autoGrow ? `${styles.area} growing-note` : styles.area}
      />
      {error || hint || nearLimit ? (
        <div className={styles.foot}>
          {error ? <span id={`${areaId}-error`} className={c.error} role="alert">{error}</span>
            : hint ? <span id={`${areaId}-hint`} className={c.hint}>{hint}</span> : null}
          {nearLimit ? (
            <span className={length >= maxLength ? `${styles.counter} ${styles.counterMax}` : styles.counter}>
              {toLatinNum(length)}/{toLatinNum(maxLength)}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
