// Only translate the generated description. An admin's corrected wording is free text.
export function expenseDescription({ order_number: number, description }, english) {
  const arabic = `أجرة المندوب للطلب ${number}`;
  if (!number || (description !== number && description !== arabic)) return description;
  return english ? `Courier fee for order ${number}` : arabic;
}
