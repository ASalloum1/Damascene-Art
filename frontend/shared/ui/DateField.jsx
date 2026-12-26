import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Popover } from '@base-ui/react/popover';
import { DayPicker } from 'react-day-picker';
import { useAuthPreferences } from '../authPreferencesContext.js';
import { fullDateText, weekdayText } from '../staffDateTime.mjs';
import { moveDay, readDay, siteToday } from './dayText.mjs';
import c from './controls.module.css';
import s from './DateField.module.css';

const FIRST_DAY = 6; // The week begins on Saturday in Syria.
const pad = (number) => String(number).padStart(2, '0');
// The calendar works with days of the browser's own zone, so a day never moves over midnight.
const toDate = (day) => { const [year, month, date] = day.split('-').map(Number); return new Date(year, month - 1, date); };
const toDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const locale = (english) => (english ? 'en-GB' : 'ar-SY-u-nu-latn');
const caption = { ar: new Intl.DateTimeFormat(locale(false), { month: 'long', year: 'numeric' }), en: new Intl.DateTimeFormat(locale(true), { month: 'long', year: 'numeric' }) };
const letter = { ar: new Intl.DateTimeFormat(locale(false), { weekday: 'narrow' }), en: new Intl.DateTimeFormat(locale(true), { weekday: 'short' }) };

/**
 * DateField — one day: typed with the day first, chosen in a calendar, or one step back and forward.
 *
 * @param {string} label — the field's name; it is not drawn
 * @param {string} name
 * @param {string} value — 2026-12-26, or empty while the page waits for its day
 * @param {function} onChange — takes the new day in the same shape
 * @param {string} [max] — the last day that can be chosen
 */
export default function DateField({ label, name, value, onChange, max }) {
  const english = useAuthPreferences().preferences.language === 'en';
  const say = (ar, en) => (english ? en : ar);
  const lang = english ? 'en' : 'ar';
  const [typed, setTyped] = useState(null);
  const [open, setOpen] = useState(false);
  const today = siteToday();
  const yesterday = moveDay(today, -1);
  const allowed = (day) => day && (!max || day <= max);
  const word = value === today ? say('اليوم', 'Today') : value === yesterday ? say('أمس', 'Yesterday') : value ? weekdayText(value, english) : '';

  function choose(day) {
    setTyped(null);
    if (day !== value) onChange(day);
  }
  function type(text) {
    setTyped(text);
    const day = readDay(text);
    if (allowed(day) && day !== value) onChange(day);
  }
  // aria-disabled keeps the focus on the button on the last day; `disabled` would throw it off.
  const step = (count, title, Icon) => {
    const day = value && moveDay(value, count);
    return (
      <button type="button" className={s.step} aria-label={title} title={title} aria-disabled={!allowed(day)} onClick={() => allowed(day) && choose(day)}>
        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
    );
  };
  const [Back, On] = english ? [ChevronLeft, ChevronRight] : [ChevronRight, ChevronLeft];

  return (
    <div className={s.date}>
      {step(-1, say('اليوم السابق', 'Previous day'), Back)}
      <div className={s.field}>
        <span className={s.word}>{word}</span>
        <input
          name={name}
          aria-label={label}
          dir="ltr"
          inputMode="numeric"
          autoComplete="off"
          placeholder={say('يوم/شهر/سنة', 'dd/mm/yyyy')}
          value={typed ?? (value ? fullDateText(value) : '')}
          aria-invalid={(typed !== null && typed.trim().length >= 8 && !allowed(readDay(typed))) || undefined}
          onFocus={(event) => event.target.select()}
          onChange={(event) => type(event.target.value)}
          onBlur={() => setTyped(null)}
          onKeyDown={(event) => { if (event.key === 'Enter') setTyped(null); }}
        />
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger className={s.open} aria-label={say('فتح التقويم', 'Open calendar')} title={say('فتح التقويم', 'Open calendar')}>
            <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner className={s.positioner} sideOffset={8} align="end">
              <Popover.Popup className={s.popup} aria-label={say('اختيار اليوم', 'Choose a day')}>
                <DayPicker
                  mode="single"
                  required
                  autoFocus
                  lang={lang}
                  dir={english ? 'ltr' : 'rtl'}
                  weekStartsOn={FIRST_DAY}
                  selected={value ? toDate(value) : undefined}
                  defaultMonth={toDate(value || today)}
                  today={toDate(today)}
                  disabled={max ? { after: toDate(max) } : undefined}
                  endMonth={max ? toDate(max) : undefined}
                  onSelect={(date) => { setOpen(false); choose(toDay(date)); }}
                  classNames={PARTS}
                  components={{ Chevron }}
                  formatters={{
                    formatCaption: (month) => caption[lang].format(month),
                    formatWeekdayName: (day) => letter[lang].format(day),
                  }}
                  labels={{
                    labelPrevious: () => say('الشهر السابق', 'Previous month'),
                    labelNext: () => say('الشهر التالي', 'Next month'),
                    labelNav: () => say('التنقل بين الأشهر', 'Months'),
                    labelGrid: (month) => caption[lang].format(month),
                    labelWeekday: (day) => weekdayText(toDay(day), english),
                    labelDayButton: (day, modifiers) => [
                      weekdayText(toDay(day), english), fullDateText(toDay(day)),
                      modifiers.today ? say('اليوم', 'today') : null, modifiers.selected ? say('مختار', 'selected') : null,
                    ].filter(Boolean).join(say('، ', ', ')),
                  }}
                />
                <div className={s.ready}>
                  {[[today, say('اليوم', 'Today')], [yesterday, say('أمس', 'Yesterday')]].map(([day, text]) => (
                    <button key={day} type="button" className={`${c.outline} ${c.sm}`} aria-pressed={value === day} onClick={() => { setOpen(false); choose(day); }}>{text}</button>
                  ))}
                </div>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </div>
      {step(1, say('اليوم التالي', 'Next day'), On)}
    </div>
  );
}

const PARTS = {
  root: s.calendar,
  months: s.months,
  month: s.month,
  month_caption: s.caption,
  nav: s.nav,
  button_previous: s.turn,
  button_next: s.turn,
  month_grid: s.grid,
  weekday: s.weekday,
  day: s.day,
  day_button: s.dayButton,
  selected: s.selected,
  today: s.today,
  disabled: s.disabled,
};

function Chevron({ orientation }) {
  const Icon = orientation === 'left' ? ChevronLeft : ChevronRight;
  return <Icon size={18} strokeWidth={1.75} aria-hidden="true" />;
}
