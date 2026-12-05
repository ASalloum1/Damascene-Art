// Live check of a new online grant; mirrors the server rules (ADR 0006).
export function grantProblem(value, { warehouse_quantity: stock, consumed_quantity: consumed = 0 }) {
  if (!/^\d+$/.test(String(value).trim())) return 'whole';
  if (Number(value) > stock) return 'stock';
  return Number(value) < consumed ? 'consumed' : null;
}

export function grantProblemText(problem, product, english) {
  const messages = {
    whole: english ? 'Enter a whole number, 0 or more.' : 'أدخل عدداً صحيحاً من 0 فما فوق.',
    stock: english ? `The grant cannot exceed warehouse stock (${product.warehouse_quantity}).` : `المنحة لا تتجاوز رصيد المستودع (${product.warehouse_quantity}).`,
    consumed: english ? `The grant cannot be lower than the units already consumed (${product.consumed_quantity}).` : `المنحة لا تقل عن الكمية المستهلكة (${product.consumed_quantity}).`,
    server: english ? 'The warehouse balance changed. Check the quantity and try again.' : 'تغيّر رصيد المستودع. راجع الكمية ثم أعد المحاولة.',
  };
  return problem ? messages[problem] : '';
}
