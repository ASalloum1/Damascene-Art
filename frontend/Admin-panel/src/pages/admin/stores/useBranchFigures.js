import { useCallback, useEffect, useState } from 'react';
import { storeRows } from '../../../../../shared/home/homeModel.mjs';
import { siteToday } from '../../../../../shared/ui/dayText.mjs';
import { fetchDashboard, fetchFinancialReport, fetchOnlineCatalog, fetchStores, fetchUsers } from '../../../api/adminApi.js';

/** The days that «this month» means on this page: from its first day to today at the store. */
export function monthSoFar() {
  const to = siteToday();
  return { from: `${to.slice(0, 8)}01`, to };
}

/**
 * The branches with their managers, and beside them this month's sales, today's till and the online switch. The page needs
 * the first two; a figure that did not load is null, so the page can say so and still work.
 */
export default function useBranchFigures() {
  const [data, setData] = useState({ stores: [], managers: [], sales: null, sites: null, sources: null });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const orNull = (name, request, pick) => request.then(pick).catch((failure) => {
      if (!controller.signal.aborted) console.error(`useBranchFigures: loading ${name} failed`, { status: failure?.status });
      return null;
    });

    Promise.all([
      fetchStores(options),
      fetchUsers({ role: 'store-manager' }, options),
      orNull('the month', fetchFinancialReport({ ...monthSoFar(), signal: controller.signal }), (report) => report?.overview ?? null),
      orNull('the day', fetchDashboard(options), (home) => (home?.workbench?.sites ? storeRows(home.workbench.sites) : null)),
      orNull('the online switches', fetchOnlineCatalog(options), (catalog) => catalog?.sources ?? null),
    ])
      .then(([stores, users, sales, sites, sources]) => {
        if (controller.signal.aborted) return;
        setData({ stores: stores?.stores ?? [], managers: (users?.users ?? []).filter((user) => user.store_manager_id), sales, sites, sources });
        setError(null);
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        console.error('useBranchFigures: loading stores failed', failure);
        setError(failure);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setError(null);
    setIsLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  return { ...data, isLoading, error, reload };
}
