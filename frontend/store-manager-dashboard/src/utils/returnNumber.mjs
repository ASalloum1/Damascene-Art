import { holdsWords } from '../../../shared/searchText.mjs';

/**
 * What a text typed in the returns search names. Staff read the last digits off a receipt, so «27» is POS-000027
 * and the twelve digits of an order need neither its letters nor its dash.
 *
 * @returns {{ sale: string } | { order: string } | { broken: true } | null} — null for words, such as a product's name
 */
export function readNumber(typed) {
  const text = typed.trim().toUpperCase();
  const sale = /^(?:POS-?)?(\d{1,19})$/.exec(text)?.[1];
  const order = /^(?:ORD-?)?(\d{8})-?(\d{4,8})$/.exec(text);
  if (order) return { order: `ORD-${order[1]}-${order[2]}` };
  if (sale) return { sale: `POS-${sale.padStart(6, '0')}` };
  if (/^POS(?:-|\d|$)/.test(text)) return { broken: true };
  // Any other number goes to the orders as it stands; the server says when it knows none.
  return /^ORD|\d{3}/.test(text) ? { order: text } : null;
}

/** The recent sales that a typed text can mean: by number, or by a product in them. */
export function matchingSales(sales, typed) {
  if (!typed.trim()) return sales;
  const number = readNumber(typed)?.sale;
  return sales.filter((sale) => sale.sale_number === number
    || holdsWords([sale.sale_number, ...sale.items.map((item) => item.product_name)], typed));
}
