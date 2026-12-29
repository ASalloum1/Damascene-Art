/** What a message to the store is about, as its address says it: `order=31`. Empty for a general question. */
export const originOf = ({ product, order, request }: { product?: number | null; order?: number | null; request?: number | null }) => (request ? `request=${request}` : order ? `order=${order}` : product ? `product=${product}` : '');
