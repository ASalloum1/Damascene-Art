// Staff amounts use one sign order in both languages (ADR 0037).
// Callers with fixed decimals supply their already formatted Western digits.
export function withDollarSign(formatted) {
  return formatted.startsWith('-') ? '−$' + formatted.slice(1) : '$' + formatted;
}

// Whole amounts stay whole ($65); any other amount shows exactly two decimals ($85.50).
// signDisplay 'negative' keeps the minus off an amount that rounds to zero.
const wholeAmount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, signDisplay: 'negative' });
const centsAmount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'negative' });

// The digits alone, for callers that place the sign and currency themselves.
export function formatAmount(amount) {
  const value = Number(amount);
  const whole = Math.round(Math.abs(value) * 100) % 100 === 0;
  return (whole ? wholeAmount : centsAmount).format(value);
}

export function formatCurrency(amount) {
  if (amount === null || amount === undefined || isNaN(amount)) return '—';
  return withDollarSign(formatAmount(amount));
}
