// Formatters: every displayed number uses Western digits 0-9 in both languages (ADR 0037).

/**
 * Returns the value as text in Western digits (0-9), turning any Eastern Arabic
 * (U+0660-0669) or Persian (U+06F0-06F9) digit into its Western counterpart.
 * @param {number|string} num
 * @returns {string}
 */
export function toLatinNum(num) {
  return String(num).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) % 16));
}

/** The former Eastern Arabic converter; it now returns 0-9 like toLatinNum (ADR 0037). */
export function toArabicNum(num) {
  return toLatinNum(num);
}

/**
 * Formats a number with en-US grouping in 0-9
 * @param {number} num
 * @returns {string}  e.g. 1,245
 */
export function formatNumber(num) {
  if (num === null || num === undefined || isNaN(num)) return '—';
  return Number(num).toLocaleString('en-US');
}

/**
 * Formats currency in 0-9 with a $ suffix
 * @param {number} amount
 * @returns {string}  e.g. 125,430 $
 */
export function formatCurrency(amount) {
  if (amount === null || amount === undefined || isNaN(amount)) return '—';
  return `${Number(amount).toLocaleString('en-US')} $`;
}

/**
 * Formats a date string as DD/MM/YYYY
 * @param {string} dateStr — ISO date string
 * @returns {string}  e.g. 03/04/2026
 */
export function formatDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return '—';
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = String(date.getFullYear());
    return `${day}/${month}/${year}`;
  } catch {
    return '—';
  }
}

/**
 * Formats a date string as time with Arabic AM/PM indicator
 * @param {string} dateStr — ISO date string
 * @returns {string}  e.g. 10:32 ص or 04:45 م
 */
export function formatTime(dateStr) {
  if (!dateStr) return '—';
  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return '—';
    const hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const isPM = hours >= 12;
    const displayHour = String(hours % 12 || 12).padStart(2, '0');
    const ampm = isPM ? 'م' : 'ص';
    return `${displayHour}:${minutes} ${ampm}`;
  } catch {
    return '—';
  }
}

/**
 * Returns a relative time string in Arabic
 * Breakpoints: <1min → "الآن", <60min → minutes, <24h → hours, yesterday → "أمس", else full date
 * @param {string} dateStr — ISO date string
 * @returns {string}
 */
export function relativeTime(dateStr) {
  if (!dateStr) return '—';
  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return '—';
    const now = new Date();
    const diffMs = now - date;
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSec < 60) return 'الآن';

    if (diffMin < 60) {
      const n = diffMin;
      if (diffMin === 1) return 'منذ دقيقة';
      if (diffMin === 2) return 'منذ دقيقتين';
      if (diffMin <= 10) return `منذ ${n} دقائق`;
      return `منذ ${n} دقيقة`;
    }

    if (diffHours < 24) {
      const n = diffHours;
      if (diffHours === 1) return 'منذ ساعة';
      if (diffHours === 2) return 'منذ ساعتين';
      if (diffHours <= 10) return `منذ ${n} ساعات`;
      return `منذ ${n} ساعة`;
    }

    if (diffDays === 1) return 'أمس';

    return formatDate(dateStr);
  } catch {
    return '—';
  }
}

/**
 * Truncates text to maxLength characters with ellipsis
 * @param {string} text
 * @param {number} maxLength
 * @returns {string}
 */
export function truncateText(text, maxLength = 50) {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength).trimEnd() + '...';
}
