import { useState } from 'react';
import { useReportLoad } from './useReportLoad.js';
import { presetRange } from './reportFormat.js';

export function useSalesScope({ role, api, filters = {}, onFilterChange }) {
  const fallback = presetRange('today');
  const from = filters.from || filters.date || fallback.from;
  const to = filters.to || filters.date || fallback.to;
  const storeId = role === 'admin' && filters.storeId ? String(filters.storeId) : '';
  const [revision, setRevision] = useState(0);
  const stores = useReportLoad(api.stores ?? noStores, revision, 'useSalesScope.stores');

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

function noStores() {
  return Promise.resolve([]);
}
