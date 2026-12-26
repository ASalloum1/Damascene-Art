import { CalendarRange } from 'lucide-react';
import { Popover } from '@base-ui/react/popover';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { fullDateText } from '../staffDateTime.mjs';
import InputField from './InputField.jsx';
import c from './controls.module.css';
import styles from './DateRangePicker.module.css';

/**
 * DateRangePicker — one button that says the period, and two dates behind it.
 *
 * @param {string} startDate — ISO date or empty
 * @param {string} endDate — ISO date or empty
 * @param {function} onChange — ({startDate, endDate}) => void
 * @param {string} [label] — the button's name
 */
export default function DateRangePicker({ startDate = '', endDate = '', onChange, label }) {
  const english = useAuthPreferences().preferences.language === 'en';
  const words = english
    ? { any: 'Any date', from: 'From', to: 'To', clear: 'Clear dates' }
    : { any: 'كل التواريخ', from: 'من', to: 'إلى', clear: 'مسح التواريخ' };
  const day = (value) => (value ? fullDateText(value) : '…');
  return (
    <Popover.Root>
      <Popover.Trigger className={c.outline} aria-label={label}>
        <CalendarRange size={16} strokeWidth={1.75} aria-hidden="true" />
        {startDate || endDate ? <bdi>{day(startDate)} – {day(endDate)}</bdi> : words.any}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={styles.positioner} sideOffset={6} align="start">
          <Popover.Popup className={styles.popup}>
            <InputField type="date" label={words.from} value={startDate} max={endDate || undefined} onChange={(event) => onChange?.({ startDate: event.target.value, endDate })} />
            <InputField type="date" label={words.to} value={endDate} min={startDate || undefined} onChange={(event) => onChange?.({ startDate, endDate: event.target.value })} />
            {startDate || endDate ? <button type="button" className={`${c.ghost} ${c.sm}`} onClick={() => onChange?.({ startDate: '', endDate: '' })}>{words.clear}</button> : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
