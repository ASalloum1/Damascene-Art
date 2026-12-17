import { useEffect, useState } from 'react';
import { useAuthPreferences } from './authPreferencesContext.js';
import DailyLogPrototype from './DailyLogPrototype.jsx';

export default function DailyStockLogView({ loadDailyLog, showStoreFilter, filters, onFilterChange }) {
  const { preferences } = useAuthPreferences();
  const date = filters.date || '';
  const storeId = showStoreFilter ? filters.store_id || '' : '';
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const requestKey = JSON.stringify([date, storeId, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    const query = {};
    if (date) query.date = date;
    if (storeId) query.store_id = storeId;
    async function fetchLog() {
      try {
        const data = await loadDailyLog(query, controller.signal);
        if (!controller.signal.aborted) setResult({ requestKey, data });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('DailyStockLogView.fetchLog: failed to load daily stock log', { status: error?.status });
        setResult({ requestKey, error: true });
      }
    }
    fetchLog();
    return () => controller.abort();
  }, [date, storeId, loadDailyLog, requestKey]);

  const current = result?.requestKey === requestKey ? result : null;
  return (
    <DailyLogPrototype
      preferences={preferences}
      variant={filters.variant}
      category={filters.section}
      date={date || current?.data?.date || ''}
      storeId={storeId}
      stores={showStoreFilter ? result?.data?.stores ?? [] : null}
      data={current?.data}
      error={current?.error}
      retry={() => setAttempt(value => value + 1)}
      change={onFilterChange}
    />
  );
}
