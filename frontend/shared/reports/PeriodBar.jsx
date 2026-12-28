import DateRangePicker from '../ui/DateRangePicker.jsx';
import c from '../ui/controls.module.css';
import { PERIOD_PRESETS, presetOf, presetRange, tr } from './reportFormat.js';

/**
 * The period of a report: today, the last 7 days, this month, or any two dates behind the last button.
 *
 * @param {string} from, to — the period that is shown
 * @param {string} [today] — the store's own day; until it is known only «today» can be asked for
 */
export default function PeriodBar({ from, to, today, onChange, english }) {
  const t = tr(english);
  const preset = presetOf(from, to, today);
  const custom = preset === 'custom';
  return (
    <>
      <div className={c.segments} role="group" aria-label={t('الفترة', 'Period')}>
        {PERIOD_PRESETS.filter(({ id }) => id !== 'custom').map((item) => (
          <button
            key={item.id} type="button" className={c.segment} aria-pressed={preset === item.id} disabled={!today && item.id !== 'today'}
            onClick={() => onChange(item.id === 'today' ? {} : presetRange(item.id, today))}
          >
            {english ? item.en : item.ar}
          </button>
        ))}
      </div>
      <DateRangePicker
        text={custom ? undefined : t('فترة أخرى', 'Other dates')} pressed={custom}
        startDate={from} endDate={to} max={today}
        onChange={({ startDate, endDate }) => {
          // The first day typed after the last one: the two change places.
          const [first, last] = startDate && endDate ? [startDate, endDate].sort() : [startDate, endDate];
          onChange({ from: first, to: last });
        }}
      />
    </>
  );
}
