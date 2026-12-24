// The report's numeric date and clock in the server's calendar. A report always sends its own time zone,
// so a value without one shows a dash instead of a guess.
import { dateTimeText, timeText } from '../staffDateTime.mjs';

export function formatTreasuryTimestamp(value, timeZone, { timeOnly = false, english = false } = {}) {
  if (!timeZone) return '—';
  return (timeOnly ? timeText : dateTimeText)(value, english, timeZone);
}
