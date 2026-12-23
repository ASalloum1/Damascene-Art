// Formatters: every displayed number uses Western digits 0-9 in both languages (ADR 0037).
import { fullDateText, timeText } from '../../../shared/staffDateTime.mjs';

/**
 * Returns the value as text in Western digits (0-9), turning any Eastern Arabic
 * (U+0660-0669) or Persian (U+06F0-06F9) digit into its Western counterpart.
 * @param {number|string} num
 * @returns {string}
 */
export function toLatinNum(num) {
  return String(num).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) % 16));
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

export { formatCurrency } from '../../../shared/staffCurrency.mjs';

/** Full date in the store's time zone: 03/04/2026. */
export function formatDate(dateStr) {
  return fullDateText(dateStr);
}

/** Time in the store's time zone: 10:32 ص, or 10:32 AM in English. */
export function formatTime(dateStr, english = false) {
  return timeText(dateStr, english);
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
