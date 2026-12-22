// Keep the report's numeric date and clock styles in the server's calendar.
export function siteTimestampParts(value, timeZone) {
  if (!value || !timeZone) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

export function formatTreasuryTimestamp(value, timeZone, { timeOnly = false, english = false } = {}) {
  const parts = siteTimestampParts(value, timeZone);
  if (!parts) return '—';
  const { day, month, year, hour, minute } = parts;
  const [morning, evening] = english ? ['AM', 'PM'] : ['ص', 'م'];
  const time = `${String(Number(hour) % 12 || 12).padStart(2, '0')}:${minute} ${Number(hour) >= 12 ? evening : morning}`;
  return timeOnly ? time : `${day}/${month}/${year} · ${time}`;
}
