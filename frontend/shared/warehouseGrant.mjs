// Shown for granting: something in the warehouse, or part of an earlier grant still unsold.
export const canBeGranted = (row) => Boolean(row) && (row.warehouse_quantity > 0 || row.remaining_quantity > 0);

// Live check of a new online grant; mirrors the server rules (ADR 0006).
export function grantProblem(value, { available_quantity: available }) {
  if (!/^\d+$/.test(String(value).trim())) return 'whole';
  return Number(value) > available ? 'stock' : null;
}

export function grantProblemText(problem, product, english) {
  const messages = {
    whole: english ? 'Enter a whole number, 0 or more.' : 'أدخل عدداً صحيحاً من 0 فما فوق.',
    stock: english ? `Over the available quantity (available: ${product.available_quantity}).` : `تجاوزت الكمية المتاحة (المتاح: ${product.available_quantity}).`,
    failed: english ? 'This grant was not saved. Try again.' : 'لم تُحفظ هذه المنحة. أعد المحاولة.',
    server: english ? 'The warehouse balance changed. Check the quantity and try again.' : 'تغيّر رصيد المستودع. راجع الكمية ثم أعد المحاولة.',
  };
  return problem ? messages[problem] : '';
}
