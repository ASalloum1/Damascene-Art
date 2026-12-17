import { ReasonOptions, UnitChoice } from './ReturnFields.jsx';
import styles from './SharedReturn.module.css';

export function SharedReturn({ rows, ...fields }) {
  const { copy, updateUnit, validateReasons, formId } = fields;
  return (
    <div className={styles.grid}>
      {rows.map((row) => {
        const { id, number, unit } = row;
        const missing = validateReasons && unit.selected && !unit.reason;
        const errorId = `${formId}-reason-${id}`;
        return (
          <div className={styles.row} key={id}>
            <UnitChoice row={row} {...fields} />
            <label className={styles.reason}>
              <span>{copy.reason}</span>
              <select
                disabled={!unit.selected}
                required
                name={`reason-${id}`}
                aria-label={copy.reasonLabel(number)}
                aria-invalid={Boolean(missing)}
                aria-describedby={missing ? errorId : undefined}
                value={unit.reason || ''}
                onChange={(event) => updateUnit(id, { reason: event.target.value })}
              >
                <option value="" disabled>{copy.chooseReason}</option>
                <ReasonOptions copy={copy} />
              </select>
              {missing ? <span id={errorId} role="alert">{copy.missingReason}</span> : null}
            </label>
            {unit.selected ? (
              <label className={styles.note}>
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
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
