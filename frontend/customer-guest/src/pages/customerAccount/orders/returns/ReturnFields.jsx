import { Check } from 'lucide-react';
import { formatCurrency } from '../../../../utils/currency.js';
import ui from './ReturnFields.module.css';

export function UnitChoice({ row, copy, firstUnit, updateUnit }) {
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
      <bdi dir="ltr" className="tabular">{formatCurrency(line.unit)}</bdi>
    </label>
  );
}

export function ReasonOptions({ copy }) {
  return Object.entries(copy.reasons).map(([value, label]) => (
    <option key={value} value={value}>{label}</option>
  ));
}
