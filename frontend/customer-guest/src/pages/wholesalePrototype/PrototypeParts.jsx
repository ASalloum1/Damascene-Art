// PROTOTYPE ONLY (#244). Building blocks shared by the storefront wholesale-request
// variants: the themed surface, the prototype note, send states and form controls.
// Kept until the owner picks a variant; the chosen one ports what it uses.

import { useEffect, useRef } from 'react';
import { AlertCircle, CheckCircle, Info, Minus, Paperclip, Plus, X } from 'lucide-react';
import { Button } from '../../components/Button.jsx';
import { PHOTO_TYPES } from './prototypeForm.js';
import styles from './prototype.module.css';

/** The page area: its own `data-auth-theme`, so it turns dark like other storefront surfaces. */
export function PrototypeSurface({ english, theme, className = '', children }) {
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

export function PrototypeNotice({ t, className = '' }) {
  return (
    <p className={`${styles.notice} ${className}`} role="note">
      <Info size={16} aria-hidden="true" />
      <span>{t.notice}</span>
    </p>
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

/** The stubbed send failed: the form keeps its values and offers a retry. */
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

/** Success after the stubbed send, with a stand-in request number. */
export function RequestSent({ t, kind, number, onReset, onNavigate }) {
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  const wholesale = kind === 'wholesale';

  return (
    <div className={styles.sent} role="status">
      <span className={styles.sentIcon}>
        <CheckCircle size={32} aria-hidden="true" />
      </span>
      <h3 ref={headingRef} tabIndex={-1} className={styles.sentTitle}>
        {wholesale ? t.sentWholesaleTitle : t.sentCustomTitle}
      </h3>
      <dl className={styles.sentNumber}>
        <dt>{t.requestNumber}</dt>
        <dd>{`${wholesale ? t.wholesaleType : t.customType} #${number}`}</dd>
      </dl>
      <p className={styles.sentNext}>{wholesale ? t.sentWholesaleNext : t.sentCustomNext}</p>
      <div className={styles.sentActions}>
        <Button variant="primary" onClick={onReset}>{t.newRequest}</Button>
        <Button variant="ghost" onClick={() => onNavigate?.('shop')}>{t.keepShopping}</Button>
      </div>
    </div>
  );
}

/** Optional reference photo. The native input stays focusable inside the drop zone. */
export function PhotoPicker({ t, file, onChange, disabled, error }) {
  const inputRef = useRef(null);
  const clear = () => {
    onChange(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className={styles.photo}>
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

/** Segmented radios: the request type in variant A, the budget basis everywhere. */
export function ChoiceGroup({ legend, name, options, value, onChange, disabled, legendClassName = '', className = '', segmentClassName = '' }) {
  return (
    <fieldset className={`${styles.fieldset} ${className}`}>
      <legend className={`${styles.legend} ${legendClassName}`}>{legend}</legend>
      <div className={styles.segments}>
        {options.map((option) => (
          <label key={option.value} className={`${styles.segment} ${segmentClassName}`}>
            <input
              type="radio"
              className={styles.srOnly}
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              disabled={disabled}
            />
            {option.content ?? option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Checkbox chips for the customization options. */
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
