// R-RS Hub 24c50983. The queue belongs to the catalog, including while review is closed.
import { useState } from 'react';

const DEFAULT_BATCH_COPIES = 2;
const FALLBACK_SINGLE_COPIES = 2;
export const MAX_LABEL_COPIES = 1000;

/** The product name a label prints: English on an English one, or the saved Arabic name where there is none (ADR 0038). */
export function labelName(product, english) {
  return (english && product.english_name) || product.name;
}

// R-IMG uses the current site balance when filtered, otherwise the role's total.
export function singleLabelCopies(product, location) {
  const stock = location
    ? product.locations?.find((site) => String(site.key) === location)?.quantity
    : product.stock;
  return Math.max(1, Math.min(MAX_LABEL_COPIES, Number(stock) || FALLBACK_SINGLE_COPIES));
}

export function useLabelQueue(products) {
  const [labelQueue, setLabelQueue] = useState({});
  const queuedItems = products
    .filter((product) => product.qr_code && labelQueue[product.id] > 0)
    .map((product) => ({ product, quantity: labelQueue[product.id] }));

  function setQueuedQty(productId, qty) {
    const safe = Math.max(0, Math.min(MAX_LABEL_COPIES, Number(qty) || 0));
    setLabelQueue((current) => {
      const next = { ...current };
      if (safe <= 0) delete next[productId];
      else next[productId] = safe;
      return next;
    });
  }

  function toggleRowSelection(productId) {
    setLabelQueue((current) => {
      const next = { ...current };
      if (next[productId]) delete next[productId];
      else next[productId] = DEFAULT_BATCH_COPIES;
      return next;
    });
  }

  return {
    items: queuedItems,
    ids: queuedItems.map(({ product }) => product.id),
    setQueuedQty,
    toggle: (product) => { if (product.qr_code) toggleRowSelection(product.id); },
    clear: () => setLabelQueue({}),
  };
}
