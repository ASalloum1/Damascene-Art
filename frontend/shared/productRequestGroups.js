export function groupProductRequests(requests, locale = 'ar') {
  const groups = new Map();

  for (const request of requests ?? []) {
    const lines = request.type === 'restock' ? request.lines ?? [] : [null];

    for (const line of lines) {
      const product = line?.product || request.product || request.resolved_product;
      const name = line?.product?.name
        || request.product?.name
        || request.resolved_product?.name
        || request.proposal?.name
        || 'Product';
      const productId = line?.product_id ?? request.product_id ?? request.resolved_product?.id ?? product?.id;
      const normalizedName = name.normalize('NFKC').trim().toLocaleLowerCase(locale);
      const key = productId ? `id:${productId}` : `name:${normalizedName}`;

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          name,
          image: line?.product?.image || request.product?.image || request.resolved_product?.image || request.proposal?.image || product?.image || null,
          requests: [],
        });
      }

      const group = groups.get(key);
      if (!group.image) group.image = line?.product?.image || request.product?.image || request.resolved_product?.image || request.proposal?.image || product?.image || null;
      group.requests.push({
        key: `${request.id}:${line?.id ?? 'request'}`,
        request,
        line,
        storeName: request.store?.name || request.requester?.store?.name || '',
        requestNumber: request.number || String(request.id),
        type: request.type,
        status: line?.status || request.status,
        quantity: line ? line.quantity : request.quantity,
        createdAt: request.created_at || '',
      });
    }
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      requests: group.requests.toSorted((left, right) => String(right.createdAt).localeCompare(String(left.createdAt))),
    }))
    .toSorted((left, right) => left.name.localeCompare(right.name, locale));
}
