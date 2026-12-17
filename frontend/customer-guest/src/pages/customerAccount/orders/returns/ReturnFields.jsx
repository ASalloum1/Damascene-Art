import { Check } from 'lucide-react';
import { formatMoney } from '../../format.js';
import styles from '../ReturnRequest.module.css';
import ui from './ReturnFields.module.css';

export function UnitChoice({ row, copy, firstUnit, updateUnit, lang }) {
  const { id, line, unit, number, total } = row;
  return (
    <label className={ui.choice}>
      <input
        ref={row.first ? firstUnit : null}
        type="checkbox"
        name={`unit-${id}`}
        aria-label={copy.choose(number, line.name)}
        checked={Boolean(unit.selected)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (!event.repeat) event.currentTarget.click();
          }
        }}
        onChange={(event) => updateUnit(id, { selected: event.target.checked })}
      />
      <span className={ui.product}>
        <strong><bdi>{line.name}</bdi></strong>
        <span className="tabular">{copy.unit(number, total)}</span>
      </span>
      {unit.selected ? <Check size={20} aria-hidden="true" /> : null}
      <bdi dir="ltr" className="tabular">{formatMoney(line.unit, lang)}</bdi>
    </label>
  );
}

export function ReasonOptions({ copy }) {
  return Object.entries(copy.reasons).map(([value, label]) => (
    <option key={value} value={value}>{label}</option>
  ));
}

export function UnitFields({ row, copy, updateUnit, validateReasons, formId, reasonRef }) {
  const { id, number, unit } = row;
  const missing = validateReasons && !unit.reason;
  const errorId = `${formId}-reason-${id}`;
  return (
    <div className={styles.fields}>
      <label>
        {copy.reason}
        <select
          ref={reasonRef}
          required
          name={`reason-${id}`}
          aria-label={copy.reasonLabel(number)}
          aria-invalid={missing}
          aria-describedby={missing ? errorId : undefined}
          value={unit.reason || ''}
          onChange={(event) => updateUnit(id, { reason: event.target.value })}
        >
          <option value="" disabled>{copy.chooseReason}</option>
          <ReasonOptions copy={copy} />
        </select>
        {missing ? <span id={errorId} className={styles.error} role="alert">{copy.missingReason}</span> : null}
      </label>
      <label>
        {copy.note}
        <textarea
          dir="auto"
          name={`note-${id}`}
          aria-label={copy.noteLabel(number)}
          rows={2}
          maxLength={1000}
          value={unit.note || ''}
          onChange={(event) => updateUnit(id, { note: event.target.value })}
        />
      </label>
    </div>
  );
}
