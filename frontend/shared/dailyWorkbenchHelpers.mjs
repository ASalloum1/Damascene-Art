import { formatCurrency } from './staffCurrency.mjs';
import { fullDateText, timeText } from './staffDateTime.mjs';
/**
 * Pure formatting and accounting helpers for the Design B Daily Workbench.
 * Enforces Western digits (0-9) and integer-cent comparisons across AR/EN.
 */

export function toCents(value) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  const match = text.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (match) {
    const fraction = (match[3] || '').padEnd(2, '0').slice(0, 2);
    const cents = Number(match[2]) * 100 + Number(fraction);
    return match[1] === '-' ? -cents : cents;
  }
  const num = Number(text);
  if (Number.isNaN(num)) return null;
  return Math.round(num * 100);
}

/** The staff money format, with $0 for a missing amount. */
export function formatMoney(value) {
  return formatCurrency(Number(value) || 0);
}

export function formatSignedMoney(value) {
  const num = Number(value) || 0;
  if (num > 0) return `+${formatMoney(num)}`;
  return formatMoney(num);
}

export function formatNum(value) {
  return (Number(value) || 0).toLocaleString('en-US');
}

export function formatBusinessDate(isoDate) {
  return isoDate ? fullDateText(isoDate) : '';
}

export function sortMovementsChronologically(movements = []) {
  return [...movements].sort((a, b) => {
    const timeCmp = String(a?.posted_at || a?.time || '').localeCompare(String(b?.posted_at || b?.time || ''));
    if (timeCmp !== 0) return timeCmp;
    return (Number(a?.id) || 0) - (Number(b?.id) || 0);
  });
}

/** A count that found the till right, and money that moved after it: one name for it on every screen. */
export const MATCHED_THEN = { ar: 'مطابق وقت العدّ', en: 'Matched when counted' };

export function describeCashCountStatus(site, lang = 'ar') {
  const status = site?.cash_count_status;
  const latest = site?.latest_count;
  const calculated = site?.treasury?.calculated_balance ?? '0.00';

  if (!status || status.state === 'none' || !latest) {
    return {
      state: 'none',
      tone: 'neutral',
      pill: lang === 'en' ? 'No count' : 'بلا عدّ',
      detail: lang === 'en' ? 'No physical cash count recorded.' : 'لا يوجد عدّ فعلي مسجّل.',
      hasAlert: false,
    };
  }

  // Matched and mismatch states compare the cash left after any withdrawal that used the count;
  // the stale sentence keeps the amount physically counted.
  const counted = status.counted_balance ?? latest.actual_amount;
  const time = timeText(latest.counted_at, lang === 'en');
  const diff = Number(status.current_diff ?? 0);

  if (status.state === 'stale') {
    // The sign is the till's own: money that came in after the count is a plus. A count that was short or over keeps
    // saying so, whatever came and went after it.
    const variance = Number(status.variance_at_count ?? 0);
    const change = formatSignedMoney(status.change_since_count);
    const found = variance === 0 ? '' : (lang === 'en' ? `, ${formatSignedMoney(variance)} from the balance` : ` بفرق ${formatSignedMoney(variance)}`);
    return {
      state: 'stale',
      tone: variance === 0 ? 'calm' : 'danger',
      hasAlert: variance !== 0,
      pill: variance === 0
        ? (lang === 'en' ? `${MATCHED_THEN.en} · ${change} since` : `${MATCHED_THEN.ar} · بعده ${change}`)
        : (lang === 'en' ? `Diff ${formatSignedMoney(variance)}` : `فرق ${formatSignedMoney(variance)}`),
      detail: lang === 'en'
        ? `Counted ${formatMoney(latest.actual_amount)} at ${time}${found} · The balance is now ${formatMoney(calculated)} (${change})`
        : `عُدّ ${formatMoney(latest.actual_amount)} الساعة ${time}${found} · الرصيد الآن ${formatMoney(calculated)} (${change})`,
    };
  }

  if (status.state === 'matched') {
    return {
      state: 'matched',
      tone: 'success',
      hasAlert: false,
      pill: lang === 'en' ? 'Matched' : 'مطابق',
      detail: lang === 'en'
        ? `${formatMoney(counted)} (Matched at ${time})`
        : `${formatMoney(counted)} (مطابق · ${time})`,
    };
  }

  return {
    state: 'mismatch',
    tone: 'danger',
    hasAlert: true,
    pill: lang === 'en'
      ? `Diff ${formatSignedMoney(diff)}`
      : `فرق ${formatSignedMoney(diff)}`,
    detail: lang === 'en'
      ? `${formatMoney(counted)} (${formatSignedMoney(diff)} vs calculated ${formatMoney(calculated)})`
      : `${formatMoney(counted)} (فرق ${formatSignedMoney(diff)} عن المحسوب ${formatMoney(calculated)})`,
  };
}

export function resolveEffectiveTheme(preferenceTheme, prefersDark = false) {
  if (preferenceTheme === 'dark' || preferenceTheme === 'light') {
    return preferenceTheme;
  }
  return prefersDark ? 'dark' : 'light';
}

export function generateIdempotencyKey(prefix = 'wb') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
