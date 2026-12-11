// Building blocks of the custom-order and wholesale-request form (spec #245), ported from the approved
// prototype (#244, 59788eac): the themed surface, send states and form controls.

import { useRef } from 'react';
import { AlertCircle, Minus, Paperclip, Plus, Sparkles, X } from 'lucide-react';
import { Button } from '../../components/Button.jsx';
import { PHOTO_TYPES } from './requestLines.js';
import styles from './customOrder.module.css';

/** The page area: its own `data-auth-theme`, so it turns dark like other storefront surfaces. */
export function FormSurface({ english, theme, className = '', children }) {
  return (
    <div
      className={`${styles.surface} ${className}`}
      data-auth-theme={theme}
      dir={english ? 'ltr' : 'rtl'}
      lang={english ? 'en' : 'ar'}
    >
      {children}
    </div>
  );
}

/** The form-level error box, like the custom-order page's. */
export function FormAlert({ children }) {
  return (
    <div className={`${styles.alert} ${styles.alertError}`} role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

/** The send failed: the form keeps its values and offers a retry. */
export function SendFailed({ t, onRetry }) {
  return (
    <div className={`${styles.alert} ${styles.alertError}`} role="alert">
      <AlertCircle size={20} aria-hidden="true" />
      <div className={styles.alertBody}>
        <strong>{t.sendErrorTitle}</strong>
        <p>{t.sendErrorBody}</p>
        <Button variant="outline" size="sm" className={styles.readableOutline} onClick={onRetry}>{t.retry}</Button>
      </div>
    </div>
  );
}

/** Optional reference photo. The native input stays focusable inside the drop zone. */
export function PhotoPicker({ t, file, onChange, disabled, error, fromScene = false }) {
  const inputRef = useRef(null);
  const clear = () => {
    onChange(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className={styles.photo}>
      {fromScene && file ? (
        <p className={styles.sceneNotice}>
          <Sparkles size={14} aria-hidden="true" />
          <span>{t.fromScene}</span>
        </p>
      ) : null}
      <label className={`${styles.photoZone} ${error ? styles.photoZoneInvalid : ''}`}>
        <input
          ref={inputRef}
          type="file"
          className={styles.srOnly}
          accept={PHOTO_TYPES.join(',')}
          aria-label={t.photoLabel}
          aria-invalid={error ? true : undefined}
          disabled={disabled}
          onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        />
        <Paperclip size={28} className={styles.photoIcon} aria-hidden="true" />
        <span className={styles.photoText}>{file ? t.chosen(file.name) : t.upload}</span>
        <span className={styles.photoHint}>{t.uploadHint}</span>
      </label>
      {file ? (
        <Button variant="ghost" size="sm" icon={X} className={styles.photoRemove} onClick={clear} disabled={disabled}>
          {t.removePhoto}
        </Button>
      ) : null}
      {error ? <span className={styles.fieldError} role="alert">{error}</span> : null}
    </div>
  );
}

const clampQuantity = (value, min) => Math.max(min, Number.parseInt(value, 10) || 0);

/**
 * Quantity with typed entry: wholesale quantities run into the hundreds, which the
 * cart's QuantitySelector (click-only, Arabic labels) does not suit.
 */
export function QuantityStepper({ t, value, onChange, min = 0, label, invalid, disabled, id, describedBy, className = '' }) {
  const current = Number.parseInt(value, 10) || 0;
  return (
    <span className={`${styles.stepper} ${invalid ? styles.stepperInvalid : ''} ${className}`}>
      <button
        type="button"
        className={styles.stepperButton}
        onClick={() => onChange(String(clampQuantity(current - 1, min)))}
        disabled={disabled || current <= min}
        aria-label={t.decrease}
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <input
        id={id}
        className={styles.stepperInput}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, '').slice(0, 5))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
        }}
        aria-label={label}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        disabled={disabled}
      />
      <button
        type="button"
        className={styles.stepperButton}
        onClick={() => onChange(String(clampQuantity(current + 1, min)))}
        disabled={disabled}
        aria-label={t.increase}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </span>
  );
}

/** Segmented radios: the wholesale budget's basis. */
export function ChoiceGroup({ legend, name, options, value, onChange, disabled }) {
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={styles.segments}>
        {options.map((option) => (
          <label key={option.value} className={styles.segment}>
            <input
              type="radio"
              className={styles.srOnly}
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              disabled={disabled}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Checkbox chips for the wholesale extras. */
export function CheckboxGroup({ legend, options, values, onChange, disabled }) {
  const toggle = (value) => onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={styles.checks}>
        {options.map((option) => (
          <label key={option.value} className={styles.check}>
            <input
              type="checkbox"
              checked={values.includes(option.value)}
              onChange={() => toggle(option.value)}
              disabled={disabled}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
