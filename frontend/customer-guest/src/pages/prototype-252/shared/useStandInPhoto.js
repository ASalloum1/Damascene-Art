// PROTOTYPE ONLY (#252). A real catalog photo (the first product's) for the forced
// ?state= views, which have no photo of the customer's own. Remove with the prototype.
import { useEffect, useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { resolveImageUrl } from '../../../utils/imageUrl.js';

export function useStandInPhoto(enabled) {
  const { baseUrl, endpoints } = useApi();
  const [photo, setPhoto] = useState(null);
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    fetch(`${baseUrl}${endpoints.products}`, { signal: controller.signal, headers: { Accept: 'application/json' } })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const products = data?.data?.products ?? [];
        const product = products.find((item) => item.image) ?? null;
        if (product) setPhoto({ id: product.id, name: product.name, image: resolveImageUrl(product.image), products });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [baseUrl, enabled, endpoints.products]);
  return enabled ? photo : null;
}
