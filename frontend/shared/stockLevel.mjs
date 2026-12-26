/** A product with this many pieces or fewer is low: the number the bell uses too (`NotificationService::LOW_STOCK`). */
export const LOW_STOCK = 5;

/** @returns {'empty'|'low'|'ok'} */
export function stockLevel(stock) {
  if (stock <= 0) return 'empty';
  return stock <= LOW_STOCK ? 'low' : 'ok';
}
