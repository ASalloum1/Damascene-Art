// Dates and times on the staff screens: one place for their shapes, in the store's time zone whatever
// the browser's is. The day comes before the month in both languages, the clock has 12 hours with
// ص/م or AM/PM, and digits stay 0-9 (ADR 0037). A missing or broken value shows a dash.
//
// Never sort, group, compare or put these texts in an <input>: take those values from siteParts().

/** The store's zone (config/app.php `site_timezone`), for payloads that do not send their own. */
export const SITE_TIME_ZONE = 'Asia/Damascus';

const EMPTY = '—';
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^(\d{2}):(\d{2})(?::\d{2})?$/;

const SHAPES = {
  parts: { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  shortDay: { day: 'numeric', month: 'short' },
  shortDayWithYear: { day: 'numeric', month: 'short', year: 'numeric' },
  weekday: { weekday: 'long' },
  dayHeading: { weekday: 'short', day: 'numeric', month: 'short' },
};

// Building an Intl formatter is slow and tables format every row, so each one is built once.
const formatters = new Map();
function formatter(shape, tag, timeZone) {
  const key = `${shape}|${tag}|${timeZone}`;
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(tag, { timeZone, ...SHAPES[shape] }));
  return formatters.get(key);
}

/** The value as a date with the zone to read it in; a calendar day (2026-12-22) is the same day everywhere. */
function moment(value, timeZone) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return { date, zone: CALENDAR_DAY.test(value) ? 'UTC' : timeZone || SITE_TIME_ZONE };
}

function named(shape, value, english, timeZone) {
  const at = moment(value, timeZone);
  return at ? formatter(shape, english ? 'en-GB' : 'ar-SY-u-nu-latn', at.zone).format(at.date) : EMPTY;
}

const clock = (hour, minute, english) => {
  const [morning, evening] = english ? ['AM', 'PM'] : ['ص', 'م'];
  return `${String(Number(hour) % 12 || 12).padStart(2, '0')}:${minute} ${Number(hour) >= 12 ? evening : morning}`;
};

/** Zero-padded { year, month, day, hour, minute } with a 24-hour `hour`, or null. */
export function siteParts(value, timeZone) {
  const at = moment(value, timeZone);
  if (!at) return null;
  const parts = Object.fromEntries(formatter('parts', 'en-GB', at.zone).formatToParts(at.date).map(({ type, value: text }) => [type, text]));
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute };
}

/** Time: `11:20 م` / `11:20 PM`. Also takes the bare 24-hour `23:20` some payloads send. */
export function timeText(value, english, timeZone) {
  const bare = CLOCK.exec(value ?? '');
  if (bare) return clock(bare[1], bare[2], english);
  const parts = siteParts(value, timeZone);
  return parts ? clock(parts.hour, parts.minute, english) : EMPTY;
}

/** Full date, the same in both languages: `22/12/2026`. */
export function fullDateText(value, timeZone) {
  const parts = siteParts(value, timeZone);
  return parts ? `${parts.day}/${parts.month}/${parts.year}` : EMPTY;
}

/** Date with time: `22/12/2026 · 11:20 م`. */
export function dateTimeText(value, english, timeZone) {
  const parts = siteParts(value, timeZone);
  return parts ? `${parts.day}/${parts.month}/${parts.year} · ${clock(parts.hour, parts.minute, english)}` : EMPTY;
}

/** Short day, where the year is clear from the page: `22 كانون الأول` / `22 Dec`. */
export function shortDayText(value, english, timeZone) {
  return named('shortDay', value, english, timeZone);
}

/** Short day in a list that reaches back years: `22 Dec`, and `22 Dec 2025` once the year is over. */
export function listDayText(value, english, timeZone) {
  const thisYear = siteParts(value, timeZone)?.year === siteParts(new Date(), timeZone).year;
  return named(thisYear ? 'shortDay' : 'shortDayWithYear', value, english, timeZone);
}

/** Short day with time: `22 كانون الأول · 11:20 م`. */
export function shortDayTimeText(value, english, timeZone) {
  const day = shortDayText(value, english, timeZone);
  return day === EMPTY ? EMPTY : `${day} · ${timeText(value, english, timeZone)}`;
}

/** Heading of one day in a list: `الثلاثاء، 22 كانون الأول` / `Tue 22 Dec`. */
export function dayHeadingText(value, english, timeZone) {
  return named('dayHeading', value, english, timeZone);
}

/** The day's name: `السبت` / `Saturday`. */
export function weekdayText(value, english, timeZone) {
  return named('weekday', value, english, timeZone);
}
