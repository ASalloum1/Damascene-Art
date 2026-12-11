// PROTOTYPE ONLY (#265). The period and site a report variant shows. They live in the
// page URL through the app's own onFilterChange, as in the current pages, so a link or
// a reload keeps them; only the default period differs between variants.
import { useEffect, useState } from 'react';
import { presetRange } from './reportFormat.js';

export function useSalesScope({ role, api, filters = {}, onFilterChange, defaultPreset = 'today' }) {
  const fallback = presetRange(defaultPreset);
  const from = filters.from || filters.date || fallback.from;
  const to = filters.to || filters.date || fallback.to;
  const storeId = role === 'admin' && filters.storeId ? String(filters.storeId) : '';
  const [stores, setStores] = useState([]);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (role !== 'admin' || !api.stores) return undefined;
    const controller = new AbortController();
    api.stores(controller.signal).then((result) => {
      if (!controller.signal.aborted) setStores(result);
    }).catch((failure) => {
      if (!controller.signal.aborted) console.error('Prototype265.useSalesScope: failed to load sites', { status: failure?.status, message: failure?.message });
    });
    return () => controller.abort();
    // The site list is loaded once per page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  return {
    from,
    to,
    storeId,
    stores,
    revision,
    refresh: () => setRevision((value) => value + 1),
    setPeriod: (range) => onFilterChange?.({ from: range.from, to: range.to, date: undefined }),
    setStore: (value) => onFilterChange?.({ storeId: value || undefined }),
  };
}
