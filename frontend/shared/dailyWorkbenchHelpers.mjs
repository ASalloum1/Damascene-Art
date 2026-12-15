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

// Whole amounts show no decimals (1,180); any other amount always shows two (1,420.50).
const wholeMoney = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const centsMoney = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(value, lang = 'ar') {
  const num = Number(value) || 0;
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  const formatted = Math.round(abs * 100) % 100 === 0 ? wholeMoney.format(abs) : centsMoney.format(abs);
  return lang === 'en' ? `${sign}$${formatted}` : `${sign}${formatted} $`;
}

export function formatSignedMoney(value, lang = 'ar') {
  const num = Number(value) || 0;
  if (num > 0) return `+${formatMoney(num, lang)}`;
  return formatMoney(num, lang);
}

export function formatNum(value) {
  return (Number(value) || 0).toLocaleString('en-US');
}

export function formatBusinessDate(isoDate) {
  if (!isoDate) return '';
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) return String(isoDate);
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatTimeShort(isoOrTime) {
  if (!isoOrTime) return '';
  const text = String(isoOrTime);
  if (/^\d{2}:\d{2}$/.test(text)) return text;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function sortMovementsChronologically(movements = []) {
  return [...movements].sort((a, b) => {
    const timeCmp = String(a?.posted_at || a?.time || '').localeCompare(String(b?.posted_at || b?.time || ''));
    if (timeCmp !== 0) return timeCmp;
    return (Number(a?.id) || 0) - (Number(b?.id) || 0);
  });
}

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
  const time = formatTimeShort(latest.counted_at);
  const diff = Number(status.current_diff ?? 0);

  if (status.state === 'stale') {
    return {
      state: 'stale',
      tone: 'warning',
      hasAlert: true,
      pill: lang === 'en'
        ? `Changed (${formatSignedMoney(diff, 'en')})`
        : `تغيّر الرصيد (${formatSignedMoney(diff, 'ar')})`,
      detail: lang === 'en'
        ? `Counted ${formatMoney(latest.actual_amount, 'en')} at ${time} · Balance later changed to ${formatMoney(calculated, 'en')} (current diff ${formatSignedMoney(diff, 'en')})`
        : `عُدّ ${formatMoney(latest.actual_amount, 'ar')} الساعة ${time} · تغيّر الرصيد بعد العدّ إلى ${formatMoney(calculated, 'ar')} (فرق حالي ${formatSignedMoney(diff, 'ar')})`,
    };
  }

  if (status.state === 'matched') {
    return {
      state: 'matched',
      tone: 'success',
      hasAlert: false,
      pill: lang === 'en' ? 'Matched' : 'مطابق',
      detail: lang === 'en'
        ? `${formatMoney(counted, 'en')} (Matched at ${time})`
        : `${formatMoney(counted, 'ar')} (مطابق · ${time})`,
    };
  }

  return {
    state: 'mismatch',
    tone: 'danger',
    hasAlert: true,
    pill: lang === 'en'
      ? `Diff ${formatSignedMoney(diff, 'en')}`
      : `فرق ${formatSignedMoney(diff, 'ar')}`,
    detail: lang === 'en'
      ? `${formatMoney(counted, 'en')} (${formatSignedMoney(diff, 'en')} vs calculated ${formatMoney(calculated, 'en')})`
      : `${formatMoney(counted, 'ar')} (فرق ${formatSignedMoney(diff, 'ar')} عن المحسوب ${formatMoney(calculated, 'ar')})`,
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
