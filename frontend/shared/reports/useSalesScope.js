import { useState } from 'react';
import { useReportLoad } from './useReportLoad.js';

export function useSalesScope({ role, api, filters = {}, onFilterChange }) {
  const from = filters.from || filters.date || filters.to;
  const to = filters.to || filters.date || filters.from;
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
    setStore: (value, options) => onFilterChange?.({ storeId: value || undefined }, options),
  };
}

function noStores() {
  return Promise.resolve([]);
}
