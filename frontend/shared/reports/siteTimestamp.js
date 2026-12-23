// The report's numeric date and clock in the server's calendar. A report always sends its own time zone,
// so a value without one shows a dash instead of a guess.
import { dateTimeText, siteParts, timeText } from '../staffDateTime.mjs';

/** Zero-padded 24-hour parts, for grouping and sorting; null without a value or a time zone. */
export function siteTimestampParts(value, timeZone) {
  return timeZone ? siteParts(value, timeZone) : null;
}

export function formatTreasuryTimestamp(value, timeZone, { timeOnly = false, english = false } = {}) {
  if (!timeZone) return '—';
  return (timeOnly ? timeText : dateTimeText)(value, english, timeZone);
}
