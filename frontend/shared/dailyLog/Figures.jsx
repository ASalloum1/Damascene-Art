import { countWords } from '../countWords.mjs';
import { formatNum } from '../dailyWorkbenchHelpers.mjs';
import { formatCurrency } from '../staffCurrency.mjs';
import { measureOf, SIDES } from './logModel.mjs';
import s from './dailyLog.module.css';

/** One figure of a section: money given in cents, pieces, or a plain number. `returned`: money that went back. */
export function Figure({ section, value, returned = false, english }) {
  const measure = measureOf(section);
  if (returned && value) return <bdi dir="ltr" className={s.returned}>{formatCurrency(-value / 100)}</bdi>;
  if (measure === 'money') return <bdi dir="ltr">{formatCurrency(value / 100)}</bdi>;
  return <bdi>{measure === 'pieces' ? countWords('piece', value, english ? 'en' : 'ar') : formatNum(value)}</bdi>;
}

/** «المبيعات $130 المرتجعات −$20», or one sum where a section has one side. A side at zero is quiet. */
export function Sides({ section, values, english }) {
  const names = SIDES[section] ?? [['المجموع', 'Total']];
  return (
    <div className={s.sides}>
      {names.map((name, index) => (
        <span key={name[1]} data-quiet={values[index] === 0 || undefined}>{name[+english]} <strong><Figure section={section} value={values[index]} returned={section === 'sales' && index === 1} english={english} /></strong></span>
      ))}
    </div>
  );
}
