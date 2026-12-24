import { ReasonOptions, UnitChoice } from './ReturnFields.jsx';
import styles from './SharedReturn.module.css';

function fitNote(box) {
  if (!box || CSS.supports('field-sizing', 'content')) return;
  box.style.blockSize = 'auto';
  const border = box.offsetHeight - box.clientHeight;
  box.style.blockSize = `${box.scrollHeight + border}px`;
}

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
                  ref={fitNote}
                  dir="auto"
                  name={`note-${id}`}
                  aria-label={copy.noteLabel(number)}
                  // No hint here: the space makes an empty note start on the page's side (base.css).
                  placeholder=" "
                  rows={1}
                  maxLength={1000}
                  value={unit.note || ''}
                  onInput={(event) => fitNote(event.currentTarget)}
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
