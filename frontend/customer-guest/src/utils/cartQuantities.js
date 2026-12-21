// Separate additions can share one limit. Only the first line offers help.
export function cartQuantities(items) {
  const products = new Map();
  for (const item of items) {
    const previous = products.get(item.product_id);
    products.set(item.product_id, {
      firstId: previous?.firstId ?? item.id,
      count: (previous?.count ?? 0) + item.count,
    });
  }
  return products;
}
