import { countWords } from '../countWords.mjs';
import { formatNum } from '../dailyWorkbenchHelpers.mjs';
import { formatCurrency } from '../staffCurrency.mjs';
import { measureOf, SIDES } from './logModel.mjs';
import s from './dailyLog.module.css';

/** One figure of a section: money given in cents, pieces, or a plain number. */
export function Figure({ section, value, english }) {
  const measure = measureOf(section);
  if (measure === 'money') return <bdi dir="ltr">{formatCurrency(value / 100)}</bdi>;
  return <bdi>{measure === 'pieces' ? countWords('piece', value, english ? 'en' : 'ar') : formatNum(value)}</bdi>;
}

/** «المبيعات $130 المرتجعات $0», or one sum where a section has one side. A side at zero is quiet. */
export function Sides({ section, values, english }) {
  const names = SIDES[section] ?? [['المجموع', 'Total']];
  return (
    <div className={s.sides}>
      {names.map((name, index) => (
        <span key={name[1]} data-quiet={values[index] === 0 || undefined}>{name[+english]} <strong><Figure section={section} value={values[index]} english={english} /></strong></span>
      ))}
    </div>
  );
}
