// The log's small pieces (design 3, approved in #257; #404): the week-or-month choice, and a period without activity.

import { History } from 'lucide-react';
import { handleRadioKeys } from '../../radioGroupKeys.js';
import c from '../../ui/controls.module.css';
import EmptyState from '../../ui/EmptyState.jsx';

/** «أسبوع» / «شهر». Switching keeps the date in view. */
export function UnitSwitch({ period, english, onPeriod }) {
  return (
    <div className={c.segments} role="radiogroup" aria-label={english ? 'Period length' : 'طول الفترة'} onKeyDown={handleRadioKeys}>
      {[['week', english ? 'Week' : 'أسبوع'], ['month', english ? 'Month' : 'شهر']].map(([unit, label]) => (
        <button
          key={unit}
          type="button"
          role="radio"
          className={c.segment}
          aria-checked={period.unit === unit}
          tabIndex={period.unit === unit ? 0 : -1}
          onClick={() => (period.unit === unit ? null : onPeriod(period.switch_key))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Says that nothing happened, and offers the period before it. */
export function EmptyPeriod({ period, periods, english, onPeriod }) {
  const hasBefore = period.previous && periods.some((entry) => entry.key === period.previous);
  return (
    <EmptyState
      icon={History}
      title={english ? 'Nothing happened to a request in this period' : 'لا حركة على الطلبات في هذه الفترة'}
      actionLabel={english ? 'Show the period before' : 'عرض الفترة السابقة'}
      onAction={hasBefore ? () => onPeriod(period.previous) : undefined}
    />
  );
}
