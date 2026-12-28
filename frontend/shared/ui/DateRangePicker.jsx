import { useEffect, useEffectEvent, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { Popover } from '@base-ui/react/popover';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { fullDateText } from '../staffDateTime.mjs';
import InputField from './InputField.jsx';
import c from './controls.module.css';
import styles from './DateRangePicker.module.css';

const PAUSE = 600;

/**
 * A date passes on when it is whole: after a short pause, with Enter, or on leaving the field. While it is typed (the
 * month 1 before 10, the year 2, 20, 202) it stays in its field, so the page behind does not load a period nobody asked for.
 */
function DayField({ value, onChange, ...props }) {
  const [typed, setTyped] = useState(null);
  const pass = (day) => {
    setTyped(null);
    if (day !== null && day !== value && (!day || day >= '2000')) onChange(day);
  };
  // The other date may have changed while this one waited, so the pause ends with the newest `onChange`.
  const passAfterPause = useEffectEvent(pass);
  useEffect(() => {
    if (!typed || typed < '2000') return undefined;
    const pause = setTimeout(() => passAfterPause(typed), PAUSE);
    return () => clearTimeout(pause);
  }, [typed]);
  return (
    <InputField type="date" {...props} value={typed ?? value} onChange={(event) => setTyped(event.target.value)} onBlur={() => pass(typed)}
      onKeyDown={(event) => { if (event.key === 'Enter') pass(typed); }} />
  );
}

/**
 * DateRangePicker — one button that says the period, and two dates behind it.
 *
 * @param {string} startDate — ISO date or empty
 * @param {string} endDate — ISO date or empty
 * @param {function} onChange — ({startDate, endDate}) => void
 * @param {string} [label] — the button's name
 * @param {string} [text] — what the button says instead of the two dates
 * @param {boolean} [pressed] — the dates are the choice among others that is in use
 * @param {string} [max] — the last day that can be chosen
 */
export default function DateRangePicker({ startDate = '', endDate = '', onChange, label, text, pressed, max }) {
  const english = useAuthPreferences().preferences.language === 'en';
  const words = english
    ? { any: 'Any date', from: 'From', to: 'To', clear: 'Clear dates' }
    : { any: 'كل التواريخ', from: 'من', to: 'إلى', clear: 'مسح التواريخ' };
  const day = (value) => (value ? fullDateText(value) : '…');
  return (
    <Popover.Root>
      <Popover.Trigger className={`${c.outline} ${pressed ? styles.used : ''}`} aria-label={label}>
        <CalendarRange size={16} strokeWidth={1.75} aria-hidden="true" />
        {text ? text : startDate || endDate ? <bdi>{day(startDate)} – {day(endDate)}</bdi> : words.any}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={styles.positioner} sideOffset={6} align="start">
          <Popover.Popup className={styles.popup}>
            <DayField label={words.from} value={startDate} max={endDate || max} onChange={(day) => onChange?.({ startDate: day, endDate })} />
            <DayField label={words.to} value={endDate} min={startDate || undefined} max={max} onChange={(day) => onChange?.({ startDate, endDate: day })} />
            {startDate || endDate ? <button type="button" className={`${c.ghost} ${c.sm}`} onClick={() => onChange?.({ startDate: '', endDate: '' })}>{words.clear}</button> : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
