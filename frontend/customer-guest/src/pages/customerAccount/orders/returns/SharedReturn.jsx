import { ReasonOptions, UnitChoice } from './ReturnFields.jsx';
import styles from './SharedReturn.module.css';

export function SharedReturn({ rows, sharedReason, onSharedReason, ...fields }) {
  const { copy, lang, updateUnit, validateReasons, formId } = fields;
  const arabic = lang === 'ar';
  return (
    <div className={styles.grid}>
      <label className={styles.shared}>
        {arabic ? 'سبب موحّد للمنتجات المحددة' : 'Common reason for selected products'}
        <select name="shared-reason" value={sharedReason} onChange={(event) => onSharedReason(event.target.value)}>
          <option value="">{arabic ? 'تحديد سبب لكل منتج' : 'Choose separately'}</option>
          <ReasonOptions copy={copy} />
        </select>
      </label>
      <div className={styles.head} aria-hidden="true">
        <strong>{arabic ? 'المنتجات' : 'Products'}</strong>
        <strong>{copy.reason}</strong>
      </div>
      {rows.map((row) => {
        const { id, number, unit } = row;
        const missing = validateReasons && unit.selected && !unit.reason && !sharedReason;
        const errorId = `${formId}-reason-${id}`;
        return (
          <div className={styles.row} key={id}>
            <UnitChoice row={row} {...fields} />
            <label className={styles.override}>
              <span>{copy.reason}</span>
              <select
                disabled={!unit.selected}
                required={!sharedReason}
                name={`reason-${id}`}
                aria-label={copy.reasonLabel(number)}
                aria-invalid={Boolean(missing)}
                aria-describedby={missing ? errorId : undefined}
                value={unit.reason || ''}
                onChange={(event) => updateUnit(id, { reason: event.target.value })}
              >
                <option value="">{sharedReason ? (arabic ? 'الموحّد' : 'Common') + ' · ' + copy.reasons[sharedReason] : copy.chooseReason}</option>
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
