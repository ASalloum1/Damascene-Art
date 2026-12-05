// Live check of a new online grant; mirrors the server rules (ADR 0006).
export function grantProblem(value, { warehouse_quantity: stock, consumed_quantity: consumed = 0 }) {
  if (!/^\d+$/.test(String(value).trim())) return 'whole';
  if (Number(value) > stock) return 'stock';
  return Number(value) < consumed ? 'consumed' : null;
}

export function grantProblemText(problem, product, english) {
  const messages = {
    whole: english ? 'Enter a whole number, 0 or more.' : 'أدخل عدداً صحيحاً من 0 فما فوق.',
    stock: english ? `Over the available quantity (available: ${product.warehouse_quantity}).` : `تجاوزت الكمية المتاحة (المتاح: ${product.warehouse_quantity}).`,
    consumed: english ? `The grant cannot be lower than the units already consumed (${product.consumed_quantity}).` : `المنحة لا تقل عن الكمية المستهلكة (${product.consumed_quantity}).`,
    failed: english ? 'This grant was not saved. Try again.' : 'لم تُحفظ هذه المنحة. أعد المحاولة.',
    server: english ? 'The warehouse balance changed. Check the quantity and try again.' : 'تغيّر رصيد المستودع. راجع الكمية ثم أعد المحاولة.',
  };
  return problem ? messages[problem] : '';
}
