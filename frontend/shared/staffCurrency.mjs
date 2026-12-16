// Staff amounts use one sign order in both languages (ADR 0037).
// Callers with fixed decimals supply their already formatted Western digits.
export function withDollarSign(formatted) {
  return formatted.startsWith('-') ? '−$' + formatted.slice(1) : '$' + formatted;
}

export function formatCurrency(amount) {
  if (amount === null || amount === undefined || isNaN(amount)) return '—';
  return withDollarSign(Number(amount).toLocaleString('en-US'));
}
