import { tr } from '../reports/reportFormat.js';
import look from '../tabLook.module.css';
import { STATUS } from './invoices.mjs';
import s from './expenses.module.css';

/** All invoices, or those of one state. A state that no invoice has shows no zero. */
export default function StatusChips({ invoices, value, onChange, english }) {
  const say = tr(english);
  const chips = [['all', ['الكل', 'All'], invoices.length],
    ...Object.entries(STATUS).map(([id, label]) => [id, label, invoices.filter((invoice) => invoice.status === id).length])];
  return (
    <div className={s.chips} role="group" aria-label={say('تصفية حسب الحالة', 'Filter by status')}>
      {chips.map(([id, label, count]) => (
        <button key={id} type="button" aria-pressed={value === id} className={look.chip} onClick={() => onChange(id === 'all' ? undefined : id)}>
          {say(...label)}{count ? <> <span className={look.chipCount}>{count}</span></> : null}
        </button>
      ))}
    </div>
  );
}
