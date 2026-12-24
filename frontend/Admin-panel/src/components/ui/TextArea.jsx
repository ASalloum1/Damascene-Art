import { useId, useLayoutEffect, useRef } from 'react';
import styles from './TextArea.module.css';
import { toLatinNum } from '../../utils/formatters.js';

function fitText(el) {
  el.style.height = 'auto';
  const border = el.offsetHeight - el.clientHeight;
  el.style.height = `${el.scrollHeight + border}px`;
}

/**
 * TextArea — multi-line text input with optional character counter
 *
 * @param {string} label
 * @param {string} [placeholder]
 * @param {number} [rows=4]
 * @param {string} value
 * @param {function} onChange
 * @param {string} [error]
 * @param {string} [hint] — optional hint text below the field
 * @param {boolean} [required=false]
 * @param {number} [maxLength] — shows character counter if provided
 * @param {boolean} [disabled=false]
 * @param {boolean} [autoGrow=false] — starts at one line and grows with its text, no resize handle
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
}) {
  const reactId = useId();
  const textareaId = id || reactId;
  const currentLength = value?.length || 0;
  const textareaRef = useRef(null);

  useLayoutEffect(() => {
    if (autoGrow && textareaRef.current) fitText(textareaRef.current);
  }, [autoGrow, value]);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!autoGrow || !el) return;
    // Refit wrapped text, ignoring height changes caused by fitText itself.
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fitText(el);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [autoGrow]);

  return (
    <div className={styles.fieldGroup}>
      {label ? (
        <label htmlFor={textareaId} className={styles.label}>
          {label}
          {required ? <span className={styles.required} aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      <textarea
        ref={textareaRef}
        dir="auto"
        id={textareaId}
        name={name}
        placeholder={placeholder || ' '}
        value={value}
        onChange={onChange}
        rows={autoGrow ? 1 : rows}
        disabled={disabled}
        required={required}
        maxLength={maxLength}
        aria-invalid={!!error}
        aria-describedby={[error ? `${textareaId}-error` : hint ? `${textareaId}-hint` : null, describedBy].filter(Boolean).join(' ') || undefined}
        className={[styles.textarea, autoGrow ? styles.autoGrow : '', error ? styles.textareaError : '']
          .filter(Boolean)
          .join(' ')}
      />
      {/* A one-line growing field keeps no empty footer row under it. */}
      {autoGrow && !error && !hint && !maxLength ? null : <div className={styles.footer}>
        {error ? (
          <span id={`${textareaId}-error`} className={styles.errorMsg} role="alert">
            {error}
          </span>
        ) : hint ? (
          <span id={`${textareaId}-hint`} className={styles.hint}>
            {hint}
          </span>
        ) : null}
        {maxLength ? (
          <span
            className={[
              styles.counter,
              currentLength >= maxLength ? styles.counterMax : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {toLatinNum(currentLength)}/{toLatinNum(maxLength)}
          </span>
        ) : null}
      </div>}
    </div>
  );
}
